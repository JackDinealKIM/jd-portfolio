import { env } from "cloudflare:workers";

interface InquiryNotificationPayload {
	referenceCode: string;
	industry: string;
	goals?: Array<string>;
	existingUrl?: string;
	budget?: string;
	timeline?: string;
	nameOrCompany: string;
	phone: string;
	email?: string;
	message?: string;
	submittedAt?: string;
}

function escapeHtml(value: string): string {
	return value
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
		.replaceAll("'", "&#39;");
}

function formatKoreanTime(iso?: string): string {
	const date = iso ? new Date(iso) : new Date();
	if (Number.isNaN(date.getTime())) {
		return iso || "";
	}
	return new Intl.DateTimeFormat("ko-KR", {
		timeZone: "Asia/Seoul",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
		second: "2-digit",
		hour12: false,
	}).format(date);
}

async function sendEmailAlert(
	payload: InquiryNotificationPayload,
	rows: Array<[string, string]>,
	subject: string,
): Promise<{ sent: boolean; messageId?: string; error?: string }> {
	const text = [
		"로컬업(localup.kr) 새 무료 진단 신청이 접수되었습니다.",
		"",
		...rows.map(([label, val]) => `${label}: ${val}`),
	].join("\n");

	const htmlRows = rows
		.map(
			([label, val]) =>
				`<tr><th style="padding:10px 12px;border-bottom:1px solid #e5e2da;text-align:left;width:140px;color:#5b564d;font-weight:600;vertical-align:top;">${escapeHtml(label)}</th><td style="padding:10px 12px;border-bottom:1px solid #e5e2da;color:#17140f;white-space:pre-wrap;">${escapeHtml(val)}</td></tr>`,
		)
		.join("");

	const html = `
<!doctype html>
<html lang="ko">
<body style="margin:0;padding:24px;background:#f7f5f0;font-family:-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;color:#17140f;">
  <div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e5e2da;border-radius:6px;padding:28px;">
    <p style="margin:0 0 8px;font-size:12px;letter-spacing:0.08em;color:#1b3b2f;font-weight:700;">LOCALUP.KR · NEW INQUIRY</p>
    <h1 style="margin:0 0 20px;font-size:20px;line-height:1.4;">새 무료 진단 신청이 접수되었습니다</h1>
    <table style="width:100%;border-collapse:collapse;font-size:14px;line-height:1.6;">
      ${htmlRows}
    </table>
  </div>
</body>
</html>`.trim();

	const messageOptions: Parameters<SendEmail["send"]>[0] = {
		to: env.NOTIFY_TO,
		from: { email: env.NOTIFY_FROM, name: "로컬업 (localup.kr)" },
		subject,
		html,
		text,
	};

	if (payload.email && payload.email.includes("@")) {
		messageOptions.replyTo = payload.email;
	}

	try {
		const result = await env.EMAIL.send(messageOptions);
		return { sent: true, messageId: result.messageId };
	} catch (error) {
		const code =
			typeof error === "object" && error && "code" in error
				? String((error as { code?: unknown }).code)
				: undefined;
		const detail = error instanceof Error ? error.message : String(error);
		console.error("EMAIL.send failed:", { code, detail });
		return { sent: false, error: detail };
	}
}

async function sendSlackAlert(
	payload: InquiryNotificationPayload,
	rows: Array<[string, string]>,
): Promise<{ sent: boolean; skipped?: boolean; error?: string }> {
	const webhookUrl = typeof env.SLACK_WEBHOOK_URL === "string" ? env.SLACK_WEBHOOK_URL.trim() : "";
	if (!webhookUrl.startsWith("https://")) {
		return { sent: false, skipped: true };
	}

	const summaryText = `새 무료 진단 신청 · ${payload.nameOrCompany} (${payload.referenceCode})`;
	const detailLines = rows.map(([label, val]) => `*${label}:* ${val}`).join("\n");

	try {
		const response = await fetch(webhookUrl, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				text: summaryText,
				blocks: [
					{
						type: "header",
						text: {
							type: "plain_text",
							text: `📩 새 무료 진단 신청 (${payload.referenceCode})`,
							emoji: true,
						},
					},
					{
						type: "section",
						text: {
							type: "mrkdwn",
							text: detailLines,
						},
					},
				],
			}),
		});

		if (!response.ok) {
			const body = await response.text().catch(() => "");
			console.error("Slack webhook failed:", { status: response.status, body });
			return { sent: false, error: `Slack HTTP ${response.status}` };
		}

		return { sent: true };
	} catch (error) {
		const detail = error instanceof Error ? error.message : String(error);
		console.error("Slack webhook error:", detail);
		return { sent: false, error: detail };
	}
}

export default {
	async fetch(request: Request): Promise<Response> {
		const url = new URL(request.url);
		if (request.method !== "POST" || url.pathname !== "/send-inquiry") {
			return Response.json({ ok: false, error: "Not found" }, { status: 404 });
		}

		let payload: InquiryNotificationPayload;
		try {
			payload = await request.json<InquiryNotificationPayload>();
		} catch {
			return Response.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
		}

		if (!payload?.referenceCode || !payload?.nameOrCompany || !payload?.phone) {
			return Response.json({ ok: false, error: "Missing inquiry fields" }, { status: 400 });
		}

		const goalsText =
			Array.isArray(payload.goals) && payload.goals.length > 0 ? payload.goals.join(", ") : "-";
		const submittedKst = formatKoreanTime(payload.submittedAt);
		const subject = `[로컬업 무료진단] ${payload.nameOrCompany} (${payload.industry || "미선택"}) · ${payload.referenceCode}`;

		const rows: Array<[string, string]> = [
			["접수번호", payload.referenceCode],
			["접수시각 (KST)", submittedKst],
			["성함 / 상호", payload.nameOrCompany],
			["연락처", payload.phone],
			["이메일", payload.email || "-"],
			["업종", payload.industry || "-"],
			["제작 목적", goalsText],
			["예상 예산", payload.budget || "-"],
			["희망 일정", payload.timeline || "-"],
			["기존 URL", payload.existingUrl || "-"],
			["문의 내용", payload.message || "-"],
		];

		const [emailResult, slackResult] = await Promise.all([
			sendEmailAlert(payload, rows, subject),
			sendSlackAlert(payload, rows),
		]);

		const anySent = emailResult.sent || slackResult.sent;
		return Response.json(
			{
				ok: anySent,
				messageId: emailResult.messageId ?? null,
				email: emailResult,
				slack: slackResult,
			},
			{ status: anySent ? 200 : 500 },
		);
	},
} satisfies ExportedHandler<Env>;
