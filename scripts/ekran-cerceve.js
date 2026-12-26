// Ham ekran görüntülerini mağaza görseline çevirir: üstte başlık, altta yuvarlak köşeli ekran.
// iOS 1320x2868 (VH=956), Play 1320x2640 (VH=880). "0-kapak" reklamsız kapak, "0-kilit" kilit ekranı canlandırması.
// Play öne çıkan görseli (1024x500 JPEG) için: OZEL=feature node scripts/ekran-cerceve.js
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const Y = require('../store/ekran-yazi.json');
const LOCALE = { tr: 'tr', en: 'en-US', de: 'de-DE', ar: 'ar-SA', fr: 'fr-FR', ru: 'ru' };
const PLAY = { tr: 'tr-TR', en: 'en-US', de: 'de-DE', ar: 'ar', fr: 'fr-FR', ru: 'ru-RU', az: 'az-AZ', kk: 'kk', ky: 'ky-KG', uz: 'uz' };
// Uygulama arayüzü bu dillerde yok: görsel başlıkları kendi dilinde, ekranın içi en yakın dilde
const HAM = { az: 'tr', kk: 'ru', ky: 'ru', uz: 'ru' };
const EK = ['az', 'kk', 'ky', 'uz'];
function bul(kok, ad) {
  for (const f of fs.readdirSync(kok, { withFileTypes: true })) {
    const y = path.join(kok, f.name);
    if (f.isDirectory()) { const r = bul(y, ad); if (r) return r; } else if (f.name === ad) return y;
  }
  return null;
}
const font = (paket, ad) => 'data:font/ttf;base64,' + fs.readFileSync(bul(path.join('node_modules', paket), ad)).toString('base64');
const LORA = font('@expo-google-fonts/lora', 'Lora_700Bold.ttf');
const JAK = font('@expo-google-fonts/plus-jakarta-sans', 'PlusJakartaSans_500Medium.ttf');
const JAKB = font('@expo-google-fonts/plus-jakarta-sans', 'PlusJakartaSans_700Bold.ttf');
const IKON = 'data:image/png;base64,' + fs.readFileSync('assets/icon.png').toString('base64');
const resim = (dil, ad) => 'data:image/png;base64,' + fs.readFileSync(`ekran/${HAM[dil] || dil}/${ad}.png`).toString('base64');

// Logodaki sekiz köşeli yıldızdan soluk desen
const YILDIZ = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><g fill="none" stroke="#E2C27A" stroke-opacity=".09" stroke-width="1.2"><rect x="22" y="22" width="20" height="20"/><rect x="22" y="22" width="20" height="20" transform="rotate(45 32 32)"/></g></svg>')}")`;
const ARKA = `background:${YILDIZ},radial-gradient(120% 70% at 50% 0%,#22704C 0%,#18583C 45%,#0F3D29 100%);background-size:64px 64px,auto`;
const CSS = `@font-face{font-family:L;src:url(${LORA})} @font-face{font-family:J;src:url(${JAK})} @font-face{font-family:JB;src:url(${JAKB})}
  .ar{font-family:'Noto Naskh Arabic','Noto Sans Arabic',serif}`;
const ROZET_IKON = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#0F3D29" stroke-width="2.4" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/></svg>`;

function telefon(icerik, TW) {
  return `<div class="t" style="width:${TW}px;height:${Math.round(TW * 2532 / 1170)}px">${icerik}</div>`;
}

function kilitEkrani(dil, android) {
  const k = Y.kilit[dil];
  const ilerleme = 0.72;
  // Saat, vakitten 23 dk 41 sn önce: geri sayımla tutarlı olsun
  const [hh, mm] = k.saat.split(':').map(Number);
  const dk = hh * 60 + mm - 24;
  const simdi = `${String(Math.floor(dk / 60)).padStart(2, '0')}:${String(dk % 60).padStart(2, '0')}`;
  return `<div class="kilit">
    ${android ? '<div style="height:44px"></div>' : `<div class="ada"><span class="nokta"></span><b>${k.vakit}</b><span class="sayac">23:41</span></div>`}
    <div class="gun">${k.gun}</div>
    <div class="saat" dir="ltr">${simdi}</div>
    <div class="wrow">
      <div class="w"><svg viewBox="0 0 36 36" width="46" height="46"><circle cx="18" cy="18" r="15" fill="none" stroke="rgba(255,255,255,.25)" stroke-width="3"/><circle cx="18" cy="18" r="15" fill="none" stroke="#fff" stroke-width="3" stroke-dasharray="${(ilerleme * 94.2).toFixed(1)} 94.2" transform="rotate(-90 18 18)" stroke-linecap="round"/></svg><span>${k.saat}</span></div>
      <div class="w2"><small>${k.sehir}</small><b>${k.vakit} ${k.saat}</b><em dir="ltr">−0:23</em></div>
    </div>
    <div class="la">
      <div class="la-ust"><img src="${IKON}"><div><small>${k.sehir}</small><b>${k.vakit} ${k.saat}</b></div><span class="la-say" dir="ltr">0:23:41</span></div>
      <div class="bar"><i style="width:${ilerleme * 100}%"></i></div>
    </div>
  </div>`;
}

(async () => {
  const b = await chromium.launch();
  if (process.env.OZEL === 'feature') {
    const p = await b.newPage({ viewport: { width: 1024, height: 500 }, deviceScaleFactor: 1 });
    fs.mkdirSync('magaza-play/feature', { recursive: true });
    for (const dil of Object.keys(PLAY)) {
      const rtl = dil === 'ar';
      const [bas, alt] = Y.yazi['0-kapak'][dil];
      await p.setContent(`<!doctype html><html dir="${rtl ? 'rtl' : 'ltr'}"><head><style>${CSS}
        html,body{margin:0;width:1024px;height:500px;overflow:hidden}
        body{${ARKA};display:flex;align-items:center;gap:40px;padding:0 64px;box-sizing:border-box;position:relative}
        .sol{flex:1;min-width:0}
        .marka{display:flex;align-items:center;gap:14px;font:700 26px J,sans-serif;color:#FBF7EE}
        .marka img{width:58px;height:58px;border-radius:14px;box-shadow:0 6px 18px rgba(0,0,0,.3)}
        .rozet{display:inline-flex;align-items:center;gap:8px;margin-top:26px;padding:7px 16px 7px 12px;border-radius:99px;background:#E2C27A;color:#0F3D29;font:700 19px JB,'Noto Sans Arabic',sans-serif;letter-spacing:.04em;text-transform:uppercase}
        h1{margin:16px 0 0;font:700 60px/1.05 L,'Noto Naskh Arabic',serif;color:#FBF7EE;text-wrap:balance}
        p{margin:16px 0 0;font:500 23px/1.35 J,'Noto Sans Arabic',sans-serif;color:#E2C27A;text-wrap:balance;max-width:520px}
        .t{flex:none;width:250px;height:541px;margin-top:150px;border-radius:34px;overflow:hidden;border:3px solid #E2C27A;box-shadow:0 24px 60px rgba(0,0,0,.4);background:#F3ECDC}
        .t img{width:100%;display:block}
      </style></head><body><div class="sol"><div class="marka"><img src="${IKON}">Kurandan.ai</div>
        <div class="rozet">${ROZET_IKON}${Y.rozet[dil]}</div><h1 class="${rtl ? 'ar' : ''}">${bas}</h1><p>${alt}</p></div>
        <div class="t"><img src="${resim(dil, '1-vakitler')}"></div></body></html>`);
      await p.waitForTimeout(300);
      await p.screenshot({ path: `magaza-play/feature/${PLAY[dil]}.jpg`, type: 'jpeg', quality: 92 });
      console.log('FEATURE', dil);
    }
    await b.close();
    return;
  }
  const VH = Number(process.env.VH || 956);
  const OUTDIR = process.env.OUTDIR || 'magaza';
  const TW = VH >= 956 ? 340 : 304;
  const p = await b.newPage({ viewport: { width: 440, height: VH }, deviceScaleFactor: 3 });
  const DILLER = OUTDIR.includes('play') ? [...Object.keys(LOCALE), ...EK] : Object.keys(LOCALE);
  for (const dil of DILLER) {
    const out = `${OUTDIR}/${LOCALE[dil] || PLAY[dil]}`;
    fs.mkdirSync(out, { recursive: true });
    for (let i = 0; i < Y.sira.length; i++) {
      const ad = Y.sira[i];
      const [bas, alt] = Y.yazi[ad][dil];
      const rtl = dil === 'ar';
      const kapak = ad === '0-kapak';
      let ekran;
      if (ad === '0-kilit') ekran = telefon(kilitEkrani(dil, OUTDIR.includes('play')), TW);
      else ekran = telefon(`<img src="${resim(dil, kapak ? '1-vakitler' : ad)}">`, kapak ? TW - 24 : TW);
      await p.setContent(`<!doctype html><html dir="${rtl ? 'rtl' : 'ltr'}"><head><style>${CSS}
        html,body{margin:0;width:440px;height:${VH}px;overflow:hidden}
        body{${ARKA};display:flex;flex-direction:column;align-items:center}
        .y{padding:${kapak ? 44 : 58}px 28px 0;text-align:center;display:flex;flex-direction:column;align-items:center}
        .rozet{display:inline-flex;align-items:center;gap:7px;margin-bottom:16px;padding:6px 15px 6px 11px;border-radius:99px;background:#E2C27A;color:#0F3D29;font:700 15px JB,'Noto Sans Arabic',sans-serif;letter-spacing:.05em;text-transform:uppercase}
        h1{margin:0;font:700 ${kapak ? 42 : 34}px/1.12 L,'Noto Naskh Arabic','Noto Sans Arabic',serif;color:#FBF7EE;text-wrap:balance}
        p{margin:12px 0 0;font:500 17px/1.35 J,'Noto Sans Arabic','Noto Sans',sans-serif;color:#E2C27A;text-wrap:balance}
        .t{margin-top:${VH >= 956 ? (kapak ? 28 : 34) : 24}px;border-radius:38px;overflow:hidden;border:3px solid #E2C27A;box-shadow:0 24px 60px rgba(0,0,0,.35);background:#F3ECDC;flex:none}
        .t img{width:100%;display:block}
        .kilit{position:relative;height:100%;background:radial-gradient(90% 60% at 30% 10%,#3A6B8F 0%,#1D3550 45%,#0D1826 100%);color:#fff;font-family:J,'Noto Sans Arabic',sans-serif;display:flex;flex-direction:column;align-items:center}
        .ada{margin-top:12px;display:flex;align-items:center;gap:8px;background:#000;border-radius:99px;padding:7px 14px;font-size:12px}
        .ada .nokta{width:8px;height:8px;border-radius:50%;background:#3DBA7E}
        .ada .sayac{color:#3DBA7E;font-variant-numeric:tabular-nums}
        .gun{margin-top:22px;font-size:15px;opacity:.85}
        .saat{font:700 80px/1 JB,sans-serif;letter-spacing:-.02em;margin-top:2px}
        .wrow{display:flex;gap:10px;margin-top:14px;align-items:center}
        .w{position:relative;width:56px;height:56px;border-radius:50%;background:rgba(255,255,255,.14);display:grid;place-items:center}
        .w span{position:absolute;font-size:11px;font-weight:700}
        .w2{background:rgba(255,255,255,.14);border-radius:16px;padding:7px 12px;display:flex;flex-direction:column;font-size:12px;min-width:120px}
        .w2 small{opacity:.75;font-size:10px}.w2 em{font-style:normal;opacity:.8}
        .la{position:absolute;left:12px;right:12px;bottom:70px;background:rgba(245,245,247,.92);color:#111;border-radius:22px;padding:14px 14px 16px}
        .la-ust{display:flex;align-items:center;gap:10px}
        .la-ust img{width:34px;height:34px;border-radius:8px}
        .la-ust div{display:flex;flex-direction:column;flex:1;min-width:0}
        .la-ust small{font-size:11px;color:#666}.la-ust b{font-size:16px}
        .la-say{font:700 26px JB,sans-serif;color:#18804F;font-variant-numeric:tabular-nums}
        .bar{margin-top:12px;height:6px;border-radius:3px;background:#D9DDD9;overflow:hidden}
        .bar i{display:block;height:100%;background:#18804F;border-radius:3px}
      </style></head><body><div class="y">${kapak ? `<div class="rozet">${ROZET_IKON}${Y.rozet[dil]}</div>` : ''}<h1>${bas}</h1><p>${alt}</p></div>${ekran}</body></html>`);
      await p.waitForTimeout(300);
      await p.screenshot({ path: path.join(out, `${i + 1}.png`) });
      console.log('CERCEVE', dil, ad);
    }
  }
  await b.close();
})();
