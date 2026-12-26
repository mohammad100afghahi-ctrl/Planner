/* Synthetic data for local visual checks. Content mirrors the UX Pilot sample
   screens (same kinds and amounts of items) so the comparison is like-for-like. */
(function(){
  const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
  const at = (n, h, m) => { const d = new Date(); d.setDate(d.getDate() + n); d.setHours(h, m || 0, 0, 0); return d.toISOString(); };
  const T = { design:'tag-design', en:'tag-en', madar:'tag-madar', personal:'tag-personal', office:'tag-office' };
  const tags = [
    { id:T.design, name:'دیزاین', color:'#6366f1', created_at:at(-90, 9) },
    { id:T.en, name:'انگلیسی', color:'#f59e0b', created_at:at(-90, 9, 1) },
    { id:T.madar, name:'پروژه مدار', color:'#10b981', created_at:at(-90, 9, 2) },
    { id:T.personal, name:'شخصی', color:'#f43f5e', created_at:at(-90, 9, 3) },
    { id:T.office, name:'اداری', color:'#64748b', created_at:at(-90, 9, 4) },
  ];
  let n = 0;
  const task = (o) => Object.assign({
    id:'task-' + (++n), title:'', notes:null, done:false, completed_at:null, priority:null, date:null,
    duration_min:null, reminder_at:null, reminder_kind:'once', reminder_lead_days:0, actual_min:null,
    difficulty:null, recurring_template_id:null, created_at:at(-n, 8), subtasks:[], task_tags:[],
  }, o);
  const tt = (...ids) => ids.map(tag_id => ({ tag_id }));
  const tasks = [
    task({ id:'task-design', title:'طراحی رابط کاربری اپلیکیشن مدار', notes:'تکمیل تمامی صفحات اصلی و بررسی حالت‌های واکنش‌گرا.', priority:'high', date:day(0), duration_min:45,
      reminder_at:at(0, 18, 30), task_tags:tt(T.design, T.madar),
      subtasks:[{ id:'sub-1', title:'طراحی اولیه وایر فریم‌ها', done:false, position:0 }, { id:'sub-2', title:'انتخاب پالت رنگی', done:true, position:1 }] }),
    task({ title:'تمرین Chunks بخش مکالمه', date:day(0), duration_min:20, task_tags:tt(T.en) }),
    task({ title:'بررسی نهایی هزینه‌های تعمیرات', date:day(-1), priority:'medium' }),
    task({ title:'ثبت هزینه‌های اشتراک ماهیانه', date:day(0), done:true, completed_at:at(0, 9) }),
    task({ title:'جواب دادن به ایمیل‌های کاری', date:day(0), done:true, completed_at:at(0, 10), task_tags:tt(T.office) }),
    task({ title:'مرور کارت‌های واژه', date:day(0), done:true, completed_at:at(0, 11), task_tags:tt(T.en), duration_min:15 }),
    task({ id:'task-contracts', title:'مطالعه قراردادها', date:day(-2), priority:'medium', duration_min:30, task_tags:tt(T.office) }),
    task({ title:'خرید قطعات برای تعمیرات', date:day(1), duration_min:40 }),
    task({ id:'task-doc', title:'تکمیل داکیومنت دیزاین سیستم', date:day(2), priority:'high', duration_min:90, task_tags:tt(T.design) }),
    task({ title:'بررسی هزینه‌های جاری و فاکتورها', priority:'medium', duration_min:20 }),
    task({ id:'task-intro', title:'نوشتن متن معرفی پروژه', duration_min:30, task_tags:tt(T.madar) }),
    task({ id:'task-files', title:'مرتب کردن فایل‌های طراحی', priority:'low' }),
    task({ id:'task-insurance', title:'تمدید بیمه ماشین', priority:'high', reminder_kind:'always' }),
    task({ title:'تعویض لامپ راهرو', shelved_at:at(-3, 12) }),
    task({ title:'جلسه با تیم توسعه', date:day(4), duration_min:60, task_tags:tt(T.madar) }),
    task({ title:'آماده کردن ارائه', date:day(6), priority:'high', duration_min:120, task_tags:tt(T.design) }),
    task({ title:'طراحی اولیه آیکون‌های اپلیکیشن', done:true, date:day(-12), completed_at:at(-10, 15), task_tags:tt(T.design), actual_min:50 }),
    task({ title:'بررسی قراردادهای فریلنسری', done:true, date:day(-15), completed_at:at(-14, 12), task_tags:tt(T.office) }),
    task({ title:'خرید هدیه تولد مادر', done:true, date:day(-40), completed_at:at(-38, 18), task_tags:tt(T.personal) }),
  ];
  // a steady streak: one finished task on each of the last 11 days
  for(let i = 1; i <= 11; i++) tasks.push(task({ title:'کار روزانه ' + i, done:true, date:day(-i), completed_at:at(-i, 20), duration_min:20 }));
  const recurring_templates = [
    { id:'tpl-review', title:'جلسه هفتگی مرور اهداف', notes:null, priority:'medium', duration_min:45, weekdays:[(new Date().getDay() + 2) % 7], active:true, reminder_time:null, reminder_days_before:0, created_at:at(-30, 9), recurring_template_tags:tt(T.personal) },
  ];
  const purchases = [
    { id:'p1', title:'مانیتور ۲۷ اینچ 4K', priority:'high', price:120000, bought:false, bought_at:null, created_at:at(-1, 10) },
    { id:'p2', title:'کتاب «Clean Code» نسخه فیزیکی', priority:'medium', price:25000, bought:false, bought_at:null, created_at:at(-5, 10) },
    { id:'p3', title:'کابل شارژ', priority:'low', price:8000, bought:false, bought_at:null, created_at:at(-6, 10) },
    { id:'p4', title:'هدفون Noise Cancelling', priority:'medium', price:95000, bought:true, bought_at:at(-3, 12), created_at:at(-20, 10) },
  ];
  const svg = (a, b) => 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="320" height="200" fill="url(#g)"/></svg>`);
  const line = (id, t, html, o) => ({ id, t, lv:0, html, ...o });
  const ideas = [
    // «دفتر»: a note in its own shape (doc), with a line already sent to «تسک‌ها»; the ones after it are from before «دفتر»
    { id:'n1', title:'برنامهٔ این هفته', pinned:true, rev:'r0', created_at:at(-1, 9), updated_at:at(0, 8), idea_tags:tt(T.personal), idea_images:[],
      body:'# اولویت‌ها\n۱. زبان\n۲. نظم\n## ایده‌ها\n- تمرین مکالمه\n  - فهرست اشتباه‌ها\n[ ] مرتب کردن فایل‌ها',
      doc:JSON.stringify({ v:1, links:{ b7:'task:task-files' }, blocks:[line('b1', 'h1', 'اولویت‌ها'), line('b2', 'ol', 'زبان'), line('b3', 'ol', 'نظم'), line('b4', 'h2', 'ایده‌ها'), line('b5', 'ul', 'تمرین <b>مکالمه</b>'), line('b6', 'ul', 'فهرست اشتباه‌ها', { lv:1 }), line('b7', 'todo', 'مرتب کردن فایل‌ها')] }) },
    { id:'i1', body:'طراحی یک سیستم هوشمند برای مدیریت یادگیری زبان انگلیسی بر اساس متد Chunks و بازخورد روزانه.', created_at:at(0, 9), idea_tags:tt(T.design, T.en), idea_images:[] },
    { id:'i2', body:'تغییر دکوراسیون اتاق کار به سبک مینیمال تیره با نورپردازی متمرکز برای افزایش تمرکز.', created_at:at(-3, 9), idea_tags:tt(T.personal), idea_images:[{ id:'im1', data_url:svg('#1e293b', '#475569'), position:0 }, { id:'im2', data_url:svg('#312e81', '#0f172a'), position:1 }] },
    { id:'i3', body:'استفاده از هوش مصنوعی برای تولید خودکار گزارش‌های هفتگی از روند پیشرفت پروژه‌ها و تسک‌های انجام شده.', created_at:at(-7, 9), idea_tags:tt(T.madar), idea_images:[] },
    // starts with an English word but is Persian, plus a line wholly in English: each line keeps its own direction (ui-shell.js settleTextDir)
    { id:'i4', body:'CrewAI یه فریم‌ورک برای ساختن چند ایجنته که با هم کار می‌کنن (مثلاً ۳ تا).\nClaude Agent SDK هم همین کار رو می‌کنه، ولی ساده‌تر.\nRead the docs first, then try one small agent.', created_at:at(-9, 9), idea_tags:tt(T.madar), idea_images:[] },
  ];
  const subscriptions = [
    { id:'s1', name:'Spotify Premium', cycle:'monthly', next_renewal:day(-3), active:true, notify_days_before:2, note:null },
    { id:'s2', name:'Figma Professional', cycle:'yearly', next_renewal:day(21), active:true, notify_days_before:3, note:'برای پروژه‌های شخصی و فریلنسری' },
    { id:'s3', name:'Netflix Premium', cycle:'monthly', next_renewal:day(10), active:false, notify_days_before:3, note:null },
    { id:'s4', name:'Meshy Pro', cycle:'once', next_renewal:day(2), active:true, notify_days_before:3, note:'فقط یه ماه' },
    { id:'s5', name:'Mobo movies', cycle:'once', next_renewal:day(-4), active:true, notify_days_before:0, note:null },
    { id:'s6', name:'Affinity Suite', cycle:'lifetime', next_renewal:null, active:true, notify_days_before:3, note:null },
  ];
  const prompts = [
    { id:'pr1', title:'طراحی کامپوننت‌های تیره', body:'Create a set of high-fidelity dark mode UI components for a productivity app using Tailwind CSS colors. Focus on slate and indigo tones, with subtle borders and glassmorphism effects, and keep the spacing consistent across every component.', category:'UI Design', note:null, favorite:true, created_at:at(-2, 9) },
    { id:'pr2', title:'اصلاح نگارش انگلیسی', body:'Act as a professional editor. Review the following text for grammatical errors, formal tone, and clarity. Provide suggestions for better vocabulary choices consistent with C1 level.', category:'انگلیسی', note:null, favorite:false, created_at:at(-7, 9) },
    { id:'pr3', title:'تحلیل رفتار کاربر', body:'Analyze the provided JSON data of user interactions. Identify patterns in feature usage, peak activity times, and potential churn indicators. Summary should be in bullet points.', category:'Data Analysis', note:'برای گزارش ماهانه', favorite:false, created_at:at(-20, 9) },
  ];
  const wins = [
    { id:'w1', title:'بالاخره طراحی پروتوتایپ اپلیکیشن مدار رو تموم کردم', hardship:'خیلی خسته بودم و فک می‌کردم به ددلاین نمی‌رسم.', why:'باعث شد بفهمم تمرکز عمیق حتی در زمان محدود چقدر می‌تونه معجزه کنه.', tag_ids:[T.design], happened_on:day(-1), created_at:at(-1, 21) },
    { id:'w2', title:'۳۰ دقیقه زودتر از همیشه بیدار شدم و مدیتیشن کردم', hardship:'شب قبلش دیر خوابیده بودم و بدنم خیلی سنگین بود.', why:'شروع روز با آرامش تاثیر خیلی زیادی روی تمرکز بقیه ساعت‌های روزم داشت.', tag_ids:[T.personal], happened_on:day(-5), created_at:at(-5, 21) },
  ];
  const wd = new Date().getDay();
  const mother_care = { why:'بیماری‌اش از بیرون دیده نمی‌شه. وقتی مدتی از آخرین حمله گذشته و حالش خوب به نظر میاد، هنوز مریضه.', remind_days:[wd, (wd + 2) % 7, (wd + 4) % 7], show_on_today:true, push:true };
  const mother_care_items = [
    { id:'m1', kind:'do', category:'استرس و حرف زدن', body:'بپرس «امروز چطوری؟» و واقعاً گوش بده.', created_at:at(-30, 9) },
    { id:'m2', kind:'do', category:'بدن و حرکت', body:'ممکنه تعادلش کم باشه؛ مسیرهای خونه رو خلوت نگه دار و تو پله‌ها کنارش باش.', created_at:at(-30, 9, 1) },
    { id:'m3', kind:'dont', category:'گرما', body:'تو گرمای وسط روز نبرش بیرون یا خرید.', created_at:at(-30, 9, 2) },
  ];
  const home_repairs = [
    { id:'r1', title:'تعمیر شیر آب آشپزخانه', room:'آشپزخونه', urgency:'urgent', who:'pro', trade:'لوله‌کش', status:'open', est_cost:120000, actual_cost:null, note:'نشت شدید آب', task_id:null, created_at:at(-4, 9), done_at:null },
    { id:'r2', title:'تعویض لامپ‌های راهرو', room:'راهرو', urgency:'soon', who:'self', trade:'', status:'waiting', est_cost:60000, actual_cost:null, note:'', task_id:null, created_at:at(-3, 9), done_at:null },
    { id:'r3', title:'تعمیر قفل در بالکن', room:'پذیرایی', urgency:'whenever', who:'pro', trade:'قفل‌ساز', status:'done', est_cost:40000, actual_cost:45000, note:'', task_id:null, created_at:at(-20, 9), done_at:at(-6, 12) },
  ];
  const home_repair_parts = [
    { id:'hp1', repair_id:'r1', name:'واشر سرامیکی', bought:false, created_at:at(-4, 9) },
    { id:'hp2', repair_id:'r1', name:'نوار تفلون', bought:true, created_at:at(-4, 9, 1) },
    { id:'hp3', repair_id:'r2', name:'فیوز مینیاتوری ۱۶ آمپر', bought:false, created_at:at(-3, 9) },
    { id:'hp4', repair_id:'r2', name:'لامپ هالوژن سقفی (۲ عدد)', bought:false, created_at:at(-3, 9, 1) },
  ];
  const home_maintenance = [
    { id:'hm1', title:'سرویس پکیج', room:'کل خونه', every_months:12, next_due:day(-5), last_done:day(-370), who:'pro', trade:'تأسیسات و پکیج', note:'', task_id:null, created_at:at(-400, 9) },
    { id:'hm2', title:'تعویض فیلتر تصفیه آب', room:'آشپزخونه', every_months:6, next_due:day(90), last_done:day(-90), who:'self', trade:'', note:'', task_id:null, created_at:at(-200, 9) },
  ];
  const english_settings = { class_days:[6, 2, 4], class_time:'18:00', class_times:{ 6:'20:30', 2:'17:00', 4:'18:00' }, class_minutes:90, practice_time:'20:00', push:true,
    habit_start:day(-12), rest_day:5, habit_steps:{} };
  const english_homework = [
    { id:'hw1', title:'Writing Practice - Formal Letter', unit:'Unit 5', assigned_on:day(-2), due_on:day(3), created_at:at(-2, 20) },
    { id:'hw0', title:'Reading: Sustainable Energy', unit:'Unit 4', assigned_on:day(-9), due_on:day(-4), created_at:at(-9, 20) },
    { id:'hw2', title:'Workbook p. 30-31', unit:'Unit 3', assigned_on:day(-16), due_on:day(-12), created_at:at(-16, 20) },
    { id:'hw3', title:'Listening: Track 3.4', unit:'Unit 3', assigned_on:day(-20), due_on:day(-16), created_at:at(-20, 20) },
    { id:'hw4', title:'Old grammar sheet', unit:'Unit 2', assigned_on:day(-30), due_on:day(-26), shelved_at:at(-2, 10), created_at:at(-30, 20) },
  ];
  const chunk = (o) => Object.assign({ done:false, done_at:null, actual_min:null, difficulty:null, skips:[], position:0 }, o);
  const english_chunks = [
    chunk({ id:'c1', homework_id:'hw1', title:'Vocabulary: Greeting & Closing', minutes:15, day:day(0), position:0, done:true, done_at:at(0, 8), created_at:at(-2, 20) }),
    chunk({ id:'c2', homework_id:'hw1', title:'Draft: Opening Paragraph', minutes:20, day:day(0), position:1, created_at:at(-2, 20, 1) }),
    chunk({ id:'c3', homework_id:'hw1', title:'Draft: Body Paragraphs', minutes:25, day:day(1), position:2, created_at:at(-2, 20, 2) }),
    chunk({ id:'c0', homework_id:'hw0', title:'Read the article', minutes:15, day:day(-6), position:0, done:true, done_at:at(-6, 19), created_at:at(-9, 20) }),
    chunk({ id:'c4', homework_id:'hw2', title:'Exercise A', minutes:10, day:day(-15), position:0, done:true, done_at:at(-14, 19), created_at:at(-16, 20) }),
    chunk({ id:'c5', homework_id:'hw2', title:'Exercise B', minutes:10, day:day(-15), position:1, created_at:at(-16, 20, 1) }),
    chunk({ id:'c6', homework_id:'hw3', title:'Listen twice', minutes:15, day:day(-19), position:0, created_at:at(-20, 20) }),
    chunk({ id:'c7', homework_id:'hw4', title:'Grammar sheet', minutes:20, day:day(-29), position:0, created_at:at(-30, 20) }),
  ];
  const english_practice = [{ day:day(-5), created_at:at(-5, 21), spoke:true, listened:true }];
  let sn = 0;
  const sess = (d, minutes, source = 'timer') => ({ id:'s' + (++sn), day:day(d), source, started_at:source === 'timer' ? at(d, 19) : null,
    target_min:source === 'timer' ? minutes : null, ended_at:at(d, 19, minutes), minutes, completed:source === 'timer', recalled:false, created_at:at(d, 19) });
  const english_sessions = [sess(-7, 30), sess(-6, 20, 'manual'), sess(-4, 20), sess(-4, 15, 'manual'), sess(-2, 15), sess(-9, 30), sess(-10, 30)];
  const english_misses = [];
  const backups = [{ id:'b1', kind:'download', created_at:at(-12, 10), counts:{ tasks:38 } }, { id:'b2', kind:'auto', created_at:at(-4, 3), counts:{ tasks:40 } }];
  // هوشاور › گزارش شبانه: days run 07:00 → 07:00, like the app (hooshavar-night.js)
  const nd = n => { const d = new Date(Date.now() - 7 * 3600_000); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const night = (n, o) => Object.assign({ day:nd(n), created_at:at(n + 1, 1, 20), saved_at:at(n + 1, 1, 24), mood:5, did:null, zero_day:false, tomorrow:null, step:null, complete:true }, o);
  const hooshavar_night = [
    night(-1, { mood:6.5, did:'با یه دوست تلفنی حرف زدم', tomorrow:'step', step:'ده دقیقه پیاده‌روی' }),
    night(-2, { mood:4, zero_day:true, tomorrow:'rest' }),
    night(-3, { mood:7, did:'غذا درست کردم', complete:false }),
    night(-5, { mood:5.5, did:'اومدم جلسه و تا آخرش موندم، حتی وقتی حوصله‌ش نبود', tomorrow:'step', step:'یه ایمیل' }),
    night(-6, { mood:3, complete:false }),
  ];
  // the old «یادآوری‌ها» table: a row moved into a task (since deleted) must stay out of the brief
  const reminders = [{ id:'rem-migrated', title:'یادآوری قدیمیِ منتقل‌شده', kind:'once', date:day(-59), lead_days:1, note:null,
    done:false, migrated_task_id:'rem-migrated', created_at:at(-80, 9) }];
  // «پروژه‌ها» (ui-projects.js): made-up projects
  const projects = [['pr-app', 'اپ دفترچه', '#e24e50'], ['pr-shop', 'سایت فروشگاه', '#22c7dd'], ['pr-bot', 'ربات یادآور', '#7fbf6a']]
    .map(([id, name, color], n) => ({ id, name, color, position:n, created_at:at(-30, 9 + n) }));
  const pi = (id, project_id, kind, stage, body, o) => Object.assign({ id, project_id, kind, stage, body, note:'', created_at:at(-5, 9), stage_at:at(-2, 9), project_item_images:[] }, o);
  const project_items = [
    pi('p1', 'pr-app', 'bug', 'new', 'وقتی صفحه رو می‌چرخونی متن تایپ‌شده پاک می‌شه', { stage_at:at(0, 8) }),
    pi('p2', 'pr-app', 'bug', 'new', 'دکمهٔ ذخیره روی گوشی کوچیک زیر کیبورد می‌ره', { note:'فقط توی حالت افقی هنوز پنهونه' }),
    pi('p3', 'pr-app', 'idea', 'new', 'حالت تاریک خودکار بر اساس ساعت', { project_item_images:[{ id:'pim1', data_url:svg('#1e293b', '#475569'), position:0 }] }),
    pi('p4', 'pr-app', 'question', 'new', 'می‌شه بدون اینترنت هم عکس اضافه کرد؟\nOr is it only text for now?'),
    pi('p5', 'pr-app', 'bug', 'ai', 'اعلان دو بار پشت سر هم میاد'),
    pi('p6', 'pr-app', 'idea', 'ai', 'Export to PDF from the list page'),
    pi('p7', 'pr-app', 'question', 'ai', 'فرق ذخیرهٔ محلی و ابری اینجا چیه؟'),
    pi('p8', 'pr-app', 'bug', 'done', 'ورود بعضی وقت‌ها دو بار رمز می‌خواست'),
    pi('p9', 'pr-shop', 'bug', 'new', 'سبد خرید بعد از رفرش خالی می‌شه'),
    pi('p10', 'pr-shop', 'idea', 'ai', 'فیلتر بر اساس قیمت'),
  ];
  // «ابزارها» (ui-tools.js): made-up tools
  const tool = (id, name, position, config) => ({ id, name, position, config:JSON.stringify(config), remind_at:null, reminded_on:null, kind:config.mode, brief:!!config.brief, created_at:at(-40, 9 + position) });
  const op = (id, label, color) => ({ id, label, color });
  const tools = [
    tool('tl-water', 'لیوان آب', 0, { icon:'droplet', color:'#22c7dd', mode:'log', once:true, fields:[{ id:'n', type:'number', label:'آب', unit:'لیوان' }], views:['chart', 'month'], quick:{ field:'n', step:1 }, goal:{ period:'day', field:'n', target:8, dir:'min' }, stats:[] }),
    tool('tl-books', 'کتاب‌ها', 1, { icon:'book', color:'#8b8cf0', mode:'list', fields:[{ id:'t', type:'text', label:'اسم کتاب' }, { id:'w', type:'text', label:'نویسنده' }, { id:'s', type:'choice', label:'وضعیت', options:[op('a', 'می‌خوام بخونم', '#c9c9d1'), op('b', 'دارم می‌خونم', '#ffb700'), op('c', 'خوندم', '#7fbf6a')] }, { id:'r', type:'rate', label:'امتیاز' }], views:['list', 'board'], stats:[] }),
    tool('tl-plants', 'گل‌ها', 2, { icon:'seedling', color:'#7fbf6a', mode:'list', cycle:{ days:7 }, task:true, brief:true, fields:[{ id:'t', type:'text', label:'اسم گل' }, { id:'p', type:'choice', label:'جاش', options:[op('a', 'پذیرایی', '#22c7dd'), op('b', 'بالکن', '#ffb700')] }], views:['list'], stats:[] }),
    tool('tl-sleep', 'خواب', 3, { icon:'moon', color:'#e06bb0', mode:'log', once:true, fields:[{ id:'h', type:'number', label:'خواب', unit:'ساعت', avg:true }, { id:'q', type:'rate', label:'کیفیت' }], views:['chart', 'month', 'list'], stats:[{ agg:'avg', field:'h', scope:'week' }, { agg:'avg', field:'h', scope:'month' }] }),
    // a daily tick made before ticks opened on the page: no quick button, more than one entry a day allowed
    tool('tl-brush', 'مسواک', 4, { icon:'star', color:'#ffb700', mode:'log', once:false, fields:[{ id:'c', type:'check', label:'مسواک' }], views:['month'], goal:{ period:'week', field:null, target:3, dir:'min' }, stats:[{ agg:'streak' }, { agg:'count', scope:'month' }] }),
  ];
  const te = (id, tool_id, n, data) => ({ id, tool_id, on_day:null, created_at:at(n, 9), data:JSON.stringify(data) });
  const tool_entries = [
    ...[1, 2, 4].map(i => te('te-c' + i, 'tl-brush', -i, { day:day(-i), v:{ c:true } })),
    ...[3, 7, 8, 5, 9, 6, 8, 4, 7, 8, 6, 5].map((n, i) => te('te-w' + i, 'tl-water', -i, { day:day(-i), v:{ n } })),
    ...[7.5, 6, 8, 7, 5.5, 8.5, 7, 6.5, 7, 8].map((h, i) => te('te-s' + i, 'tl-sleep', -i, { day:day(-i), v:{ h, q:h > 7 ? 4 : 3 } })),
    ...[['شازده کوچولو', 'اگزوپری', 'c', 5], ['بوف کور', 'صادق هدایت', 'b', null], ['Sapiens', 'Yuval Noah Harari', 'a', null], ['کلیدر', 'محمود دولت‌آبادی', 'a', null]].map(([t, w, s, r], i) => te('te-b' + i, 'tl-books', -9 + i, { v:{ t, w, s, r } })),
    ...[['پتوس', 'a', 7, -7], ['کاکتوس', 'b', 30, -12], ['سانسوریا', 'a', 14, -16]].map(([t, p, every, last], i) => te('te-p' + i, 'tl-plants', -30 + i, { v:{ t, p }, every, last:day(last) })),
  ];
  window.FIXTURE = {
    encouragement:'هر گام کوچک، بخشی از یک مسیر بزرگ است. تو از دیروزت بهتری.',
    tables:{ tools, tool_entries, tags, tasks, recurring_templates, tag_goals:[{ tag_id:T.design, weekly_minutes:600, reason:'به دلیل ددلاین پروژه مدار' }, { tag_id:T.en, weekly_minutes:300, reason:'برای حفظ زنجیره یادگیری' }],
      purchases, ideas, projects, project_items, subscriptions, reminders, prompts, wins, mother_care_items, mother_care:[mother_care],
      home_repairs, home_repair_parts, home_maintenance, english_settings:[english_settings], tv_settings:[{ birth_date:'1995-03-21', place_name:'تهران', place_lat:35.6944, place_lon:51.4215, sleep_from:null, sleep_to:null }], english_homework, english_chunks, english_practice, english_sessions, english_misses, backups, hooshavar_night, streak_settings:[] },
  };
})();
