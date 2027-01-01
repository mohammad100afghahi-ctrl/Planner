/* «تگ خودکار»: a small model that gives a new task its tag. It lives and learns on the device — titles are
   locked before they leave it, so no server and no outside AI ever reads them.
   One yes/no logistic regression per tag over the words of the title. It is trained from scratch in a few ms, whenever
   its examples change, on two things:
     · what the user decided: tasks and weekly tasks whose tags they set (tags_auto = false, or null = from before
       this model). A tag the model itself put (tags_auto = true) never teaches it, or it would learn its own mistakes;
     · TAGGER_TOPICS and TAGGER_MADE_UP: common words and made-up tasks of common topics, tied to the user's tags by
       the tag's name. This is what it knows before the user has taught it anything.
   No tag says yes → the catch-all tag («متفرقه»…) if there is one, else none. */
const TAGGER_TOPICS = [
  { made:'ai', name:/^(ai|هوش مصنوعی|هوشواره|claude|chatgpt|کلاد)$/, words:'ai|هوش مصنوعی|هوشواره|کلاد|کلاود|کلود|کلاد کد|claude|claude code|anthropic|آنتروپیک|chatgpt|gpt|چت جی پی تی|جمینای|gemini|پرامپت|prompt|ایجنت|agent|mcp|مدل زبانی|آنتی گراویتی|openai|midjourney' },
  { made:'code', name:/^(پایتون|python|برنامه نویسی|کدنویسی|کد|programming|coding)$/, words:'پایتون|python|لیتکد|leetcode|کدنویسی|الگوریتم|django|جنگو|flask|pandas|numpy|دیباگ|سوال پایتون|تمرین پایتون' },
  { made:'english', name:/^(انگلیسی|زبان|زبان انگلیسی|english|آیلتس|ielts)$/, words:'انگلیسی|زبان انگلیسی|english|زبان|یادگیری زبان|لغت|واژه|گرامر|grammar|vocabulary|آیلتس|ielts|تافل|toefl|مکالمه|ریدینگ|reading|لیسنینگ|listening|speaking|writing|top notch|word skills|pages|unit|معلم انگلیسی|کلاس زبان|تکلیف زبان' },
  { made:'chess', name:/^(شطرنج|chess)$/, words:'شطرنج|chess|پازل شطرنج|لیچس|lichess|گشایش|آخر بازی|کیش و مات|chess.com' },
  { made:'sport', name:/^(ورزش|تمرین|بدنسازی|باشگاه|فیتنس|sport|gym|workout)$/, words:'ورزش|باشگاه|بدنسازی|دویدن|پیاده روی|دوچرخه|اسپینینگ|بایک فیت|شنا|یوگا|کشش|حرکات کششی|نرمش|دمبل|اسکات|پلانک|تردمیل|کوهنوردی|فوتبال|والیبال|بسکتبال|تنیس|gym|workout|کاردیو' },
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
  { made:'talk', name:/^(مشاور|مشاوره|روانشناس|روانشناسی|تراپی|therapy|counselling)$/, words:'مشاور|مشاوره|روانشناس|روانکاو|تراپی|تراپیست|رواندرمانی|جلسه مشاوره|تمرین مشاور|تکلیف مشاور|اضطراب|احساسات' },
  { name:/^(موسیقی|ساز|گیتار|پیانو|music)$/, words:'موسیقی|گیتار|پیانو|ساز|آهنگ|نت|تمرین ساز|سلفژ' },
];
/* Made-up tasks: whole sentences, so it also learns which everyday words («برم», «مرور کنم», «جلسه») say nothing about a topic.
   A group belongs to the topic of the same key; `none` is everyday life. None of them is a task of the user's. */
const TAGGER_MADE_UP = {
  ai:`از چت جی‌پی‌تی بپرسم چی بپزم|یه پرامپت خوب برای خلاصه کردن متن بنویسم|با کلاد یه سایت ساده بسازم|اشتراک کلاد رو تمدید کنم|مدل جدید جمینای رو امتحان کنم|با هوش مصنوعی عکس پروفایل درست کنم
    |ایجنت خودم رو راه بندازم|دادن فایل‌ها به کلاد برای مرتب کردن|مقایسهٔ چند تا مدل هوش مصنوعی|ببینم کدوم هوش مصنوعی برای ترجمه بهتره|دورهٔ پرامپت‌نویسی رو ببینم|یه اسکیل جدید برای کلاد کد بنویسم
    |از هوش مصنوعی برای برنامهٔ سفر کمک بگیرم|وصل کردن mcp به کلاد|ساخت ربات با هوش مصنوعی|با میدجرنی یه پوستر بسازم|تنظیمات حافظهٔ چت جی‌پی‌تی رو عوض کنم|تست کوپایلت|گفتگوهای قدیمی کلاد رو پاک کنم
    |خبرهای جدید هوش مصنوعی رو بخونم|مشورت با هوش مصنوعی برای خرید گوشی|یه دستیار هوشمند برای خونه بسازم|تولید صدا با هوش مصنوعی|مدل رو روی لپ‌تاپ خودم اجرا کنم|سوالم رو از گروک و پرپلکسیتی بپرسم
    |به کلاد بگم این باگ رو درست کنه|پروژهٔ جدید توی کلاد باز کنم|محدودیت استفادهٔ کلاد رو چک کنم|نتیجهٔ تحقیق عمیق رو بخونم|llm محلی نصب کنم|با cursor یه اپ کوچیک بسازم|توکن‌های api رو بررسی کنم
    |به جی‌پی‌تی بدم متنم رو ویرایش کنه|ساخت ویدیو با هوش مصنوعی|نوت‌بوک ال‌ام رو یاد بگیرم|deepseek رو تست کنم|یه چت‌بات برای فروشگاه درست کنم|پلاگین جدید برای کلاد نصب کنم
    |کوپایلوت رو توی ورد روشن کنم|پرپلکسیتی رو جای گوگل امتحان کنم|notebooklm برای خلاصهٔ جزوه|به بات بگم جواب‌هاش کوتاه‌تر باشه|توکنم تموم شد، پلن رو ارتقا بدم|مدل رو با متن‌های خودم آموزش بدم|دستورهای ثابت چت‌بات رو بازنویسی کنم|گفت‌وگوی دیشب با بات رو ادامه بدم|ببینم چرا جواب اشتباه می‌ده مدل|ساخت لوگو با dall-e|سونو برای ساخت آهنگ|ران‌وی برای ویدیو|ollama رو نصب کنم|دستیار صوتی هوشمند|عامل هوشمند برای جواب ایمیل‌ها|n8n رو به gpt وصل کنم|تشخیص متن عکس با هوش مصنوعی|sonnet یا opus؟ مقایسه کنم|هاگینگ فیس رو بگردم`,
  code:`تابع‌ها توی پایتون رو تمرین کنم|فصل حلقه‌ها رو بخونم و کد بزنم|دو تا سوال آسون لیت‌کد حل کنم|لیست و دیکشنری رو مرور کنم|کلاس و شی‌گرایی رو یاد بگیرم|یه اسکریپت برای تغییر اسم فایل‌ها بنویسم
    |خطای کدم رو پیدا کنم|دورهٔ پایتون جلسهٔ ۱۲|تمرین‌های آخر فصل برنامه‌نویسی|ماشین حساب با پایتون بسازم|مرتب‌سازی حبابی رو پیاده‌سازی کنم|کدهام رو بذارم روی گیت‌هاب|گیت رو یاد بگیرم|کار با پانداس
    |یه ربات تلگرام با پایتون بنویسم|تمرین بازگشتی|while و for رو مرور کنم|نصب vscode و پایتون|یه بازی ساده با pygame|سوال‌های هکررنک|ساختمان داده رو بخونم|تست‌نویسی با pytest|وب اسکرپینگ با beautifulsoup
    |exception ها رو یاد بگیرم|پشته و صف رو تمرین کنم|کد دیروز رو تمیز کنم|try except تمرین کنم|متغیرها و رشته‌ها|sql مقدماتی|پروژهٔ پایانی دورهٔ برنامه‌نویسی|fastapi رو امتحان کنم|یک ساعت کد بزنم|یه سوال الگوریتم حل کنم
    |تابع بازگشتی فاکتوریل بنویسم|خروجی تابعم none می‌شه، درستش کنم|بازی حدس کلمه رو کد بزنم|دفترچه تلفن ساده با دیکشنری|ذخیره توی فایل json و csv|محیط مجازی venv بسازم|list comprehension و lambda|نصب کتابخونه با pip|اسکریپت مرتب کردن دانلودها|باگ حلقهٔ بی‌نهایت|ورودی گرفتن از کاربر و شرط if|نمودار با matplotlib|کار با api و requests|فصل فایل‌ها توی کتاب برنامه‌نویسی|دکوریتور و ژنراتور رو بفهمم|ماتریس و آرایهٔ دوبعدی|جستجوی دودویی|ریفکتور کد پروژه|کامیت و پوش کدها|جوپیتر نوت‌بوک رو راه بندازم|تمرین رشته‌ها و اسلایس|چالش روزانهٔ کدنویسی|سینتکس کلاس‌ها`,
  english:`بیست تا لغت جدید حفظ کنم|یه قسمت سریال رو با زیرنویس انگلیسی ببینم|تکلیف کلاس زبانم رو بنویسم|نیم ساعت پادکست انگلیسی گوش بدم|شدوئینگ یه ویدیوی کوتاه|گذشتهٔ ساده رو مرور کنم|صفحهٔ ۳۰ تا ۳۲ ورک‌بوک
    |با معلم زبان هماهنگ کنم|یه متن کوتاه به انگلیسی بنویسم|فلش‌کارت‌های انکی رو مرور کنم|دولینگو|تلفظ th رو تمرین کنم|کتاب ۵۰۴ درس ۸|unit 6 listening|فعل‌های بی‌قاعده|student book page 12|present perfect exercises
    |داستان کوتاه انگلیسی بخونم|با یکی انگلیسی حرف بزنم|ثبت‌نام آزمون آیلتس|جمله‌سازی با لغت‌های جدید|رایتینگ تسک ۲|اصطلاح‌های روزمره رو یاد بگیرم|دیکشنری لانگمن نصب کنم|وویس انگلیسی برای معلم بفرستم
    |حروف اضافه رو مرور کنم|workbook unit 3|یادداشت‌های کلاس زبان رو مرتب کنم|ویدیوی bbc learning english|امتحان میان‌ترم زبان|چانک‌های جدید رو تکرار کنم|phrasal verbs|american english file|ترجمهٔ یه پاراگراف به انگلیسی|جزوهٔ گرامر|آزمون تعیین سطح زبان
    |یه قسمت فرندز ببینم و جمله‌ها رو تکرار کنم|سخنرانی تد رو بدون زیرنویس گوش بدم|متن آهنگ خارجی رو معنی کنم|کلمه‌های درس قبل رو بنویسم|فرق since و for|مجهول و نقل قول رو مرور کنم|۵۰۴ کلمه|جواب تمرین‌های unit رو چک کنم|با پارتنر اسپیکینگم هماهنگ کنم|صدام رو ضبط کنم و تلفظم رو چک کنم|زمان‌های فعل رو جدول کنم|کامبلی یا ایتاکی|رمان ساده‌شدهٔ سطح دو بخونم|یه ایمیل رسمی به انگلیسی تمرین کنم|وکب جدید توی انکی وارد کنم|دیکته و هجی کلمه‌ها|vocabulary in use|essay writing practice|idioms and collocations|به لهجهٔ بریتیش گوش بدم|هر روز پنج تا جمله با لغت تازه|شرطی نوع دوم|interchange 2 unit 5|کلمه‌های هم‌معنی`,
  chess:`سه تا بازی سریع توی لیچس|دفاع سیسیلی رو یاد بگیرم|ده تا پازل تاکتیکی حل کنم|بازی دیروزم رو آنالیز کنم|آخر بازی رخ و شاه|گامبی وزیر|مسابقهٔ بلیتز آخر هفته|ویدیوی گشایش ایتالیایی|مات در دو حرکت|ریتینگم رو به ۱۲۰۰ برسونم
    |چنگال و سیخ رو تمرین کنم|کتاب شطرنج فصل ۳|بازی با مهره‌های سیاه|پازل روزانهٔ chess.com|بازی‌های کاسپاروف رو ببینم|تمرین محاسبهٔ حرکت‌ها|دفاع کاروکان|قلعه رفتن و پیاده‌ها|ثبت‌نام تورنمنت شطرنج|یه دست رپید بازی کنم
    |مربی شطرنج پیدا کنم|ساعت شطرنج بخرم|دفاع فرانسوی رو مرور کنم|حرکت‌های اشتباه بازی آخر|استاکفیش رو نصب کنم|بازی با دوستم توی لیچس|قربانی فیل و اسب|بازی کلاسیک ۳۰ دقیقه‌ای
    |مات با دو رخ|آچمز و چنگال رو تمرین کنم|قلعه رو زودتر برم که شاهم وسط نمونه|باخت‌هام رو با موتور بررسی کنم|حرکت مهره‌ها رو به بچه یاد بدم|یه دست با سفید، یه دست با سیاه|آخر بازی شاه و پیاده|گشایش لندن|دفاع هندی شاه|بازی‌های مگنوس کارلسن|تبدیل پیاده به وزیر|مات خفه با اسب|حرکت‌خوانی بدون صفحه|استراتژی وسط بازی|ریتینگ رپیدم افت کرده، بازی‌ها رو نگاه کنم|صفحه و مهره‌های چوبی بخرم|تاکتیک قربانی رخ|پات و تساوی|ده دقیقه پازل ریتینگی|بولت بازی نکنم، فقط بلیتز`,
  sport:`نیم ساعت بدوم|برم باشگاه پا بزنم|سه ست شنا سوئدی|ده هزار قدم راه برم|حرکات کششی صبح|دوچرخه‌سواری توی پارک|استخر با بچه‌ها|تمرین شکم|ثبت‌نام باشگاه|کفش دویدن بخرم|برنامهٔ تمرینی جدید از مربی بگیرم|گرم کردن قبل تمرین
    |روز سینه و پشت بازو|فوتبال جمعه|بیست دقیقه تردمیل|پلانک یک دقیقه‌ای|یوگا قبل خواب|کوه جمعه صبح|طناب زدن|وزنه‌ها رو بالا ببرم|ددلیفت و اسکوات|بارفیکس|نرمش گردن و کمر|رکاب زدن ۴۵ دقیقه|اسپینینگ|تمرین هوازی|hiit پانزده دقیقه|ست و تکرارهای امروز
    |بوکس|تنیس روی میز|والیبال با دوستا|رکورد دویدن ۵ کیلومتر|پیاده‌روی بعد شام|دمبل بزنم|روز استراحت عضله|پروتئین بعد تمرین|کش ورزشی|دراز نشست
    |تا ایستگاه دو کوه بریم|کالری بسوزونم|تست کوپر|سالن فوتسال رو رزرو کنم|سانس استخر|عضلهٔ پام گرفته، کشش برم|شکم و پهلو|هالتر و دستگاه|پا، سرشونه، بازو|قدم‌شمار رو روشن کنم|ضربان قلبم موقع دویدن|مسابقهٔ دو نیمه‌ماراتن|بدمینتون عصر|پیلاتس|دو دقیقه پلانک و سی تا کرانچ|گرم‌کن و شلوار ورزشی|شهریهٔ باشگاه|عضلات پشتم رو تقویت کنم|تاب آوردن روی رکاب نیم ساعت|زومبا|کراس‌فیت|اسکی یا کوه|دوچرخه ثابت|ست سوم رو سنگین‌تر بزنم|صبح زود بدو دور پارک`,
  talk:`جلسهٔ مشاوره ساعت ۵|تمرینی که مشاورم داده رو انجام بدم|برای روانشناسم بنویسم این هفته چطور گذشت|نوبت تراپی بگیرم|سوال‌هام رو برای مشاور آماده کنم|دفتر احساساتم رو پر کنم|گزارش هفته رو برای مشاور بفرستم|حرف‌های جلسهٔ قبل رو مرور کنم
    |به تراپیستم بگم جلسه جابه‌جا بشه|تکلیف جلسهٔ مشاوره|پیام مشاور رو بخونم و جواب بدم|هزینهٔ جلسهٔ روانشناس رو بدم|از مشاورم دربارهٔ اضطرابم بپرسم|فکرهای منفی امروز رو بنویسم|با مشاور دربارهٔ هدف‌هام حرف بزنم|پیشنهاد مشاور رو اجرا کنم
    |پرسش‌نامهٔ جلسه رو پر کنم|جلسهٔ آنلاین تراپی|نکته‌های جلسهٔ امروز رو یادداشت کنم|وقت مشاور رو عوض کنم|تمرین ذهن‌آگاهی که روانشناس گفت|حالم رو از یک تا ده بنویسم
    |تراپیستم گفته افکارم رو بنویسم|به روانکاوم بگم جلسه‌ها کمتر بشه|برگهٔ خطاهای شناختی|جدول روزانه‌ای که مشاور داد رو پر کنم|قبل از جلسه فکر کنم چی اذیتم کرده|به خانم دکتر روانشناس پیام بدم|تمرین نه گفتن که قرار گذاشتیم|نامه به خودم که توی جلسه گفت بنویسم|ترس‌هام رو فهرست کنم واسه جلسهٔ بعد|خشمم رو توی هفته ثبت کنم|قرار این هفته‌م با مشاور رو انجام بدم|تمرین تنفس وقت اضطراب|محرک‌های حال بدم رو بنویسم|سه چیز که بابتش شکرگزارم، برای جلسه|دربارهٔ رابطه‌م با تراپیست حرف بزنم|روان‌پزشک و مشاور رو با هم هماهنگ کنم|خلاصهٔ جلسه رو بنویسم که یادم نره|اتفاق‌هایی که ناراحتم کرد رو برای جلسه بنویسم|طرح‌واره‌هام رو بخونم|فرم پیش از جلسه`,
  none:`نون بگیرم|قبض برق رو بدم|به مامان زنگ بزنم|شیر آب آشپزخونه رو درست کنم|لباس‌ها رو بشورم|وقت دندون‌پزشکی بگیرم|ماشین رو ببرم کارواش|بیمهٔ ماشین رو تمدید کنم|اتاقم رو مرتب کنم|هدیهٔ تولد بخرم|ناخن‌هام رو بگیرم|برم آرایشگاه
    |جواب ایمیل رو بدم|گوشی رو بدم تعمیر|سیم‌کارت جدید بگیرم|رمز وای‌فای رو عوض کنم|عکس‌های گوشی رو مرتب کنم|پاسپورت رو تمدید کنم|کتابخونه رو مرتب کنم|سه فصل از رمان بخونم|گل‌ها رو آب بدم|داروهام رو بخورم|نسخه رو از داروخانه بگیرم
    |آزمایش خون ناشتا|به خواهرم پول بدم|فیلم آخر هفته رو انتخاب کنم|بلیت قطار بخرم|چمدون رو ببندم|ظرف‌ها رو بشورم|یخچال رو تمیز کنم|لامپ راهرو رو عوض کنم|فرش رو بدم قالی‌شویی|دوش بگیرم|زود بخوابم|ساعت رو کوک کنم|شام درست کنم
    |کولر رو سرویس کنم|مودم رو ری‌استارت کنم|ویندوز رو آپدیت کنم|آنتن تلویزیون|فایل‌ها رو بریزم روی هارد|اپ بانک رو نصب کنم|حسابم رو توی سایت ببندم|رسید رو بفرستم|کت رو از خشک‌شویی بگیرم|با دوستم برم کافه|عینکم رو عوض کنم|چک کردن فشار خون
    |به بابا بگم قفل در رو درست کنه|کلاس رانندگی|مدارک دانشگاه رو آماده کنم|فرم ثبت‌نام رو پر کنم|ایده‌هام رو یادداشت کنم|برنامهٔ هفته رو بنویسم|میز کارم رو تمیز کنم|شارژر بخرم|بستهٔ پستی رو تحویل بگیرم|گوشت و مرغ بخرم|سطل آشغال رو بذارم دم در
    |از همسایه نردبون بگیرم|پرده‌ها رو نصب کنم|میز تاشو بخرم|سایت مدرسه رو چک کنم|مهمونی جمعه رو هماهنگ کنم|باتری ریموت رو عوض کنم|چای با همسایه‌ها|تمرین گیتار|بازی کامپیوتری جدید رو نصب کنم|ویدیوی آموزش آشپزی ببینم|آموزش عکاسی با موبایل
    |کلاس خط|پازل هزار تکه رو تموم کنم|بررسی قیمت لپ‌تاپ|تحقیق دربارهٔ سفر شمال|با پسرخاله‌م دربارهٔ خونه حرف بزنم|دکتر چشم|ویتامین دی بخرم|دعوت‌نامه‌ها رو بفرستم|حساب‌کتاب ماه|قسط وام|برای مادربزرگ نوبت دکتر بگیرم|حافظهٔ گوشی رو خالی کنم|ماوس لپ‌تاپ رو عوض کنم
    |پیگیری سفارش|ضمانت‌نامهٔ تلویزیون رو پیدا کنم|پایهٔ صندلی رو چسب بزنم|مقالهٔ روزنامه رو بخونم|بازدید خونه ساعت ۶|تنظیم صندلی کارم|دستشویی رو بشورم|خط تلفن رو وصل کنم|بررسی حساب بانکی|کتاب رو پس بدم به دوستم|اسباب‌بازی بچه رو درست کنم
    |پارچهٔ انگلیسی برای پرده|گلدون رو جابه‌جا کنم|بلیت مسابقهٔ فوتبال رو برای بابا بخرم|شلوار رو بدم خیاط|مشاور املاک زنگ بزنه برای خونه|مشاور بیمه رو ببینم|فیلم شطرنج‌باز رو دانلود کنم|کیف پول رو پیدا کنم|کد پستی رو بپرسم|کد تخفیف رو استفاده کنم|کد ملی بچه رو بگیرم|زبان گوشی رو فارسی کنم|مدل مو رو انتخاب کنم|مدل ماشین رو بپرسم|اسب‌سواری بچه‌ها|رخت‌خواب‌ها رو جمع کنم|ست لیوان بخرم|جلسهٔ اولیا و مربیان|جلسهٔ ساختمون|جلسهٔ کاری دوشنبه|تمرین ریاضی بچه|باشگاه مشتریان فروشگاه|زنگ به پشتیبانی اینترنت|فلش رو فرمت کنم|گوگل مپ آدرس رو پیدا کنم|قفل گوشی|فصل جدید سریال|کلاس آشپزی|دکمهٔ پیراهن|حرف زدن با صاحب‌خونه|نامهٔ اداری رو ببرم|اسم‌نویسی مدرسه|شستن ماشین|موتور کولر|شاه‌توت بخرم|پیاده برم نونوایی|بازی با بچه‌ها|دستگاه قهوه رو تمیز کنم|سنگ پله رو درست کنم|دور ریختن داروهای تاریخ‌گذشته|عکس سه در چهار`,
};
const TAGGER_MADE_WEIGHT = 1; // the user's own tasks weigh 1.5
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
    if(w.length > 4 && !TAGGER_STOP.has(w)) out.add('~' + w.slice(0, 4)); // «مشاورم», «مشاوره» and «مشاور» share this one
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
  TAGGER_TOPICS.forEach(topic => { const ids = topicTags(topic); topic.words.split('|').forEach(w => add(w, ids, ids.length ? 1 : .5)); 
    if(topic.made) TAGGER_MADE_UP[topic.made].split('|').forEach(w => add(w, ids, TAGGER_MADE_WEIGHT)); });
  TAGGER_MADE_UP.none.split('|').forEach(w => add(w, [], TAGGER_MADE_WEIGHT));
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
