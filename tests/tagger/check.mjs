// «تگ خودکار» (ui-tagger.js) بدون مرورگر: node tests/tagger/check.mjs
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
vm.runInThisContext(readFileSync(new URL('../../ui-tagger.js', import.meta.url), 'utf8') + ';Object.assign(globalThis, { taggerTrain, taggerGuess });');
const tag = name => ({ id:name, name });
const all = ['پایتون', 'انگلیسی', 'شطرنج', 'متفرقه', 'AI', 'ورزش'].map(tag);
let bad = 0;
const is = (name, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if(!ok) bad++; console.log(ok ? 'ok   ' : 'BAD  ', name, ok ? '' : `got ${JSON.stringify(got)} want ${JSON.stringify(want)}`); };

const fresh = taggerTrain(all, []);
for(const [title, want] of [['پرسیدن از هوش‌مصنوعی دربارهٔ سفر', 'AI'], ['حل دو تا سوال لیتکد', 'پایتون'], ['نیم ساعت پیاده‌روی', 'ورزش'], ['لغت‌های درس ۵ رو مرور کنم', 'انگلیسی'],
  ['یه دست شطرنج', 'شطرنج'], ['نصب دستگیرهٔ در', 'متفرقه'], ['زنگ به بانک', 'متفرقه'], ['ققنوس', 'متفرقه']]) is(title, fresh(title), [want]);
is('بدون تگ «متفرقه»، نامعلوم بی‌تگ می‌مونه', taggerTrain(all.filter(t => t.id !== 'متفرقه'), [])('نصب دستگیرهٔ در'), []);
is('عنوان خالی', fresh('  '), []);
const taught = taggerTrain(all, [{ title:'تمرین با کتل‌بل', tagIds:['ورزش'] }, { title:'دیدن ویدیوی کلاد', tagIds:[] }]);
is('از کاربر یاد می‌گیره', taught('خرید کتل‌بل تازه'), ['ورزش']);
is('همون عنوان، همون تصمیم کاربر', taught('دیدن ویدیوی کلاد'), []);

// چی درس حساب می‌شه
globalThis.tasksLocked = () => false;
const task = (title, tagIds, tagsAuto, recurringTemplateId = null) => ({ title, tagIds, tagsAuto, recurringTemplateId });
globalThis.state = { tags:all, shelvedTasks:[], recurringTemplates:[], tasks:[task('فلوبر', ['ورزش'], true)] };
is('از تگ خودش یاد نمی‌گیره', taggerGuess('فلوبر'), ['متفرقه']);
state.tasks = [task('فلوبر', ['ورزش'], false), task('فلوبر', ['AI'], null)];
is('حرف صریح کاربر از تگ قدیمی مهم‌تره', taggerGuess('فلوبر'), ['ورزش']);
state.tasks = [task('فلوبر', [], null)];
is('کار قدیمی بی‌تگ، درس نیست', taggerGuess('فلوبر'), ['متفرقه']);
globalThis.tasksLocked = () => true;
is('صندوق بسته: هیچی', taggerGuess('یه دست شطرنج'), []);
console.log(bad ? `${bad} bad` : 'all good'); process.exit(bad ? 1 : 0);
