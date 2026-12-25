// Web derlemesinden mağaza ekran görüntüleri: her dil için birkaç ekran, 440x956 @3x = 1320x2868.
const { chromium } = require('playwright');
const fs = require('fs');
const DILLER = ['tr', 'en', 'de', 'ar', 'fr', 'ru'];
const EKRANLAR = [
  ['1-vakitler', '/'],
  ['2-kuran', '/kuran'],
  ['3-kible', '/kible'],
  ['4-zikir', '/zikir'],
  ['5-imsakiye', '/imsakiye'],
  ['6-namaz-takip', '/namaz-takip'],
  ['7-dini-gunler', '/dini-gunler'],
  ['8-hatim', '/hatim'],
  ['9-hadis', '/hadis'],
  ['10-kart', '/kart?id=s%3Ainsirah6'],
  ['11-camiler', '/camiler'],
  ['12-reels', '/reels'],
];
(async () => {
  const b = await chromium.launch();
  for (const dil of DILLER) {
    fs.mkdirSync(`ekran/${dil}`, { recursive: true });
    const ctx = await b.newContext({ viewport: { width: 440, height: 956 }, deviceScaleFactor: 3, locale: dil, timezoneId: 'Europe/Istanbul', geolocation: { latitude: 41.0086, longitude: 28.9802 }, permissions: ['geolocation'] });
    await ctx.addInitScript((d) => {
      localStorage.setItem('kurandan.prefs.v1', JSON.stringify({ largeText: false, permissionIntroShown: true, mushafSize: 1, onboarding: 'done', mushafTap: 'line', mushafMeal: true, lang: d, tema: 'light' }));
    }, dil);
    const p = await ctx.newPage();
    p.on('pageerror', (e) => console.log('SAYFA HATASI', dil, String(e).slice(0, 200)));
    for (const [ad, yol] of EKRANLAR) {
      try {
        await p.goto('http://localhost:8081' + yol, { waitUntil: 'networkidle', timeout: 45000 });
      } catch (e) {
        console.log('YAVAS', dil, ad);
      }
      await p.waitForTimeout(ad === '11-camiler' || ad === '12-reels' ? 9000 : 3500);
      if (ad === '3-kible') {
        // Web'e özel "pusula yalnızca telefonda çalışır" notu mağaza görselinde görünmesin
        const anahtar = 'Pusula yalnızca telefonda çalışır. Ok, kuzeye göre Kâbe yönünü gösterir.';
        const not = dil === 'tr' ? anahtar : require(`../src/i18n/${dil}.json`)[anahtar] || anahtar;
        await p.evaluate((n) => {
          for (const el of document.querySelectorAll('div')) {
            if (el.textContent === n && el.children.length === 0) { (el.parentElement || el).style.display = 'none'; break; }
          }
        }, not);
        await p.waitForTimeout(300);
      }
      await p.screenshot({ path: `ekran/${dil}/${ad}.png` });
      console.log('CEKILDI', dil, ad);
    }
    await ctx.close();
  }
  await b.close();
})();
