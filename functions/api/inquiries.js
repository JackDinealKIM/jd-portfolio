function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function generateReferenceCode() {
  const yy = new Date().getFullYear().toString().slice(-2);
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `LU-${yy}${rand}`;
}

async function sendInquiryNotification(mailer, payload) {
  if (!mailer) return { sent: false, reason: "missing_binding" };
  try {
    const res = await mailer.fetch("https://localup-mailer.internal/send-inquiry", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    return {
      sent: Boolean(res.ok && data?.ok),
      messageId: data?.messageId ?? null,
      error: res.ok ? null : data?.error || `HTTP ${res.status}`,
    };
  } catch (err) {
    return { sent: false, error: String(err?.message || err) };
  }
}

export async function onRequestPost(context) {
  const db = context.env?.DB;
  if (!db) {
    return jsonResponse({ ok: false, error: "D1 database binding (DB) is not configured." }, 500);
  }

  let payload;
  try {
    payload = await context.request.json();
  } catch {
    return jsonResponse({ ok: false, error: "Invalid JSON body." }, 400);
  }

  const industry = typeof payload?.industry === "string" ? payload.industry.trim() : "";
  const goals = Array.isArray(payload?.goals)
    ? payload.goals.filter((g) => typeof g === "string" && g.trim()).map((g) => g.trim())
    : [];
  const existingUrl = typeof payload?.existingUrl === "string" ? payload.existingUrl.trim() : "";
  const budget = typeof payload?.budget === "string" ? payload.budget.trim() : "";
  const timeline =
    typeof payload?.timeline === "string" && payload.timeline.trim()
      ? payload.timeline.trim()
      : "일정 미정 (진단 먼저)";
  const nameOrCompany =
    typeof payload?.nameOrCompany === "string" ? payload.nameOrCompany.trim() : "";
  const phone = typeof payload?.phone === "string" ? payload.phone.trim() : "";
  const email = typeof payload?.email === "string" ? payload.email.trim() : "";
  const message = typeof payload?.message === "string" ? payload.message.trim() : "";
  const agreedPrivacy = Boolean(payload?.agreedPrivacy);
  const submittedAt =
    typeof payload?.submittedAt === "string" && payload.submittedAt.trim()
      ? payload.submittedAt.trim()
      : new Date().toISOString();

  if (!industry || !nameOrCompany || phone.length < 8 || !agreedPrivacy) {
    return jsonResponse({ ok: false, error: "Required inquiry fields are missing." }, 400);
  }

  const goalsJson = JSON.stringify(goals);
  let lastError = null;

  for (let attempt = 0; attempt < 5; attempt++) {
    const referenceCode = generateReferenceCode();
    try {
      const result = await db
        .prepare(
          `INSERT INTO inquiries (
            reference_code, industry, goals_json, existing_url, budget, timeline,
            name_or_company, phone, email, message, agreed_privacy, submitted_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          referenceCode,
          industry,
          goalsJson,
          existingUrl,
          budget,
          timeline,
          nameOrCompany,
          phone,
          email,
          message,
          agreedPrivacy ? 1 : 0,
          submittedAt
        )
        .run();

      const notification = await sendInquiryNotification(context.env?.MAILER, {
        referenceCode,
        industry,
        goals,
        existingUrl,
        budget,
        timeline,
        nameOrCompany,
        phone,
        email,
        message,
        submittedAt,
      });

      return jsonResponse(
        {
          ok: true,
          referenceCode,
          id: result?.meta?.last_row_id ?? null,
          emailSent: notification.sent,
        },
        201
      );
    } catch (err) {
      lastError = err;
      const msg = String(err?.message || err);
      if (!msg.includes("UNIQUE")) {
        break;
      }
    }
  }

  return jsonResponse(
    { ok: false, error: "Failed to save inquiry.", detail: String(lastError?.message || lastError) },
    500
  );
}

export async function onRequestGet(context) {
  const adminToken = context.env?.ADMIN_TOKEN;
  const auth = context.request.headers.get("Authorization") || "";
  if (!adminToken || auth !== `Bearer ${adminToken}`) {
    return jsonResponse({ ok: false, error: "Unauthorized" }, 401);
  }

  const db = context.env?.DB;
  if (!db) {
    return jsonResponse({ ok: false, error: "D1 database binding (DB) is not configured." }, 500);
  }

  const url = new URL(context.request.url);
  const limitParam = Number.parseInt(url.searchParams.get("limit") || "50", 10);
  const limit = Number.isFinite(limitParam) ? Math.min(Math.max(limitParam, 1), 200) : 50;

  const { results } = await db
    .prepare(
      `SELECT id, reference_code, industry, goals_json, existing_url, budget, timeline,
              name_or_company, phone, email, message, agreed_privacy, submitted_at, created_at
       FROM inquiries
       ORDER BY id DESC
       LIMIT ?`
    )
    .bind(limit)
    .all();

  return jsonResponse({ ok: true, inquiries: results || [] });
}
