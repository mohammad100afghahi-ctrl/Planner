// generate-ai-report built مرور هفته, which was removed on 2026-12-20 (sql/weekly_review_removed.sql).
// The Supabase MCP can't delete a function, so this one only answers «410 gone».
Deno.serve(() =>
  new Response(JSON.stringify({ error: "gone: مرور هفته was removed" }), { status: 410, headers: { "Content-Type": "application/json" } })
);
