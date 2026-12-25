# مدار UI harness

Local-only checks for the interface built from the approved UX Pilot screens
(desktop page `mH0ZsrpvMbhWW6yWbrGc`, phone page `PdVsvpfrFUmm9hQ6mY3p`).
Nothing here talks to Supabase: `mock.js` replaces supabase-js, reads come from
`fixture.js` (sample content shaped like the design's own samples) and writes
are only collected in `window.__writes` so flows can be checked.

    MADAR_DESIGN_REFS=/path/to/madar-design python3 tests/ui-harness/serve.py

- `/app?view=<view>&edit=<taskId>` — the app on sample data (no service worker).
  `&app=android` makes it look like the installed Android app (shows app-only entries such as «قفل») and
  plays the phone's side of «قفل» in memory (mock.js `fakePhone`; `&phone=0` never connects, `&lockadmin=1`,
  `&lockpw=0`, `&lockservice=0`, `&lockopen=1`, `&lockphone=1`, `&lockreset=1`, `&lockmany=1` (a longer list with shared hours; `0` = an empty one), `&lockenglish=1`, `&locktop=1` (or `learn`) pick the starting state;
  `&lockver=27` is an app from before picking several always-open apps at once, `&lockver=28` one from before picking how many «اپ‌های پرکار», `&lockver=37` one from before «ساعت همه»).
  `&app=tv` looks like the Google TV app (ui-tv.js dashboard; size the window 960×540); `&login=1&app=tv` is its
  QR sign-in, `&pair=approved` makes the first poll hand over a token. `?view=today&js=state.tvApprove={id:'MockPairId000000'}`
  is the phone's «ورود تلویزیون» question. The TV's number is always 4821; any other number gets the server's «try again».
  `&app=tv` also brings a fake of the TV app's `MadarTV` bridge (android/tv TvBridge; `MadarTV.log` = what the page asked,
  `window.__tvSync` = the last reminders sync): `&tvapp=0` = the 1.0 app with no bridge, `&tvlockpw=1` = the TV lock has a
  password (a loosening «asks» and is approved 600 ms later), `&tvlock=0` = its service is off, `&voice=<words>` = what the
  microphone hears (half a sentence after 500 ms, all of it after `&voicems=` ms, default 1500) — that is the 1.10 app's own
  recognizer; the fake app records (1.11, `record`) unless `&tvrec=0`, and then `&heard=<words>` is what the fake «transcribe» writes
  (`&heard=!` = the server refuses). `&heard=` works on the site's microphones too (ui-voice.js): the fake microphone is a tone that
  «talks» 1.6 s and pauses 0.9 s; the whole recording goes once when the microphone is tapped off (or the field's save button is
  tapped); `&heard=a|b|c` answers the first recording «a», the second «b»…, each after 0.9 s (`&transcribems=`).
  `&micms=` makes the microphone take that long to open (the button pulses meanwhile). `window.transcribeLog` lists what was sent (mime, bytes, the body's keys). On the emulator the real app's bridge wins (the fake only fills in when there's none).
  `&vault=none|locked|open` sets up «صندوق رمزدار» (mock.js `vaultPrep`): `locked` and `open` seal the sample rows of the locked
  sections; `open` also keeps the key on the device. The passphrase is `VAULT_TEST_PASS` in mock.js, the recovery key
  `window.__vaultRecovery`. Writes (sealed or not) are listed in `window.__writes`. `&vaultlate=<ms>`: the server's
  answer about the vault comes that much later. `&oldsnap=1`: the device copy was kept by a site from before the vault
  and holds sealed text; the page paints it first, like the installed app. `window.__sealedShown` lists every moment
  sealed text (`v1:…`) was on the page — it must stay empty. `__rtFire(table, 'UPDATE', { new, old })` sends a realtime change. Crypto, the door and the table check
  run without a browser: `node tests/vault/check.mjs`.
- `/compare.html?ref=/refs/desktop/<id>.html&app=/app%3Fview%3D<view>&s=0.5&x=640&w=400&h=450`
  — reference (left) and app (right) cropped to the same region; desktop pages
  are 1440×900, phone pages use `pw=375&ph=812&w=375&h=500`.
- `/tools/tailwind-build.html` — regenerates `tailwind.css` from the classes in
  the UI files (needed whenever a template uses a class not used before).

Compare against the exports with the previous run's injected QA styles removed
(every `<style>` after the first, the `qa-*` dialog/scripts and the extra
reminder section in the editor) — that is the UX Pilot output itself.
