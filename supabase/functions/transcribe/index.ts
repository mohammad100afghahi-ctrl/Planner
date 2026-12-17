import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

/* ---------- گفتن به‌جای نوشتن ----------
   Every microphone in Madar sends a short recording here and gets the text back:
   the site (ui-voice.js: «افزودن تسک سریع», «تسک جدید», ایده‌ها — the phone
   widget's microphone opens the site for this too) and the TV app (records
   itself, ui-tv.js tvVoiceStart). Google's gemini-transcribe-1 does the listening;
   its key (secret GEMINI_API_KEY, made in Google AI Studio) lives only here,
   never in the site (the repository is public). Nothing is stored.

     {audio: base64, mime}   user JWT → {text}  |  {error, kind}

   Only the app's own sessions: an AI's token (OAuth, client_id claim — see
   sql/mcp_security.sql) can't spend the free quota (300 a day). x-cron-secret
   also works, so the database can run a self-test without anyone's session
   (net.http_post with private.cron_secrets, like the cron jobs).

   On Google's free tier what is sent may be used to improve its products; a
   Cloud Billing account on the key's project makes it a paid service, which
   isn't (PROJECT_CONTEXT.md, «گفتن»). */

const MODEL = "gemini-transcribe-1";
const MAX_AUDIO = 4 * 1024 * 1024; // bytes; a minute of webm is ~0.3 MB, 15 s of the TV's 16 kHz WAV ~0.5 MB
const MIME: Record<string, string> = {
  "audio/webm": "audio/webm", "audio/ogg": "audio/ogg", "audio/opus": "audio/opus",
  "audio/wav": "audio/wav", "audio/x-wav": "audio/wav", "audio/wave": "audio/wav",
  "audio/mp4": "audio/m4a", "audio/m4a": "audio/m4a", "audio/x-m4a": "audio/m4a", "audio/aac": "audio/aac",
  "audio/mpeg": "audio/mpeg", "audio/mp3": "audio/mp3", "audio/flac": "audio/flac",
};

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
};
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
}
function jwtClaims(token: string): Record<string, unknown> {
  try {
    const p = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(p + "=".repeat((4 - p.length % 4) % 4)));
  } catch (_e) {
    return {};
  }
}

// what the app shows by the microphone when Google says no
const ERROR_FA: Record<string, string> = {
  key: "کلید گوگل روی سرور نیست یا درست نیست (GEMINI_API_KEY در Supabase)",
  rate: "سقف رایگان گوگل پر شده؛ کمی بعد دوباره بگو",
  audio: "گوگل این صدا رو نخوند؛ یه بار دیگه بگو",
  busy: "گوگل الان جواب نداد؛ چند لحظه دیگه دوباره بگو",
};

// the text of a finished interaction: steps[] of type model_output (REST), or outputs[] (older shape)
function textOf(r: any): string {
  const parts: string[] = [];
  for (const step of Array.isArray(r?.steps) ? r.steps : []) {
    if (step?.type && step.type !== "model_output") continue;
    for (const c of Array.isArray(step?.content) ? step.content : []) if (c?.type === "text" && c.text) parts.push(c.text);
  }
  if (!parts.length) for (const o of Array.isArray(r?.outputs) ? r.outputs : []) if (o?.type === "text" && o.text) parts.push(o.text);
  if (!parts.length && typeof r?.output_text === "string") parts.push(r.output_text);
  return parts.join(" ").replace(/\s+/g, " ").trim();
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);

  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const cronSecret = req.headers.get("x-cron-secret");
  if (cronSecret) {
    const { data: ok } = await sb.rpc("check_cron_secret", { s: cronSecret });
    if (!ok) return json({ error: "forbidden" }, 403);
  } else {
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    if (jwtClaims(token).client_id) return json({ error: "forbidden" }, 403);
    const { data: { user } } = await sb.auth.getUser(token);
    if (!user) return json({ error: "برای این کار باید وارد حسابت شده باشی" }, 401);
  }

  let body: any;
  try { body = await req.json(); } catch (_e) { return json({ error: "bad request" }, 400); }
  const audio = typeof body?.audio === "string" ? body.audio.replace(/\s+/g, "") : "";
  const mime = MIME[String(body?.mime || "").split(";")[0].trim().toLowerCase()];
  if (!audio || !mime || !/^[A-Za-z0-9+/]+=*$/.test(audio)) return json({ error: ERROR_FA.audio, kind: "audio" }, 400);
  if (audio.length * 3 / 4 > MAX_AUDIO) return json({ error: "صدا خیلی طولانیه", kind: "audio" }, 413);

  const key = Deno.env.get("GEMINI_API_KEY");
  if (!key) return json({ error: ERROR_FA.key, kind: "key" }, 503);

  const ask = {
    model: MODEL,
    input: [{ type: "audio", data: audio, mime_type: mime }],
    // Persian, with English words in it (Google switches between them on its own)
    generation_config: { transcription_config: { language_codes: ["fa-IR", "en-US"], mode: "smart" } },
  };
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 40_000);
  let res: Response;
  try {
    res = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify(ask),
      signal: stop.signal,
    });
  } catch (e) {
    console.error("gemini fetch failed", e);
    return json({ error: ERROR_FA.busy, kind: "busy" }, 502);
  } finally {
    clearTimeout(timer);
  }
  const raw = await res.text();
  if (!res.ok) {
    console.error("gemini error", res.status, raw.slice(0, 800));
    const kind = res.status === 401 || res.status === 403 || /API key/i.test(raw) ? "key"
      : res.status === 429 ? "rate"
      : res.status === 400 ? "audio"
      : "busy";
    return json({ error: ERROR_FA[kind], kind }, 502);
  }
  let r: any = {};
  try { r = JSON.parse(raw); } catch (_e) { /* falls through as no text */ }
  if (r?.status && r.status !== "completed") {
    console.error("gemini not completed", r.status, raw.slice(0, 800));
    return json({ error: ERROR_FA.busy, kind: "busy" }, 502);
  }
  return json({ text: textOf(r) });
});
