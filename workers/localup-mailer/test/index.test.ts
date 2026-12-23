import { exports } from "cloudflare:workers";
import { expect, it } from "vite-plus/test";

it("rejects non-POST or unknown routes", async () => {
	const response = await exports.default.fetch("https://example.com/");
	expect(response.status).toBe(404);
});

it("validates required inquiry fields", async () => {
	const response = await exports.default.fetch("https://example.com/send-inquiry", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({}),
	});
	expect(response.status).toBe(400);
});
