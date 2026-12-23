export async function onRequestGet(context) {
  const db = context.env?.DB;
  if (!db) {
    return new Response(
      JSON.stringify({ ok: false, db: "missing" }),
      { status: 500, headers: { "Content-Type": "application/json; charset=utf-8" } }
    );
  }

  try {
    const row = await db.prepare("SELECT COUNT(*) AS count FROM inquiries").first();
    return new Response(
      JSON.stringify({ ok: true, db: "connected", inquiryCount: row?.count ?? 0 }),
      { status: 200, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ ok: false, db: "error", detail: String(err?.message || err) }),
      { status: 500, headers: { "Content-Type": "application/json; charset=utf-8" } }
    );
  }
}
