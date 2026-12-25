import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

/* ---------- گفتن به‌جای نوشتن ----------
   Every microphone in Madar sends a short recording here and gets the text back:
   the site (ui-voice.js: «افزودن تسک سریع», «تسک جدید», ایده‌ها — the phone
   widget's microphone opens the site for this too) and the TV app (records
   itself, ui-tv.js tvVoiceStart). Both send 16 kHz mono WAV.

   ElevenLabs Scribe v3, a model made for speech-to-text, listens, through
   OpenRouter and paid from the user's OpenRouter credit (~$0.20 an hour of
   audio). Until 2026-12-25 it was Gemini 3.8 Flash, a general model. Every
   request tells OpenRouter to use only endpoints that keep nothing (zdr) and
   don't train on what they're sent (data_collection "deny"). The key (secret
   OPENROUTER_API_KEY) lives only here, never in the site (the repository is
   public). Nothing is stored.

     {audio: base64, mime}   user JWT → {text}  |  {error, kind}

   One whole recording per request, so the model hears each sentence whole
   (sending it phrase by phrase while still talking, with a quicker model's
   guesses in between, was tried on 2026-12-18 and read the user worse).

   Silence: a model given silence may write something anyway (Gemini did, on
   2026-12-18). So a WAV is measured here first (voicedMs): too little voice in
   it and the model isn't asked at all (nor paid). Past that, sound tags like
   «(laughter)» are dropped, and a line that is one short phrase over and over
   comes back as no text.

   Only the app's own sessions: an AI's token (OAuth, client_id claim — see
   sql/mcp_security.sql) can't spend the credit. x-cron-secret also works, so
   the database can run a self-test without anyone's session (net.http_post
   with private.cron_secrets, like the cron jobs). */

// secret TRANSCRIBE_MODEL can swap the model without a deploy (a slug from OpenRouter's
// /api/v1/audio/transcriptions/models; a chat model like Gemini Flash doesn't work here)
const MODEL = Deno.env.get("TRANSCRIBE_MODEL") || "elevenlabs/scribe-v3";
const MAX_AUDIO = 4 * 1024 * 1024; // bytes; a minute of 16 kHz WAV is ~1.9 MB
// mime → OpenRouter's input_audio.format
const FORMAT: Record<string, string> = {
  "audio/wav": "wav", "audio/x-wav": "wav", "audio/wave": "wav",
  "audio/mpeg": "mp3", "audio/mp3": "mp3", "audio/flac": "flac", "audio/aac": "aac",
  "audio/mp4": "m4a", "audio/m4a": "m4a", "audio/x-m4a": "m4a", "audio/ogg": "ogg", "audio/aiff": "aiff",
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

// what the app shows by the microphone when it doesn't work
const ERROR_FA: Record<string, string> = {
  key: "کلید OpenRouter روی سرور نیست یا درست نیست (OPENROUTER_API_KEY در Supabase)",
  credit: "اعتبار OpenRouter تموم شده؛ از openrouter.ai شارژش کن",
  policy: "OpenRouter الان سروری که صدا رو نگه نداره پیدا نکرد؛ کمی بعد دوباره بگو",
  rate: "سرور تبدیل صدا الان شلوغه؛ کمی بعد دوباره بگو",
  audio: "این صدا خونده نشد؛ یه بار دیگه بگو",
  busy: "سرور تبدیل صدا الان جواب نداد؛ چند لحظه دیگه دوباره بگو",
};

// the answer's text, without the sound tags Scribe can put in it: «(laughter)», «[music]»
function textOf(r: any): string {
  const t = typeof r?.text === "string" ? r.text : "";
  return t.replace(/\([^()]{1,40}\)|\[[^\[\]]{1,40}\]/g, " ").replace(/\s+/g, " ").trim();
}
// How much of a WAV is voice: 20 ms frames louder than a quiet room (RMS ≥ 0.008, about −42 dBFS;
// the site calls 0.012 voice, the margin is for the TV remote's quieter microphone).
// null = not a WAV this can read (then the model decides alone). The file is the caller's: a header that
// lies (no channels, a chunk past the end) is a null, never a loop that doesn't move or a throw.
const VOICE_RMS = 0.008;
const MIN_VOICED_MS = 200;
function voicedMs(b64: string): number | null {
  let bytes: Uint8Array;
  try { bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)); } catch (_e) { return null; }
  const v = new DataView(bytes.buffer);
  const tag = (o: number) => String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3]);
  if (bytes.length < 44 || tag(0) !== "RIFF" || tag(8) !== "WAVE") return null;
  let rate = 0, bits = 0, ch = 0, at = 12;
  while (at + 8 <= bytes.length) {
    const id = tag(at), size = v.getUint32(at + 4, true), body = at + 8;
    if (id === "fmt ") {
      if (size < 16 || body + 16 > bytes.length) return null;
      if (v.getUint16(body, true) !== 1) return null; // PCM only
      ch = v.getUint16(body + 2, true); rate = v.getUint32(body + 4, true); bits = v.getUint16(body + 14, true);
    } else if (id === "data") {
      if (ch < 1 || ch > 8 || rate < 1000 || rate > 192000 || (bits !== 16 && bits !== 8)) return null;
      const step = (bits / 8) * ch, end = Math.min(bytes.length, body + size);
      const frame = Math.max(1, Math.round(rate * 0.02));
      let voiced = 0, n = 0, sum = 0;
      for (let o = body; o + step <= end; o += step) {
        const x = bits === 16 ? v.getInt16(o, true) / 32768 : (bytes[o] - 128) / 128;
        sum += x * x;
        if (++n === frame) { if (Math.sqrt(sum / n) >= VOICE_RMS) voiced++; n = 0; sum = 0; }
      }
      return voiced * 20;
    }
    at = body + size + (size & 1);
  }
  return null;
}

// what a model may write when it hears nothing: no text, or one short phrase over and over
function heardNothing(t: string): boolean {
  if (!t.replace(/[.…،,\s]/g, "")) return true;
  const w = t.split(" ");
  for (let n = 1; n <= 3; n++) {
    if (w.length < n * 4) break;
    const unit = w.slice(0, n).join(" ");
    let k = 0;
    while (k + n <= w.length && w.slice(k, k + n).join(" ") === unit) k += n;
    if (k >= n * 4 && w.length - k < n) return true; // the same 1–3 words four times or more, and nothing else
  }
  return false;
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
  const format = FORMAT[String(body?.mime || "").split(";")[0].trim().toLowerCase()];
  if (!audio || !format || !/^[A-Za-z0-9+/]+=*$/.test(audio)) return json({ error: ERROR_FA.audio, kind: "audio" }, 400);
  if (audio.length * 3 / 4 > MAX_AUDIO) return json({ error: "صدا خیلی طولانیه", kind: "audio" }, 413);

  // a WAV with hardly any voice in it: no text, without asking (or paying) the model, which would make some up
  let voiced: number | null = null;
  try { if (format === "wav") voiced = voicedMs(audio); } catch (_e) { voiced = null; }
  if (voiced !== null && voiced < MIN_VOICED_MS) {
    console.log("too quiet", { voicedMs: voiced });
    return json({ text: "" });
  }

  const key = Deno.env.get("OPENROUTER_API_KEY");
  if (!key) return json({ error: ERROR_FA.key, kind: "key" }, 503);

  const ask: Record<string, unknown> = {
    model: MODEL,
    input_audio: { data: audio, format },
    language: "fa", // short clips: don't let it guess; English words inside are still heard
    // only endpoints that neither keep what they're sent nor train on it
    provider: { zdr: true, data_collection: "deny", options: { elevenlabs: { tag_audio_events: false } } },
  };
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 45_000);
  let res: Response;
  try {
    res = await fetch("https://openrouter.ai/api/v1/audio/transcriptions", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${key}` },
      body: JSON.stringify(ask),
      signal: stop.signal,
    });
  } catch (e) {
    console.error("openrouter fetch failed", e);
    return json({ error: ERROR_FA.busy, kind: "busy" }, 502);
  } finally {
    clearTimeout(timer);
  }
  const raw = await res.text();
  let r: any = {};
  try { r = JSON.parse(raw); } catch (_e) { /* falls through as no text */ }
  if (!res.ok || r?.error) {
    const code = Number(r?.error?.code) || res.status;
    console.error("openrouter error", res.status, raw.slice(0, 800));
    const kind = code === 401 || code === 403 ? "key"
      : code === 402 ? "credit"
      : code === 404 && /polic|endpoint/i.test(raw) ? "policy"
      : code === 429 ? "rate"
      : code === 400 ? "audio"
      : "busy";
    return json({ error: ERROR_FA[kind], kind }, 502);
  }
  const text = textOf(r);
  const none = heardNothing(text);
  console.log("transcribed", { model: MODEL, seconds: r?.usage?.seconds, cost: r?.usage?.cost, heard: !none });
  return json({ text: none ? "" : text });
});
