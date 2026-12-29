/* what can be measured on whatever page or window is open now, at the current size (skill review-tab):
     await import('/tests/ui-harness/tab-audit.js').then(m => m.audit())      → { checked, found:[…] }
   Each line is a clue to look at, not a finding: contrast over a picture or a gradient is not measured. */
const label = el => `${el.tagName.toLowerCase()}«${(el.getAttribute('aria-label') || el.getAttribute('title') || el.getAttribute('placeholder') || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 32)}»`;
const cv = document.createElement('canvas').getContext('2d', { willReadFrequently:true });
function rgba(c){ cv.clearRect(0, 0, 1, 1); cv.fillStyle = '#000'; cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; }
const over = (a, b) => [0, 1, 2].map(i => a[i] * a[3] + b[i] * (1 - a[3])).concat(1);
const lum = c => [0, 1, 2].reduce((s, i) => { const v = c[i] / 255; return s + [.2126, .7152, .0722][i] * (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); }, 0);
export const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
// the colour behind an element, or null when a picture or a gradient is in the way
function behind(el){
  const layers = [];
  for(let p = el; p; p = p.parentElement){
    const cs = getComputedStyle(p);
    if(cs.backgroundImage !== 'none') return null;
    const c = rgba(cs.backgroundColor);
    if(c[3]) layers.push(c);
    if(c[3] === 1) break;
  }
  return layers.reverse().reduce((b, c) => over(c, b), [0, 0, 0, 1]);
}
const faded = el => { let o = 1; for(let p = el; p; p = p.parentElement) o *= +getComputedStyle(p).opacity; return o; };
export function audit(){
  const app = document.querySelector('#app'), root = [...app.querySelectorAll('.modal-overlay')].filter(e => e.getClientRects().length).pop() || app;
  const found = new Set(), say = (what, el) => found.add(`${what} · ${label(el)}`);
  const phone = innerWidth < 768, least = phone ? 44 : 24;
  const shown = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
  const slides = el => { for(let p = el.parentElement; p; p = p.parentElement) { const cs = getComputedStyle(p); if(/auto|scroll/.test(cs.overflowX) && p.scrollWidth > p.clientWidth + 1 || cs.textOverflow === 'ellipsis') return true; } return false; };
  if(document.documentElement.scrollWidth > innerWidth) say('page wider than the screen', root);
  const all = [...root.querySelectorAll('*')].filter(el => !el.closest('svg') && shown(el));
  all.forEach(el => {
    const cs = getComputedStyle(el), r = el.getBoundingClientRect();
    if((r.left < -1 || r.right > innerWidth + 1) && cs.position !== 'fixed' && (el.textContent.trim() || el.matches('button, input, img')) && !slides(el)) say('off the screen', el);
    if(cs.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1) say('text cut with …', el);
    if(el.matches('select')) say('native menu', el);
    if(el.matches('button, a[href], input:not([type=hidden]), select, textarea, [role=button], [onclick]')){
      const named = (el.getAttribute('aria-label') || el.getAttribute('title') || el.getAttribute('placeholder') || el.textContent || '').trim() || (el.labels && el.labels.length);
      if(!named) say('control with no name', el);
      if(!el.matches('.modal-overlay') && Math.min(r.width, r.height) < least) say(`target ${Math.round(r.width)}×${Math.round(r.height)}, under ${least}`, el);
    }
    const words = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
    if(!words || el.disabled) return;
    const size = parseFloat(cs.fontSize), bg = behind(el);
    if(!bg) return;
    const c = rgba(cs.color); c[3] *= faded(el);
    const k = ratio(over(c, bg), bg), need = size >= 24 || (size >= 18.5 && +cs.fontWeight >= 700) ? 3 : 4.5;
    if(k < need) say(`contrast ${k.toFixed(2)}, needs ${need} (${size}px)`, el);
  });
  const ids = {}; all.forEach(el => { if(el.id) (ids[el.id] = ids[el.id] || []).push(el); });
  Object.values(ids).forEach(l => { if(l.length > 1) say(`id used ${l.length} times`, l[0]); });
  return { checked:all.length, where:root === app ? 'page' : 'window', size:`${innerWidth}×${innerHeight}`, found:[...found] };
}
