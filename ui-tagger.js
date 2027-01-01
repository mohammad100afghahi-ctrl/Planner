/* «تگ خودکار»: a small model that gives a new task its tag. It lives and learns on the device — titles are
   locked before they leave it, so no server and no outside AI ever reads them.
   One yes/no logistic regression per tag over the words of the title. It is trained from scratch in a few ms, whenever
   its examples change, on two things:
     · what the user decided: tasks and weekly tasks whose tags they set (tags_auto = false, or null = from before
       this model). A tag the model itself put (tags_auto = true) never teaches it, or it would learn its own mistakes;
     · TAGGER_TOPICS: common words of common topics, tied to the user's tags by the tag's name. This is what it
       knows before the user has taught it anything.
   No tag says yes → the catch-all tag («متفرقه»…) if there is one, else none. */
const TAGGER_TOPICS = [
  { name:/^(ai|هوش مصنوعی|هوشواره|claude|chatgpt|کلاد)$/, words:'ai|هوش مصنوعی|هوشواره|کلاد|کلاود|کلود|کلاد کد|claude|claude code|anthropic|آنتروپیک|chatgpt|gpt|چت جی پی تی|جمینای|gemini|پرامپت|prompt|ایجنت|agent|mcp|مدل زبانی|آنتی گراویتی|openai|midjourney' },
  { name:/^(پایتون|python|برنامه نویسی|کدنویسی|کد|programming|coding)$/, words:'پایتون|python|لیتکد|leetcode|کدنویسی|الگوریتم|django|جنگو|flask|pandas|numpy|دیباگ|سوال پایتون|تمرین پایتون' },
  { name:/^(انگلیسی|زبان|زبان انگلیسی|english|آیلتس|ielts)$/, words:'انگلیسی|زبان انگلیسی|english|زبان|یادگیری زبان|لغت|واژه|گرامر|grammar|vocabulary|آیلتس|ielts|تافل|toefl|مکالمه|ریدینگ|reading|لیسنینگ|listening|speaking|writing|top notch|word skills|pages|unit|معلم انگلیسی|کلاس زبان|تکلیف زبان' },
  { name:/^(شطرنج|chess)$/, words:'شطرنج|chess|پازل شطرنج|لیچس|lichess|گشایش|آخر بازی|کیش و مات|chess.com' },
  { name:/^(ورزش|تمرین|بدنسازی|باشگاه|فیتنس|sport|gym|workout)$/, words:'ورزش|باشگاه|بدنسازی|دویدن|پیاده روی|دوچرخه|اسپینینگ|بایک فیت|شنا|یوگا|کشش|حرکات کششی|نرمش|دمبل|اسکات|پلانک|تردمیل|کوهنوردی|فوتبال|والیبال|بسکتبال|تنیس|gym|workout|کاردیو' },
  { name:/^(سلامت|سلامتی|پزشکی|دکتر|درمان|health)$/, words:'دکتر|پزشک|دارو|قرص|آزمایش|آزمایش خون|دندون|دندانپزشک|نوبت دکتر|بیمارستان|درمانگاه|چکاپ|واکسن|ویتامین|نسخه|داروخانه' },
  { name:/^(خرید|خریدها|shopping)$/, words:'خرید|بخرم|سفارش بدم|سوپرمارکت|نون|میوه|فروشگاه|بازار' },
  { name:/^(خانه|خونه|منزل|کارهای خانه|کار خانه|home)$/, words:'خونه|خانه|ظرف|ظرفشویی|لباسشویی|جارو|تمیز کردن|نظافت|آشپزی|کمد|دستگیره|نصب|تعمیر|شیر آب|لامپ|اتاق|حیاط|باغچه|گلدون' },
  { name:/^(مالی|پول|حساب|بانک|finance)$/, words:'بانک|قسط|قبض|وام|واریز|پرداخت|حقوق|مالیات|بیمه|کارت بانکی|بدهی|بودجه|فاکتور' },
  { name:/^(کار|اداری|شغل|شرکت|work|office)$/, words:'جلسه کاری|قرارداد|ایمیل کاری|گزارش کار|مدیر|همکار|شرکت|اداره|مشتری|رزومه|استخدام|ارائه' },
  { name:/^(مطالعه|کتاب|کتابخوانی|reading|books)$/, words:'کتاب|مطالعه|کتاب خوندن|رمان|فصل|کتابخونه|خلاصه کتاب|کتاب صوتی' },
  { name:/^(درس|دانشگاه|مدرسه|تحصیل|study)$/, words:'درس|امتحان|دانشگاه|مدرسه|جزوه|استاد|کنکور|پایان نامه|مقاله|تکلیف' },
  { name:/^(خانواده|family)$/, words:'مامان|بابا|مادر|پدر|خواهر|برادر|خاله|عمو|دایی|عمه|مادربزرگ|پدربزرگ|خانواده|تولد' },
  { name:/^(دیزاین|طراحی|گرافیک|design)$/, words:'طراحی|دیزاین|design|فیگما|figma|لوگو|آیکون|رابط کاربری|ui|ux|فتوشاپ|گرافیک|پوستر' },
  { name:/^(محتوا|تولید محتوا|یوتیوب|اینستاگرام|content)$/, words:'تولید محتوا|سناریو|تدوین|ضبط ویدیو|کپشن|پست اینستاگرام|ریلز|یوتیوب|تامنیل|پادکست' },
  { name:/^(موسیقی|ساز|گیتار|پیانو|music)$/, words:'موسیقی|گیتار|پیانو|ساز|آهنگ|نت|تمرین ساز|سلفژ' },
];
const TAGGER_CATCH_ALL = /^(متفرقه|سایر|بقیه|غیره|عمومی|متفرق|other|misc|general)$/;
const TAGGER_STOP = new Set('و در به از که رو را با برای واسه واسم برام تا هم یه یک این اون آن من تو ما شما خودم خود خودش توی روی بشه بشن بکنم بکنیم کنم کنیم کن کردن کرده بکنن شدن شده میشه می باید است هست بود دارم داریم یا اگه چه چی چطور چطوری چون ولی اما بعد قبل همه هر چند جدید بیشتر مورد موارد انجام the a an of to for and in on with'.split(' '));

const taggerNorm = s => String(s || '').toLowerCase().replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[ۀة]/g, 'ه').replace(/[أإ]/g, 'ا').replace(/[\u064B-\u065F\u0670\u0640]/g, '')
  .replace(/https?:\/\/\S+/g, ' ').replace(/[۰-۹٠-٩\d]+/g, ' ').replace(/[^\p{L}]+/gu, ' ').trim();
// «کتاب‌هام» and «کتاب» are one word to it
const taggerStem = w => w.length > 4 ? w.replace(/(هایی|هامون|هاشون|های|هام|هات|هاش|ها)$/, '') || w : w;
function taggerFeatures(text){
  const words = taggerNorm(text).split(' ').filter(Boolean).map(taggerStem), out = new Set();
  words.forEach((w, i) => {
    if(w.length > 1 && !TAGGER_STOP.has(w)) out.add(w);
    if(i && !(TAGGER_STOP.has(w) && TAGGER_STOP.has(words[i - 1]))) out.add(words[i - 1] + ' ' + w);
  });
  return [...out];
}
/* tags: [{ id, name }], examples: [{ title, tagIds }] (one per title). Returns title => tagIds */
function taggerTrain(tags, examples){
  const catchAll = tags.find(t => TAGGER_CATCH_ALL.test(taggerNorm(t.name)));
  const real = tags.filter(t => t !== catchAll);
  const docs = [], add = (text, ids, weight) => { const f = taggerFeatures(text); if(f.length) docs.push({ f, ids, weight }); };
  const topicTags = topic => real.filter(t => topic.name.test(taggerNorm(t.name))).map(t => t.id);
  // words of a topic the user has no tag for still say «not one of the others»
  TAGGER_TOPICS.forEach(topic => { const ids = topicTags(topic); topic.words.split('|').forEach(w => add(w, ids, ids.length ? 1 : .5)); });
  real.forEach(t => add(t.name, [t.id], 2));
  examples.forEach(e => add(e.title, e.tagIds, 1.5));
  const index = new Map();
  docs.forEach(d => { d.x = d.f.map(f => { if(!index.has(f)) index.set(f, index.size); return index.get(f); }); });
  const models = real.map(tag => {
    const w = new Float64Array(index.size); let bias = -2;
    const grad = new Float64Array(index.size);
    for(let step = 0; step < 150; step++){
      grad.fill(0); let gb = 0;
      for(const d of docs){
        let z = bias; for(const i of d.x) z += w[i];
        const yes = d.ids.includes(tag.id), g = d.weight * (yes ? 3 : 1) * (1 / (1 + Math.exp(-z)) - (yes ? 1 : 0));
        gb += g; for(const i of d.x) grad[i] += g;
      }
      for(let i = 0; i < w.length; i++) w[i] -= .12 * (grad[i] + .08 * w[i]);
      bias = Math.min(-1.5, bias - .01 * gb); // a title it knows nothing about is never a yes
    }
    return { id:tag.id, w, bias };
  });
  const known = new Map(examples.map(e => [taggerNorm(e.title), e.tagIds]));
  return title => {
    const same = known.get(taggerNorm(title));
    if(same) return [...same];
    const x = taggerFeatures(title).map(f => index.get(f)).filter(i => i !== undefined);
    const scored = models.map(m => ({ id:m.id, p:1 / (1 + Math.exp(-x.reduce((z, i) => z + m.w[i], m.bias))) })).filter(s => s.p >= .5).sort((a, b) => b.p - a.p);
    if(scored.length) return scored.slice(0, 2).map(s => s.id);
    return catchAll && taggerNorm(title) ? [catchAll.id] : [];
  };
}

/* ---------- on the user's own tasks ---------- */
let taggerMemo = { key:'', guess:null };
function taggerExamples(){
  const byTitle = new Map(), own = new Set(state.tags.map(t => t.id));
  const take = x => {
    if(x.tagsAuto === true || (x.tagsAuto !== false && !x.tagIds.length)) return; // the model's own, or never looked at
    const key = taggerNorm(x.title), had = byTitle.get(key);
    if(key && !(had && had.sure && x.tagsAuto !== false)) byTitle.set(key, { title:x.title, tagIds:x.tagIds.filter(id => own.has(id)), sure:x.tagsAuto === false });
  };
  const weekly = new Set(state.recurringTemplates.map(t => t.id));
  // oldest first, so the newest decision about a title stays; a weekly task speaks for its turns
  [...state.shelvedTasks, ...state.tasks].reverse().filter(t => !weekly.has(t.recurringTemplateId)).forEach(take);
  state.recurringTemplates.forEach(take);
  return [...byTitle.values()];
}
function taggerGuess(title){
  if(!state.tags.length || tasksLocked() || !String(title || '').trim()) return [];
  const examples = taggerExamples(), key = JSON.stringify([state.tags.map(t => [t.id, t.name]), examples]);
  if(taggerMemo.key !== key) taggerMemo = { key, guess:taggerTrain(state.tags, examples) };
  return taggerMemo.guess(title);
}
// a task made without the form (quick field, voice, widget, «دفتر»…) gets its tag before it is shown
function taggerTag(t){ t.tagIds = taggerGuess(t.title); t.tagsAuto = true; return t; }
// …and this writes it, once the task itself is on the server
const taggerRows = tasks => tasks.flatMap(t => t.tagIds.map(tag_id => ({ task_id:t.id, tag_id })));
async function taggerStore(t){
  if(!t.tagIds.length) return;
  const { error } = await sb.from('task_tags').insert(taggerRows([t]));
  if(error) writeFailed('auto tag', error);
}
/* the form: the tag follows the title while it is typed, until the user touches the tags (editorToggleTag) */
function taggerDraft(){
  const ed = state.taskEditor;
  if(ed && ed.mode === 'create' && ed.draft.tagsAuto === true) ed.draft.tagIds = taggerGuess(ed.draft.title);
}
function taggerTyped(){
  const ed = state.taskEditor;
  if(!ed || ed.mode !== 'create' || ed.draft.tagsAuto !== true) return;
  const was = ed.draft.tagIds.join();
  taggerDraft();
  if(ed.draft.tagIds.join() === was) return;
  // only the tile (and the open tag panel) change: a full render would disturb the keyboard
  const tile = document.querySelector('.te-tile[data-tile="tags"]'), panel = document.querySelector('.te-panel');
  if(tile) tile.outerHTML = taskTile(ed, 'tags');
  if(panel && ed.open === 'tags') panel.innerHTML = TASK_PANELS.tags(ed, ed.draft);
}
