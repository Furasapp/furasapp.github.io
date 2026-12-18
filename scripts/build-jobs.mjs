import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const origin = 'https://furasapp.com';
const output = 'dist';
const project = 'https://zbzhilbhkaizrxtdxpue.supabase.co';
const publishableKey = process.env.FURAS_SUPABASE_ANON_KEY;
const reviewed = JSON.parse(await readFile('scripts/reviewed-jobs.json', 'utf8'));
const translations = JSON.parse(await readFile('scripts/job-translations.json', 'utf8'));
if (!publishableKey) throw new Error('FURAS_SUPABASE_ANON_KEY is required');
const sha256 = text => createHash('sha256').update(text).digest('hex');
const escape = text => String(text).replace(/[&<>"']/g, c =>
  ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[c]);
const languages = ['en', 'ar'];
const jobsPath = (lang, id) => (lang === 'ar' ? '/ar' : '') + '/jobs/' + (id ? id + '/' : '');

const params = new URLSearchParams({
  select: 'id,title,business_name,location,zip,description,pay,hours,created_at',
  id: 'in.(' + Object.keys(reviewed).join(',') + ')',
  order: 'created_at.desc,id.desc',
});
const response = await fetch(project + '/rest/v1/active_jobs?' + params, {
  headers: { apikey: publishableKey },
  signal: AbortSignal.timeout(15000),
});
if (!response.ok) throw new Error('Public job feed returned HTTP ' + response.status);
const rows = await response.json();

function prepare(row) {
  if (sha256(JSON.stringify([row.title,row.business_name,row.description])) !== reviewed[row.id]) return;
  const [, city] = row.location?.match(/^(.+),\s*(?:NY|New York)$/i) ?? [];
  const salary = Number(row.pay?.match(/^\$(\d+(?:\.\d{2})?)\/hr$/)?.[1]);
  const created = Date.parse(row.created_at);
  const expires = created + 45 * 86400000;
  if (!city || !Number.isFinite(salary) || salary < 17 || !row.hours || !row.description || !(expires > Date.now())) return;
  const containsContact = [row.title,row.business_name,row.description].some(text =>
    /[0-9٠-٩۰-۹][.()+\-\s0-9٠-٩۰-۹]{7,}|@|https?:\/\/|www\.|wa\.me/i.test(text));
  if (containsContact) return;
  if (!translations[row.id]?.en || !translations[row.id]?.ar) throw new Error('Missing reviewed translation for ' + row.id);
  return {...row, city, salary, expires: new Date(expires).toISOString()};
}

const labels = {
  en: { employer:'Employer', location:'Location', pay:'Pay', hours:'Schedule', details:'About the job',
    apply:'Apply in Furas', install:'Get the Furas app', all:'New York jobs', closing:'Posting expires',
    summary:'Browse active jobs in New York on Furas.', empty:'See current openings in the Furas app.' },
  ar: { employer:'صاحب العمل', location:'الموقع', pay:'الأجر', hours:'الدوام', details:'عن العمل',
    apply:'قدّم عبر فرص', install:'حمّل تطبيق فرص', all:'أعمال نيويورك', closing:'ينتهي الإعلان',
    summary:'شوف فرص العمل المتاحة في نيويورك على فرص.', empty:'شوف الأعمال المتاحة في تطبيق فرص.' },
};

const arabicCities = {Astoria:'أستوريا', Manhattan:'مانهاتن', Bronx:'برونكس', Brooklyn:'بروكلين', 'New York City':'مدينة نيويورك'};
const arabicDays = {Mon:'الاثنين', Tue:'الثلاثاء', Wed:'الأربعاء', Thu:'الخميس', Fri:'الجمعة', Sat:'السبت', Sun:'الأحد'};
const arabicTitles = new Map([['Deli Worker', 'عامل ديلي']]);

function localize(job, lang) {
  if (lang === 'en') return {...job, lang, description:translations[job.id].en,
    displayLocation:job.city + ', New York', displayPay:job.pay};
  const title = arabicTitles.get(job.title);
  if (!title) throw new Error('Missing Arabic job title for ' + job.id);
  const city = arabicCities[job.city];
  const [, days, hours] = job.hours.match(/^([A-Za-z, ]+) · (\d+(?:\.\d+)?) hours? a day$/) ?? [];
  const dayNames = days?.split(',').map(day => arabicDays[day.trim()]);
  const schedule = dayNames?.every(Boolean) ? dayNames.join('، ') + ' · ' + hours + ' ساعة في اليوم' : job.hours;
  return {...job, lang, title, description:translations[job.id].ar, hours:schedule,
    displayLocation: job.city === 'New York City' ? city : (city || job.city) + '، نيويورك',
    displayPay:job.salary.toFixed(2) + ' دولار في الساعة'};
}

function shell({title, id, lang, body, schema, summary}) {
  const path = jobsPath(lang, id);
  const alternateLang = lang === 'ar' ? 'en' : 'ar';
  const alternatePath = jobsPath(alternateLang, id);
  const alternates = languages.map(language => '<link rel="alternate" hreflang="' + language +
    '" href="' + origin + jobsPath(language,id) + '">').join('');
  const tag = schema ? '<script type="application/ld+json">' +
    JSON.stringify(schema).replace(/</g, '\\u003c') + '</script>' : '';
  return '<!doctype html><html lang="' + lang + '" dir="' + (lang === 'ar' ? 'rtl' : 'ltr') + '"><head>' +
    '<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>' + escape(title) + '</title><meta name="description" content="' + escape(summary) + '">' +
    '<link rel="canonical" href="' + origin + path + '">' + alternates + '<link rel="stylesheet" href="/jobs.css">' + tag +
    '</head><body><header><a href="' + (lang === 'ar' ? '/index-ar.html' : '/') + '">' + (lang === 'ar' ? 'فرص' : 'Furas') + '</a>' +
    '<nav><a href="' + jobsPath(lang) + '">' + labels[lang].all + '</a>' +
    '<a href="' + alternatePath + '" lang="' + alternateLang + '" hreflang="' + alternateLang + '">' +
    (lang === 'ar' ? 'English' : 'العربية') + '</a></nav></header><main>' + body + '</main></body></html>';
}

function renderJob(job) {
  const l = labels[job.lang];
  const description = '<p dir="auto">' + escape(job.description.trim()).replace(/\r?\n/g,'<br>') + '</p>' +
    '<p>' + l.hours + ' <bdi>' + escape(job.hours) + '</bdi></p>';
  const location = job.displayLocation;
  const schema = {
    '@context':'https://schema.org', '@type':'JobPosting', title:job.title,
    description, datePosted:job.created_at, validThrough:job.expires, url:origin + jobsPath(job.lang,job.id),
    identifier:{'@type':'PropertyValue',name:'Furas',value:job.id},
    hiringOrganization:{'@type':'Organization',name:job.business_name},
    jobLocation:{'@type':'Place',address:{'@type':'PostalAddress',addressLocality:job.city,addressRegion:'NY',
      ...(/^\d{5}$/.test(job.zip) ? {postalCode:job.zip} : {}),addressCountry:'US'}},
    baseSalary:{'@type':'MonetaryAmount',currency:'USD',value:{'@type':'QuantitativeValue',value:job.salary,unitText:'HOUR'}},
  };
  const field = (name, value) => '<div><dt>' + name + '</dt><dd><bdi>' + escape(value) + '</bdi></dd></div>';
  const body = '<article><h1 dir="auto">' + escape(job.title) + '</h1><dl>' +
    field(l.employer,job.business_name) + field(l.location,location) + field(l.pay,job.displayPay) +
    '</dl><h2>' + l.details + '</h2>' + description +
    '<p class="posted">' + l.closing + ' <time datetime="' + job.expires + '">' +
    new Intl.DateTimeFormat(job.lang === 'ar' ? 'ar-US-u-nu-latn' : 'en-US',{dateStyle:'medium',timeZone:'America/New_York'}).format(new Date(job.expires)) +
    '</time></p><div class="actions"><a class="primary" id="apply" href="furas://jobs/' + job.id + '?job_source=job_web">' + l.apply +
    '</a><a href="/download/">' + l.install + '</a></div></article><script src="/job-apply.js" defer></script>';
  const title = job.lang === 'ar' ? job.title + ' في ' + location + ' | فرص' : job.title + ' in ' + location + ' | Furas';
  return shell({title,id:job.id,lang:job.lang,
    summary:job.description.trim().slice(0,160),body,schema});
}

await rm(output, {recursive:true, force:true});
await mkdir(output, {recursive:true});
const tools = new Set(['dist','scripts','tests']);
for (const entry of await readdir('.', {withFileTypes:true})) {
  if (tools.has(entry.name) || (entry.name.startsWith('.') && entry.name !== '.well-known')) continue;
  await cp(entry.name, join(output, entry.name), {recursive:true});
}
const jobs = rows.map(prepare).filter(Boolean);
const state = {};
for (const lang of languages) {
  const l = labels[lang];
  const localized = jobs.map(job => localize(job, lang));
  const jobsDir = join(output,jobsPath(lang));
  await mkdir(jobsDir,{recursive:true});
  for (const job of localized) {
    const html = renderJob(job);
    const dir = join(jobsDir,job.id);
    await mkdir(dir,{recursive:true});
    await writeFile(join(dir,'index.html'),html);
    state[origin + jobsPath(lang,job.id)] = sha256(html);
  }
  const cards = localized.map(job => '<li><a href="' + jobsPath(lang,job.id) + '"><strong dir="auto">' + escape(job.title) +
    '</strong><span><bdi>' + escape(job.business_name) + '</bdi> · ' + escape(job.displayLocation) + ' · ' +
    escape(job.displayPay) + '</span></a></li>').join('');
  await writeFile(join(jobsDir,'index.html'), shell({title:l.all + (lang === 'ar' ? ' | فرص' : ' | Furas'),lang,summary:l.summary,
    body:'<h1>' + l.all + '</h1>' + (cards ? '<ul class="listings">' + cards + '</ul>' : '<p>' + l.empty +
      ' <a href="/download/">' + l.install + '</a></p>')}));
}
await writeFile(join(output,'job-index-state.json'),JSON.stringify(state));
const sitemap = await readFile('sitemap.xml','utf8');
const urls = [...languages.map(lang => origin + jobsPath(lang)), ...Object.keys(state)];
await writeFile(join(output,'sitemap.xml'), sitemap.replace('</urlset>', urls.map(url=>'  <url><loc>'+escape(url)+'</loc></url>\n').join('') + '</urlset>'));
console.log('Generated ' + Object.keys(state).length + ' pages for ' + jobs.length + ' reviewed jobs');
