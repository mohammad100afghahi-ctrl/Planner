import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

/* ---------- ورود تلویزیون با QR ----------
   The TV app (android/tv) signs in without typing: it shows a QR code and the
   phone, already signed in, says yes. Table and the whole flow: sql/tv_pairings.sql.
     {action:"start"}                 TV, anon key   → {id, secret, ttl}
     {action:"approve", id}           phone, user JWT → {ok}
     {action:"poll", id, secret}      TV, anon key   → {state:"waiting"|"expired"|"approved", token_hash?}
   approve mints a one-time magic-link token for the caller's own account
   (auth.admin.generateLink sends no email) and poll hands it to the TV once;
   the TV turns it into a session of its own with verifyOtp. An AI's token
   (OAuth, client_id claim — see sql/mcp_security.sql) can't approve: that would
   turn a limited MCP token into a full app session. */

const TTL_MS = 10 * 60_000;
const MAX_OPEN = 50; // pairings waiting at once — enough for a person, a cap for a script

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
}
const b64url = (buf: Uint8Array) =>
  btoa(String.fromCharCode(...buf)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const randomId = (bytes: number) => b64url(crypto.getRandomValues(new Uint8Array(bytes)));
async function sha256(text: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
function jwtClaims(token: string): Record<string, unknown> {
  try {
    const part = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(part + "===".slice((part.length + 3) % 4)));
  } catch (_e) {
    return {};
  }
}
const ID_SHAPE = /^[A-Za-z0-9_-]{16}$/;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    let body: any = {};
    try { body = await req.json(); } catch (_e) { /* no body */ }
    const action = body?.action;
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const now = Date.now();

    if (action === "start") {
      await sb.from("tv_pairings").delete().lt("expires_at", new Date(now).toISOString());
      const { count } = await sb.from("tv_pairings").select("id", { count: "exact", head: true });
      if ((count || 0) >= MAX_OPEN) return json({ error: "busy" }, 429);
      const id = randomId(12), secret = randomId(32);
      const { error } = await sb.from("tv_pairings").insert({
        id, secret_hash: await sha256(secret), expires_at: new Date(now + TTL_MS).toISOString(),
      });
      if (error) throw error;
      return json({ id, secret, ttl: TTL_MS });
    }

    if (action === "poll") {
      const id = String(body?.id || ""), secret = String(body?.secret || "");
      if (!ID_SHAPE.test(id) || !secret) return json({ error: "bad request" }, 400);
      const { data: row, error } = await sb.from("tv_pairings").select("*").eq("id", id).maybeSingle();
      if (error) throw error;
      if (!row || !sameText(row.secret_hash, await sha256(secret))) return json({ state: "expired" });
      if (Date.parse(row.expires_at) < now) {
        await sb.from("tv_pairings").delete().eq("id", id);
        return json({ state: "expired" });
      }
      if (!row.token_hash) return json({ state: "waiting" });
      // hand the token over once: only the call that actually deletes the row gets it
      const { data: gone } = await sb.from("tv_pairings").delete().eq("id", id).not("token_hash", "is", null).select("id");
      if (!gone || !gone.length) return json({ state: "expired" });
      return json({ state: "approved", token_hash: row.token_hash });
    }

    if (action === "approve") {
      const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
      const { data: { user } } = await sb.auth.getUser(token);
      if (!user || !user.email) return json({ error: "برای این کار باید وارد حسابت شده باشی." }, 401);
      if (jwtClaims(token).client_id) return json({ error: "forbidden" }, 403);
      const id = String(body?.id || "");
      if (!ID_SHAPE.test(id)) return json({ error: "این کد درست نیست." }, 400);
      const { data: row, error } = await sb.from("tv_pairings").select("id, expires_at, approved_at").eq("id", id).maybeSingle();
      if (error) throw error;
      if (!row || Date.parse(row.expires_at) < now) return json({ error: "این کد منقضی شده — کد تازه‌ای که روی تلویزیونه رو اسکن کن." }, 410);
      if (row.approved_at) return json({ error: "این کد قبلاً تأیید شده." }, 409);
      const { data: link, error: linkErr } = await sb.auth.admin.generateLink({ type: "magiclink", email: user.email });
      if (linkErr) throw linkErr;
      const hashed = link?.properties?.hashed_token;
      if (!hashed) throw new Error("no hashed_token from generateLink");
      const { data: done, error: upErr } = await sb.from("tv_pairings")
        .update({ user_id: user.id, token_hash: hashed, approved_at: new Date(now).toISOString() })
        .eq("id", id).is("approved_at", null).select("id");
      if (upErr) throw upErr;
      if (!done || !done.length) return json({ error: "این کد قبلاً تأیید شده." }, 409);
      return json({ ok: true });
    }

    return json({ error: "unknown action" }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: "خطای سرور" }, 500);
  }
});
