import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

/* ---------- ورود تلویزیون با QR ----------
   The TV app (android/tv) signs in without typing: it shows a QR code and the
   phone, already signed in, says yes. Table and the whole flow: sql/tv_pairings.sql.
     {action:"start"}                 TV, anon key   → {id, secret, code, ttl}
     {action:"approve", id, code}     phone, user JWT → {ok}
     {action:"poll", id, secret}      TV, anon key   → {state:"waiting"|"expired"|"approved", token_hash?}
   approve mints a one-time magic-link token for the caller's own account
   (auth.admin.generateLink sends no email) and poll hands it to the TV once;
   the TV turns it into a session of its own with verifyOtp. An AI's token
   (OAuth, client_id claim — see sql/mcp_security.sql) can't approve: that would
   turn a limited MCP token into a full app session.

   The id comes from a link, and anyone can start a pairing and send that link
   to someone. So approve also wants the 4-digit code the TV shows next to the
   QR (never in the QR or the link): it proves the person saying yes is looking
   at the screen that is waiting. 5 wrong codes and the pairing is gone.

     {action:"device"}                phone app, user JWT → {token_hash}
     {action:"claim", token_hash}     TV / hidden page, its new JWT → {ok}
   The phone app's home-screen widgets (android/app widget/, ui-widget.js) run
   the site in a hidden WebView that needs a session of its own: sharing the
   site's would break, since a refresh token is good for one refresh and the
   two would keep pushing each other out. The site, signed in inside the app,
   asks here and hands the token to the app over its message channel; the app
   turns it into that session with verifyOtp. Same rule as approve: never for
   an AI's token.

   ورود دومرحله‌ای (sql/mfa.sql, docs/security.md): once the account has a TOTP
   factor, the tables only answer aal2 sessions — and device sessions, since a
   TV or the widgets' page can't type a code. So every token made here is noted
   (device_link_add), and the device, signed in with it, sends it back with its
   new JWT (claim) to have its session counted as a device. approve and device
   want an aal2 caller (or an account without a factor): otherwise the password
   alone could mint a device. */

const TTL_MS = 10 * 60_000;
const MAX_OPEN_PER_IP = 10; // codes waiting from one address — a TV makes a new one every ~10 minutes
const MAX_OPEN = 500;       // codes waiting at once, all addresses: keeps a script from filling the table
const MAX_TRIES = 5;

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
// aal2, or the account has no verified factor yet (nothing to step up to). The database says which, not the
// user object; an error throws (→ 500), never «no factor»
async function strongCaller(sb: any, userId: string, token: string): Promise<boolean> {
  if (jwtClaims(token).aal === "aal2") return true;
  const { data, error } = await sb.rpc("user_has_mfa", { p_user: userId });
  if (error || typeof data !== "boolean") throw error || new Error("user_has_mfa: no answer");
  return !data;
}
const needCode = () => json({ error: "اول کد ورود دومرحله‌ای رو توی مدار بزن، بعد دوباره امتحان کن." }, 403);

const ID_SHAPE = /^[A-Za-z0-9_-]{16}$/;
const latinDigits = (s: string) =>
  s.replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0)).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
function callerIp(req: Request): string {
  return (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || req.headers.get("cf-connecting-ip") || "unknown";
}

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
      const ipHash = await sha256("tv-pair:" + callerIp(req));
      const { count: mine } = await sb.from("tv_pairings").select("id", { count: "exact", head: true }).eq("ip_hash", ipHash);
      const { count: all } = await sb.from("tv_pairings").select("id", { count: "exact", head: true });
      if ((mine || 0) >= MAX_OPEN_PER_IP || (all || 0) >= MAX_OPEN) return json({ error: "busy" }, 429);
      const id = randomId(12), secret = randomId(32);
      const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 10000).padStart(4, "0");
      const { error } = await sb.from("tv_pairings").insert({
        id, secret_hash: await sha256(secret), user_code: code, ip_hash: ipHash,
        expires_at: new Date(now + TTL_MS).toISOString(),
      });
      if (error) throw error;
      return json({ id, secret, code, ttl: TTL_MS });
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
      if (!(await strongCaller(sb, user.id, token))) return needCode();
      const id = String(body?.id || "");
      if (!ID_SHAPE.test(id)) return json({ error: "این کد درست نیست." }, 400);
      const code = latinDigits(String(body?.code || "")).trim();
      if (!/^\d{4}$/.test(code)) return json({ error: "عدد چهاررقمی روی تلویزیون رو بزن.", retry: true }, 400);
      // count the try before looking at the code, in one statement (sql/tv_pairings.sql):
      // requests sent side by side can't get more than MAX_TRIES looks between them
      const { data: rows, error } = await sb.rpc("tv_pair_attempt", { p_id: id });
      if (error) throw error;
      const row = rows?.[0];
      if (!row || Date.parse(row.expires_at) < now) return json({ error: "این کد منقضی شده — کد تازه‌ای که روی تلویزیونه رو اسکن کن." }, 410);
      if (row.approved_at) return json({ error: "این کد قبلاً تأیید شده." }, 409);
      const tooMany = { error: "چند بار اشتباه شد — تلویزیون یه کد تازه نشون می‌ده؛ اون رو اسکن کن." };
      if (row.tries > MAX_TRIES) return json(tooMany, 410);
      if (!row.user_code || !sameText(row.user_code, code)) {
        if (row.tries >= MAX_TRIES) {
          await sb.from("tv_pairings").delete().eq("id", id).is("approved_at", null);
          return json(tooMany, 410);
        }
        return json({ error: "این عدد با تلویزیون نمی‌خونه — دوباره از روی صفحهٔ تلویزیون نگاهش کن.", retry: true }, 400);
      }
      const { data: link, error: linkErr } = await sb.auth.admin.generateLink({ type: "magiclink", email: user.email });
      if (linkErr) throw linkErr;
      const hashed = link?.properties?.hashed_token;
      if (!hashed) throw new Error("no hashed_token from generateLink");
      const { error: addErr } = await sb.rpc("device_link_add", { p_hash: hashed, p_user: user.id, p_kind: "tv" });
      if (addErr) throw addErr;
      const { data: done, error: upErr } = await sb.from("tv_pairings")
        .update({ user_id: user.id, token_hash: hashed, approved_at: new Date(now).toISOString() })
        .eq("id", id).is("approved_at", null).select("id");
      if (upErr) throw upErr;
      if (!done || !done.length) return json({ error: "این کد قبلاً تأیید شده." }, 409);
      return json({ ok: true });
    }

    if (action === "device") {
      const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
      const { data: { user } } = await sb.auth.getUser(token);
      if (!user || !user.email) return json({ error: "برای این کار باید وارد حسابت شده باشی." }, 401);
      if (jwtClaims(token).client_id) return json({ error: "forbidden" }, 403);
      if (!(await strongCaller(sb, user.id, token))) return needCode();
      const { data: link, error: linkErr } = await sb.auth.admin.generateLink({ type: "magiclink", email: user.email });
      if (linkErr) throw linkErr;
      const hashed = link?.properties?.hashed_token;
      if (!hashed) throw new Error("no hashed_token from generateLink");
      const { error: addErr } = await sb.rpc("device_link_add", { p_hash: hashed, p_user: user.id, p_kind: "widget" });
      if (addErr) throw addErr;
      return json({ token_hash: hashed });
    }

    if (action === "claim") {
      const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
      const { data: { user } } = await sb.auth.getUser(token);
      if (!user) return json({ error: "not signed in" }, 401);
      const c = jwtClaims(token) as any;
      if (c.client_id || !c.session_id) return json({ error: "forbidden" }, 403);
      const hash = String(body?.token_hash || "");
      if (!hash || hash.length > 200) return json({ error: "bad request" }, 400);
      const { data: ok, error } = await sb.rpc("device_link_claim", { p_hash: hash, p_user: user.id, p_session: c.session_id });
      if (error) throw error;
      return ok ? json({ ok: true }) : json({ error: "unknown token" }, 404);
    }

    return json({ error: "unknown action" }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: "خطای سرور" }, 500);
  }
});
