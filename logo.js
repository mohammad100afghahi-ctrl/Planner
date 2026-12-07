/* لوگوی مدار — the orbit of icon-512.png (its tilted ring and the planet on it), measured off the PNG
   (ring: outer ellipse 200×103, inner 133×47, both at −30°; planet r 56 at the top right) and shaded
   the same way, light at the top left to dark at the bottom right, but in the theme's crimson
   (themes.css) instead of the icon's grey. Loaded by index.html and oauth-consent.html; android
   BrandMark (app/…/lock/BlockArt.kt, tv/…/lock/BlockArt.kt) draws the same mark natively.
   cls sizes it: the box is 394×287 and the mark keeps its shape inside whatever box it gets
   (w-10 h-8 beside the name, w-14 h-10 on the TV). */
let madarLogoN = 0;
function madarLogo(cls = 'w-10 h-8'){
  const n = ++madarLogoN; // gradient ids must be unique while two logos share a page
  const stop = (at, v) => `<stop offset="${at}" style="stop-color:rgb(var(--${v}))"/>`;
  return `<svg class="${cls} shrink-0" viewBox="70 109 394 287" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="madar-ring-${n}" gradientUnits="userSpaceOnUse" x1="176" y1="132" x2="432" y2="324">${stop(0, 't-indigo-500')}${stop(0.5, 'c-indigo-600')}${stop(1, 'c-indigo-900')}</linearGradient>
      <linearGradient id="madar-planet-${n}" gradientUnits="userSpaceOnUse" x1="347" y1="156" x2="459" y2="186">${stop(0, 't-indigo-500')}${stop(1, 'c-indigo-700')}</linearGradient>
    </defs>
    <path fill="url(#madar-ring-${n})" fill-rule="evenodd" d="M429.3 155.2A200.2 102.9 -30 1 0 82.7 355.3A200.2 102.9 -30 1 0 429.3 155.2ZM367.9 190.6A133.3 47.3 -30 1 0 137 323.9A133.3 47.3 -30 1 0 367.9 190.6Z"/>
    <circle cx="403" cy="171" r="56" fill="url(#madar-planet-${n})"/>
  </svg>`;
}
