// news.json から Instagram ストーリーズ用の画像を書き出す。
// 使い方: node tools/stories/make.js [news.json] [出力フォルダ]
// 出力: 1.png（今週の問い） / 2.png（今号の件数） / 3.png（Libraryの更新。前号から増えたページがある週だけ） / highlight.png（ハイライト表紙）
// 3.png の比較元は stories/library-state.json に記録する（号が変わったときに、前号の最終状態を比較元にする）
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..', '..');
const newsPath = process.argv[2] || path.join(root, 'news.json');
const outDir = process.argv[3] || path.join(root, 'stories');
const d = JSON.parse(fs.readFileSync(newsPath, 'utf8'));
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const cnt = c => d.items.filter(i => i.cat === c).length;

// --- Library の更新（前号から増えたページ）を調べる ---
const libPath = path.join(root, 'library.json');
const statePath = path.join(outDir, 'library-state.json');
const lib = JSON.parse(fs.readFileSync(libPath, 'utf8'));
const titlesNow = Object.fromEntries(lib.sections.map(s => [s.id, s.entries.map(e => e.title)]));
let state = fs.existsSync(statePath) ? JSON.parse(fs.readFileSync(statePath, 'utf8')) : null;
if (!state) state = { issue: d.issue, base: titlesNow, latest: titlesNow };
if (state.issue !== d.issue) state = { issue: d.issue, base: state.latest, latest: titlesNow };
state.latest = titlesNow;
const libAdds = lib.sections.map(s => {
  const before = state.base[s.id] || [];
  return { id: s.id, ja: s.ja, titles: s.entries.map(e => e.title).filter(t => !before.includes(t)) };
}).filter(x => x.titles.length).sort((a, b) => b.titles.length - a.titles.length);
const MATERIAL = ['material', 'mockup', 'process', 'craft'];
const short = t => { const m = t.match(/（([^）]+)）/); return m ? m[1] : t; };
let libRows = libAdds.slice(0, 4);
if (libAdds.length > 4) {
  const rest = libAdds.slice(3);
  libRows = libAdds.slice(0, 3).concat([{ ja: 'そのほか', titles: rest.flatMap(x => x.titles), note: rest.map(x => x.ja).join('・') }]);
}
const libHead = libAdds.every(x => MATERIAL.includes(x.id)) ? '素材の図鑑が、<br>充実しました。' : 'Libraryが、<br>充実しました。';

const css = `<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@600;700&family=Noto+Sans+JP:wght@500;700;900&display=swap" rel="stylesheet"><style>
*{box-sizing:border-box}body{margin:0}
.s{width:1080px;height:1920px;background:#FF5A1F;color:#000;font-family:"Noto Sans JP",sans-serif;font-weight:500;letter-spacing:.04em;position:relative;padding:230px 84px 0;overflow:hidden}
.logo{font-family:"IBM Plex Sans",sans-serif;font-weight:700;letter-spacing:-.03em;line-height:1}.logo .dt{color:#fff}
.top{display:flex;justify-content:space-between;align-items:center}.top .logo{font-size:64px}
.pill{font-family:"IBM Plex Sans","Noto Sans JP",sans-serif;font-weight:700;font-size:28px;border:3px solid #000;border-radius:999px;padding:8px 20px;letter-spacing:0}
.jp{word-break:auto-phrase;text-wrap:pretty}
.lab{font-size:32px;font-weight:900;color:#fff;margin:0 0 30px}
.q{font-size:128px;font-weight:900;line-height:1.22;letter-spacing:0;margin:0}
.lead{font-size:34px;line-height:1.75;margin:56px 0 0}
.list{list-style:none;padding:0;margin:70px 0 0;font-size:44px;font-weight:900;line-height:1.9}
.list li{border-top:3px solid #000;padding:18px 0 10px;display:flex;justify-content:space-between}
.list li:last-child{border-bottom:3px solid #000}
.list span{font-family:"IBM Plex Sans",sans-serif;font-weight:700}
.lib li{padding:18px 0 14px;line-height:1.5;align-items:baseline;gap:24px}
.lib li>div{min-width:0}
.lib small{display:block;font-size:28px;font-weight:500;margin-top:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
</style>`;

const head = `<div class="top"><span class="logo">PRODD<span class="dt">.</span></span><span class="pill">${esc(d.issueLabel)}</span></div>`;

const slides = {
  '1.png': `<div class="s">${head}
<div style="margin-top:250px"><p class="lab">今週の問い</p><h1 class="q jp">${esc(d.question.title)}</h1><p class="lead jp">${esc(d.question.lead)}</p></div></div>`,
  '2.png': `<div class="s">${head}
<div style="margin-top:200px"><p class="lab">今週のPRODD.</p><h1 class="q" style="font-size:80px;line-height:1.35">デザインを学ぶ人の、<br>今週のネタ。</h1>
<ul class="list"><li>ニュース<span>${cnt('news')}</span></li><li>コンペ<span>${cnt('compe')}</span></li><li>展示・イベント<span>${cnt('event')}</span></li><li>インターン・就活<span>${cnt('job')}</span></li></ul>
</div></div>`, // 一覧の下の余白に、アプリで prodd.jp のリンクスタンプを貼る
  ...(libAdds.length ? { '3.png': `<div class="s">${head}
<div style="margin-top:110px"><p class="lab">Library アップデート</p><h1 class="q" style="font-size:96px;line-height:1.3">${libHead}</h1>
<p class="lead jp" style="font-size:36px;margin-top:36px">${esc(libAdds.map(x => x.ja).join('・'))}に、新しいページを追加しました。</p>
<ul class="list lib" style="margin-top:52px;font-size:42px">${libRows.map(r => `<li><div>${esc(r.ja)}<small>${esc(r.note || r.titles.map(short).join('・'))}</small></div><span>+${r.titles.length}</span></li>`).join('')}</ul>
</div></div>` } : {}), // 一覧の下の余白に、アプリで prodd.jp のリンクスタンプを貼る
  'highlight.png': `<div class="s" style="width:600px;height:600px;padding:0;border-radius:50%;display:flex;align-items:center;justify-content:center"><span class="logo" style="font-size:150px">PRODD<span class="dt">.</span></span></div>`,
};

// 行末に1〜2文字だけ落ちる改行（「の、」「い。」など）を見つけたら、文字を少しずつ小さくして直す
async function fixOrphans(page) {
  return page.evaluate(() => {
    const lastLineLen = el => {
      const tops = [];
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      const r = document.createRange();
      while (walker.nextNode()) {
        const t = walker.currentNode;
        for (let i = 0; i < t.length; i++) {
          r.setStart(t, i); r.setEnd(t, i + 1);
          const rect = r.getClientRects()[0];
          if (rect && rect.width > 0) tops.push(Math.round(rect.top));
        }
      }
      if (!tops.length) return 99;
      const last = Math.max(...tops);
      if (tops.every(t => Math.abs(t - last) < 4)) return 99; // 1行だけなら問題なし
      return tops.filter(t => Math.abs(t - last) < 4).length;
    };
    const warn = [];
    document.querySelectorAll('.jp').forEach(el => {
      let size = parseFloat(getComputedStyle(el).fontSize);
      for (let k = 0; k < 12 && lastLineLen(el) <= 2; k++) {
        size *= 0.96;
        el.style.fontSize = size + 'px';
      }
      if (lastLineLen(el) <= 2) warn.push(el.textContent.slice(0, 20));
    });
    return warn;
  });
}

(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
  let problems = [];
  for (const [name, html] of Object.entries(slides)) {
    await page.setContent(`<!doctype html><html lang="ja"><head><meta charset="utf-8">${css}</head><body>${html}</body></html>`, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    if (name !== 'highlight.png') {
      const ok = await page.evaluate(() => document.fonts.check('900 40px "Noto Sans JP"', 'デザイン'));
      if (!ok) throw new Error('Noto Sans JP が読み込めませんでした');
    }
    problems = problems.concat(await fixOrphans(page));
    await (await page.$('.s')).screenshot({ path: path.join(outDir, name), omitBackground: true });
    console.log('wrote', path.join(outDir, name));
  }
  await browser.close();
  // 増えたページがない週は、前の週の 3.png を残さない
  if (!libAdds.length && fs.existsSync(path.join(outDir, '3.png'))) { fs.unlinkSync(path.join(outDir, '3.png')); console.log('removed 3.png（Libraryの更新なし）'); }
  fs.writeFileSync(statePath, JSON.stringify(state, null, 1) + '\n');
  if (problems.length) console.warn('改行を直しきれなかった文:', problems);
})().catch(e => { console.error(e); process.exit(1); });
