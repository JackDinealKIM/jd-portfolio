import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
	worker: {
		name: "localup-mailer",
		compatibilityDate: "2026-12-17",
		entrypoint,
		workersDev: false,
		previewUrls: false,
		observability: {
			enabled: true,
			logs: { enabled: true },
			traces: { enabled: true, headSamplingRate: 0.05 },
			issues: { enabled: true },
		},
		env: {
			EMAIL: bindings.sendEmail({
				destinationAddress: "mashiaro@gmail.com",
			}),
			NOTIFY_TO: bindings.text("mashiaro@gmail.com"),
			NOTIFY_FROM: bindings.text("noreply@localup.kr"),
			SLACK_WEBHOOK_URL: bindings.secret(),
		},
	},
});
