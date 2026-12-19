// Kurandan.ai günlük sağlık kontrolü: uygulamanın dayandığı her dış servisi dener.
// Çalıştır: node scripts/saglik.mjs   (Node 18+; yalnızca okuma yapar, hiçbir şeyi değiştirmez)
// Çıktı: her kontrol için ✅/❌ satırı ve sonunda JSON özet. Bir kontrol bile bozuksa çıkış kodu 1.

const UA = 'Kurandan.ai/1.0 (saglik-kontrol; +https://kurandan.ai)';
const RAW = 'https://raw.githubusercontent.com/ocakoguzcan-oss/kurandan-app/main';
const sonuc = [];

async function get(url, opt = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), opt.timeout ?? 25000);
  try {
    return await fetch(url, { headers: { 'User-Agent': UA, Accept: '*/*', ...(opt.headers || {}) }, signal: ctrl.signal, method: opt.method || 'GET', body: opt.body });
  } finally {
    clearTimeout(t);
  }
}

async function kontrol(ad, fn) {
  const t0 = Date.now();
  try {
    const not = await fn();
    sonuc.push({ ad, ok: true, not: not || '', ms: Date.now() - t0 });
  } catch (e) {
    sonuc.push({ ad, ok: false, not: String(e?.message || e).slice(0, 300), ms: Date.now() - t0 });
  }
}

const gun = (iso) => (Date.now() - new Date(iso).getTime()) / 86400000;

// 1) Reels sunucusu (Vercel → Instagram)
await kontrol('Reels sunucusu (Instagram)', async () => {
  const r = await get('https://kurandan-app-server.vercel.app/api/reels?saglik=' + Date.now());
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !Array.isArray(j.reels)) throw new Error(`HTTP ${r.status}: ${j.error || ''} ${j.detail || ''}`.trim());
  if (j.reels.length === 0) throw new Error('Sunucu çalışıyor ama hiç video dönmedi');
  const yas = gun(j.reels[0].timestamp);
  return `${j.reels.length} video, en yenisi ${yas.toFixed(1)} gün önce`;
});

// 1b) Videoların kendisi açılıyor mu (Instagram medya bağlantıları süreli)
await kontrol('Reels video bağlantısı', async () => {
  const r = await get('https://kurandan-app-server.vercel.app/api/reels?saglik2=' + Date.now());
  const j = await r.json();
  const v = j.reels?.[0];
  if (!v) throw new Error('Video yok');
  const m = await get(v.videoUrl, { headers: { Range: 'bytes=0-1023' } });
  if (![200, 206].includes(m.status)) throw new Error(`Video HTTP ${m.status}`);
  return 'ilk video açılıyor';
});

// 2) Kur'an metni ve mealler (api.quran.com)
await kontrol("Kur'an API (sureler)", async () => {
  const r = await get('https://api.quran.com/api/v4/chapters?language=tr');
  const j = await r.json();
  if (j.chapters?.length !== 114) throw new Error(`Sure sayısı ${j.chapters?.length}`);
  return '114 sure';
});
await kontrol("Kur'an API (ayet + meal)", async () => {
  const r = await get('https://api.quran.com/api/v4/verses/by_key/2:255?language=tr&translations=77&fields=text_uthmani');
  const j = await r.json();
  if (!j.verse?.text_uthmani) throw new Error('Ayet metni gelmedi');
  return 'Ayetü’l-Kürsî geldi' + (j.verse.translations?.length ? ' (mealli)' : ' (meal boş)');
});

// 3) Mushaf sayfa yazı tipleri
await kontrol('Mushaf yazı tipi (sayfa 1)', async () => {
  const r = await get('https://verses.quran.foundation/fonts/quran/hafs/v2/ttf/p1.ttf', { headers: { Range: 'bytes=0-1023' } });
  if (![200, 206].includes(r.status)) throw new Error(`HTTP ${r.status}`);
  return 'erişilebilir';
});

// 4) Uygulamanın GitHub'dan çektiği içerik dosyaları
for (const f of ['dualar.json', 'vakit-sozleri.json', 'kabe-yolu.json', 'kabe-yolu.en.json', 'kabe-yolu.de.json', 'kabe-yolu.ar.json', 'kabe-yolu.fr.json', 'kabe-yolu.ru.json']) {
  await kontrol(`İçerik: ${f}`, async () => {
    const r = await get(`${RAW}/content/${f}`);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const j = JSON.parse(await r.text());
    const n = Array.isArray(j) ? j.length : Object.keys(j).length;
    if (!n) throw new Error('Dosya boş');
    return `${n} kayıt`;
  });
}

// 5) Destek ve gizlilik sayfaları (mağazalar bu adresleri ister)
for (const s of ['destek.html', 'gizlilik.html']) {
  await kontrol(`Sayfa: ${s}`, async () => {
    const r = await get(`https://ocakoguzcan-oss.github.io/kurandan-app/${s}`);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return 'açılıyor';
  });
}

// 6) Cami arama ve harita (OpenStreetMap servisleri) — en az bir Overpass sunucusu çalışmalı
await kontrol('Cami arama (Overpass)', async () => {
  const q = '[out:json][timeout:20];nwr["amenity"="place_of_worship"]["religion"="muslim"](around:1500,41.0082,28.9784);out center 5;';
  // Sunucunun (server/api/camiler.js) kullandığı yansılarla aynı liste; sunucu gibi hepsini aynı anda dener,
  // ilk geçerli cevap yeterli (sırayla denemek, yavaş yansılar yüzünden çalışan birine sıra gelmeden süreyi bitiriyordu)
  const uclar = [
    'https://overpass-api.de/api/interpreter',
    'https://lz4.overpass-api.de/api/interpreter',
    'https://z.overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
    'https://overpass.private.coffee/api/interpreter',
    'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
    'https://overpass.osm.jp/api/interpreter',
  ];
  const dene = async (u) => {
    const host = new URL(u).host;
    try {
      const r = await get(u, {
        method: 'POST',
        timeout: 30000,
        body: 'data=' + encodeURIComponent(q),
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json', 'User-Agent': 'Kurandan.ai-saglik/1.0' },
      });
      const metin = await r.text();
      let j = {};
      try {
        j = JSON.parse(metin);
      } catch {
        // Overpass hatayı HTML olarak yazar: asıl sebebi rapora koy
        throw new Error(`HTTP ${r.status} ${(metin.match(/Error<\/strong>:([^<]+)/)?.[1] || '').trim().slice(0, 40)}`.trim());
      }
      if (r.ok && Array.isArray(j.elements)) return `${host} çalışıyor (${j.elements.length} cami)`;
      throw new Error(`HTTP ${r.status}`);
    } catch (e) {
      throw new Error(`${host}: ${e.message}`);
    }
  };
  try {
    return await Promise.any(uclar.map(dene));
  } catch (e) {
    throw new Error('Hiçbir Overpass sunucusu cevap vermedi — ' + e.errors.map((x) => x.message).join('; '));
  }
});
await kontrol('Cami sunucusu (Yakın Camiler)', async () => {
  // Uygulama 25 saniye bekler ve bir kez daha dener; daha yavaş cevap kullanıcı için bozuk demektir
  const sor = () => get('https://kurandan-app-server.vercel.app/api/camiler?lat=41.0082&lng=28.9784&r=3000&dil=tr&saglik=' + Date.now(), { timeout: 25000 });
  const r = await sor().then((x) => (x.ok ? x : sor()), sor);
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !Array.isArray(j.camiler)) throw new Error(`HTTP ${r.status}: ${j.error || ''} ${j.detay || ''}`.trim());
  if (!j.camiler.length) throw new Error('İstanbul merkezde hiç cami dönmedi');
  return `${j.camiler.length} cami (${j.kaynak})`;
});
await kontrol('Konum arama (Nominatim)', async () => {
  const r = await get('https://nominatim.openstreetmap.org/search?q=Tortum&format=jsonv2&limit=1');
  const j = await r.json();
  if (!r.ok || !j.length) throw new Error(`HTTP ${r.status}, sonuç ${j.length ?? 0}`);
  return 'sonuç geldi';
});
await kontrol('Harita karoları (OSM)', async () => {
  const r = await get('https://tile.openstreetmap.org/15/19442/12268.png');
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return 'açılıyor';
});

// 7) App Store'daki uygulama hâlâ yayında mı
await kontrol('App Store sayfası', async () => {
  const r = await get('https://itunes.apple.com/lookup?id=6831235877&country=tr');
  const j = await r.json();
  if (!j.resultCount) throw new Error('Uygulama App Store aramasında görünmüyor');
  return `sürüm ${j.results[0].version}`;
});

// Özet
const bozuk = sonuc.filter((s) => !s.ok);
for (const s of sonuc) console.log(`${s.ok ? '✅' : '❌'} ${s.ad} — ${s.not} (${s.ms} ms)`);
console.log('\nOZET_JSON=' + JSON.stringify({ tarih: new Date().toISOString(), toplam: sonuc.length, bozuk: bozuk.length, sonuc }));
process.exit(bozuk.length ? 1 : 0);
