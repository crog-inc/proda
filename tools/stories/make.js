// news.json から Instagram ストーリーズ用の画像を書き出す。
// 使い方: node tools/stories/make.js [news.json] [出力フォルダ]
// 出力: 1.png（今週の問い） / 2.png（今号の件数とリンク位置） / highlight.png（ハイライト表紙）
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..', '..');
const newsPath = process.argv[2] || path.join(root, 'news.json');
const outDir = process.argv[3] || path.join(root, 'stories');
const d = JSON.parse(fs.readFileSync(newsPath, 'utf8'));
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const cnt = c => d.items.filter(i => i.cat === c).length;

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
</style>`;

const head = `<div class="top"><span class="logo">PRODD<span class="dt">.</span></span><span class="pill">${esc(d.issueLabel)}</span></div>`;

const slides = {
  '1.png': `<div class="s">${head}
<div style="margin-top:250px"><p class="lab">今週の問い</p><h1 class="q jp">${esc(d.question.title)}</h1><p class="lead jp">${esc(d.question.lead)}</p></div></div>`,
  '2.png': `<div class="s">${head}
<div style="margin-top:200px"><p class="lab">今週のPRODD.</p><h1 class="q" style="font-size:80px;line-height:1.35">デザインを学ぶ人の、<br>今週のネタ。</h1>
<ul class="list"><li>ニュース<span>${cnt('news')}</span></li><li>コンペ<span>${cnt('compe')}</span></li><li>展示・イベント<span>${cnt('event')}</span></li><li>インターン・就活<span>${cnt('job')}</span></li></ul>
</div></div>`, // 一覧の下の余白に、アプリで prodd.jp のリンクスタンプを貼る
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
  if (problems.length) console.warn('改行を直しきれなかった文:', problems);
})().catch(e => { console.error(e); process.exit(1); });
