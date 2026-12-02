#!/usr/bin/env node
// توزيع الإذاعة: تحويل بيانات الإذاعة إلى صفحة بيانات وملف PDF لكل يوم (A4)
// الاستخدام: node build.js <config.json> <broadcast.json> <outDir>
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const [, , cfgPath, bcPath, outArg] = process.argv;
if (!cfgPath || !bcPath) {
  console.error('الاستخدام: node build.js <config.json> <broadcast.json> <outDir>');
  process.exit(1);
}
const C = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
const B = JSON.parse(fs.readFileSync(bcPath, 'utf8'));
const OUT = path.resolve(outArg || 'out');
fs.mkdirSync(OUT, { recursive: true });

const col = Object.assign({
  navy: '#1B4462', teal: '#1F8A84', gold: '#D9A441', mint: '#DCEFED',
  cream: '#FBF6EA', ink: '#1E2D3A', muted: '#667784', line: '#D8E1E4',
}, C.colors || {});

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const fileUrl = (p) => 'file://' + path.resolve(p);
const CLOSING = C.closing.replace('{advisor}', C.advisor);

// التحقق من البيانات قبل البناء، حتى لا تخرج ملفات ناقصة
const REQUIRED = ['school', 'city', 'principal', 'activityLeader', 'grade', 'advisor', 'font', 'closing'];
const missing = REQUIRED.filter((k) => !C[k]);
if (missing.length) {
  console.error('بيانات ناقصة في الإعدادات: ' + missing.join('، '));
  process.exit(1);
}
if (!Array.isArray(B.days) || B.days.length === 0) {
  console.error('ملف الإذاعة لا يحتوي على أيام.');
  process.exit(1);
}
B.days.forEach((d, i) => {
  if (!d.title || !Array.isArray(d.script) || d.script.length === 0) {
    console.error(`اليوم ${i + 1} بلا عنوان أو بلا نص.`);
    process.exit(1);
  }
});

// خط الجهاز: إن أُرفق ملف الخط يُضمَّن، وإلا يُستخدم الخط المثبت على الجهاز
const fontFace = C.fontFile
  ? `@font-face{font-family:"${C.font}";src:url("${fileUrl(C.fontFile)}")}`
  : '';
const fontStack = `"${C.font}", ${C.fallbackFont || 'Tahoma, Arial'}, sans-serif`;

const CSS = `
${fontFace}
@page{size:A4;margin:14mm 16mm 18mm 16mm}
*{box-sizing:border-box}
body{margin:0;font-family:${fontStack};color:${col.ink};direction:rtl;font-size:13.5pt;line-height:1.75}
.head{display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid ${col.gold};padding-bottom:6mm;margin-bottom:6mm}
.head .side{width:17mm;text-align:center}
.head img{height:17mm}
.head .mid{text-align:center;color:${col.navy};font-weight:700;font-size:12pt}
.hero{background:${col.navy};color:#fff;border-radius:6px;padding:9mm 9mm 8mm;margin-bottom:6mm}
.hero .day{color:${col.gold};font-weight:700;font-size:12pt}
.hero h1{font-size:24pt;font-weight:900;margin:2mm 0 0;line-height:1.3}
.sec-title{page-break-after:avoid;color:${col.navy};font-weight:700;font-size:14pt;border-right:4px solid ${col.gold};padding-right:3mm;margin:6mm 0 3mm}
table{width:100%;border-collapse:collapse;margin-bottom:4mm}
td{border:1px solid ${col.line};padding:2.5mm 4mm;vertical-align:top}
td.k{background:${col.mint};color:${col.navy};font-weight:700;width:32%}
.day-block{margin-bottom:5mm;page-break-inside:avoid}
.day-block h3{color:${col.teal};font-size:13pt;font-weight:700;margin:0 0 1.5mm}
.day-block ul{margin:0 0 1mm;padding-right:5mm}
.part{margin:0 0 5mm;page-break-inside:avoid}
.who{display:inline-block;background:${col.teal};color:#fff;font-weight:700;font-size:10.5pt;border-radius:12px;padding:0.6mm 4mm;margin-bottom:2mm}
.part p{margin:0 0 2.5mm;text-align:justify}
.quote{border-right:4px solid ${col.gold};background:${col.cream};padding:4mm 5mm;border-radius:4px;font-size:15pt;line-height:2}
.qv{color:${col.navy};font-weight:900;font-size:15.5pt}
.qh{color:${col.navy}}
.said{color:${col.teal};font-weight:700;font-size:12pt;margin-bottom:1.5mm}
.src{color:${col.muted};font-size:10pt;margin-top:1mm;padding-right:2mm}
.foot{position:fixed;bottom:2mm;left:0;right:0;text-align:center;color:${col.muted};font-size:9pt;border-top:1px solid ${col.line};padding-top:2mm}
`;

const logos = [C.moeLogo, C.schoolLogo].filter(Boolean);
const HEADER = `<div class="head">
  <div class="side">${C.schoolLogo ? `<img src="${fileUrl(C.schoolLogo)}" alt="">` : ''}</div>
  <div class="mid">${esc(B.headerTitle || 'الإذاعة الصباحية')}</div>
  <div class="side">${C.moeLogo ? `<img src="${fileUrl(C.moeLogo)}" alt="">` : ''}</div>
</div>`;
const FOOT = `<div class="foot">${esc(C.school)} · ${esc(C.city)}</div>`;

function page(bodyHtml, title) {
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${CSS}</style></head>
<body>${FOOT}${HEADER}${bodyHtml}</body></html>`;
}

function infoPage() {
  // بيانات ثابتة تُكتب مرة واحدة، وبيانات تتجدد مع كل ملف
  const row = (k, v) => `<tr><td class="k">${esc(k)}</td><td>${esc(v)}</td></tr>`;
  const info = B.info || {};
  const days = B.days.map((d) => `
    <div class="day-block">
      <h3>${esc(d.day)}: ${esc(d.title)}</h3>
      <table>
        <tr><td class="k">نواتج التعلم</td><td><ul>${d.outcomes.map((o) => `<li>${esc(o)}</li>`).join('')}</ul></td></tr>
        <tr><td class="k">القيم</td><td>${esc(d.values)}</td></tr>
      </table>
    </div>`).join('');
  return page(`
    <div class="hero"><div class="day">${esc(B.headerTitle || 'الإذاعة الصباحية')}</div><h1>بيانات الإذاعة</h1></div>
    <div class="sec-title">بيانات عامة</div>
    <table>
      ${row('الصف', `${C.grade} ${C.section ? 'شعبة ' + C.section : ''}`.trim())}
      ${row('رائد النشاط الطلابيّ', C.activityLeader)}
      ${row('مدير المدرسة', C.principal)}
      ${row('رائد الصف', C.advisor)}
      ${row('مدة التنفيذ', info.duration || '')}
      ${row('مكان التنفيذ', info.place || '')}
      ${row('أدوات التنفيذ', info.tools || '')}
      ${row('إجراءات التنفيذ', info.procedure || '')}
      ${row('ملحوظة', info.note || '')}
    </table>
    <div class="sec-title">نواتج التعلم والقيم لكل يوم</div>
    ${days}
  `, 'بيانات الإذاعة');
}

function dayPage(d) {
  const script = d.script.map((p) => ({ ...p }));
  const last = script[script.length - 1];
  last.paras = [...last.paras, CLOSING];
  const block = (part) => {
    const tag = `<span class="who">${esc(part.who)}</span>`;
    if (part.verse) return `<div class="part">${tag}<div class="quote qv">${esc(part.verse)}</div><div class="src">${esc(part.src)}</div></div>`;
    if (part.hadith) return `<div class="part">${tag}<div class="said">قال ﷺ :</div><div class="quote qh">${esc(part.hadith)}</div><div class="src">${esc(part.src)}</div></div>`;
    return `<div class="part">${tag}${part.paras.map((p) => `<p>${esc(p)}</p>`).join('')}</div>`;
  };
  return page(`
    <div class="hero"><div class="day">${esc(d.day)}</div><h1>${esc(d.title)}</h1></div>
    ${script.map(block).join('\n')}
  `, d.title);
}

const jobs = [{ name: '0-بيانات-الإذاعة', html: infoPage() }];
B.days.forEach((d, i) => jobs.push({ name: `${i + 1}-${d.file}`, html: dayPage(d) }));

for (const j of jobs) {
  const htmlPath = path.join(OUT, j.name + '.html');
  const pdfPath = path.join(OUT, j.name + '.pdf');
  fs.writeFileSync(htmlPath, j.html, 'utf8');
  execFileSync('google-chrome', ['--headless', '--no-sandbox', '--disable-gpu', '--no-pdf-header-footer', `--print-to-pdf=${pdfPath}`, `file://${htmlPath}`], { stdio: 'ignore', timeout: 120000 });
  console.log('✓', pdfPath);
}
