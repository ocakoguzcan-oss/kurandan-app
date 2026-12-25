// Yakın camiler (Vercel Serverless Function).
// Uygulama Overpass'a telefondan doğrudan bağlanınca sunucular sık sık dolu/yavaş olduğu için liste gelmiyordu.
// Burada Overpass sunucuları aynı anda denenir, ilk cevap kullanılır ve sonuç önbelleğe alınır
// (aynı ~1 km'lik bölge için bir gün). Overpass 7 saniyede cevap vermez ya da hepsi hata verirse Nominatim
// (OpenStreetMap arama) yedeği devreye girer. Uygulama 25 saniye beklediği için cevap her durumda ~23 sn'de biter. Yalnız OpenStreetMap'te "İslam" olarak işaretli ibadet yerleri döner.
//
//   GET /api/camiler?lat=50.97&lng=10.32&r=8000&dil=tr
//   → { camiler: [{ id, ad, lat, lng }], kaynak: "overpass-api.de" }

const UCLAR = [
  'https://overpass-api.de/api/interpreter',
  'https://lz4.overpass-api.de/api/interpreter',
  'https://z.overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.osm.jp/api/interpreter',
];

const TOPLAM_MS = 23000; // uygulamanın (app/camiler.tsx) 25 sn'lik süre aşımından kısa olmalı
const YEDEK_MS = 7000; // Overpass bu sürede cevap vermezse Nominatim de sorulur
const bekle = (ms) => new Promise((ok) => setTimeout(ok, ms));

async function sor(url, q, sure) {
  const iptal = new AbortController();
  const zaman = setTimeout(() => iptal.abort(), sure);
  try {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'Kurandan.ai/1.0 (+https://kurandan.ai)', Accept: 'application/json' },
      body: 'data=' + encodeURIComponent(q),
      signal: iptal.signal,
    });
    if (!r.ok) throw new Error(`${new URL(url).host}: HTTP ${r.status}`);
    const metin = await r.text();
    let j;
    try {
      j = JSON.parse(metin);
    } catch {
      throw new Error(`${new URL(url).host}: ${metin.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 120)}`);
    }
    if (!Array.isArray(j.elements)) throw new Error(`${new URL(url).host}: geçersiz cevap`);
    return { j, kaynak: new URL(url).host };
  } finally {
    clearTimeout(zaman);
  }
}

/** Overpass: hepsi hemen reddederse (anlık dolu) kalan sürede bir tur daha dene */
async function overpassAra(q, bitis) {
  const tur = () => Promise.any(UCLAR.map((u) => sor(u, q, Math.max(bitis - Date.now(), 1))));
  let j, kaynak;
  try {
    ({ j, kaynak } = await tur());
  } catch (e) {
    if (bitis - Date.now() < 5000) throw e;
    await bekle(2000);
    ({ j, kaynak } = await tur());
  }
  return { ogeler: j.elements, kaynak };
}

/** Adından cami olduğu anlaşılan yerler (din etiketi eksik kayıtlar için; app/camiler.tsx ile aynı) */
const CAMI_ADI = /cami|mescid|mescit|moschee|mosque|mosqu[eé]e|masjid|musalla|мечеть|مسجد|جامع|islam|dit[iı]b|igmg|vikz|atib/i;

/** Nominatim yedeği: bölge kutusu içinde arar, yalnız İslam ibadet yerlerini alır. Boş sonuç kesin sayılmaz (hata verir). */
async function nominatimAra(la, lo, r, dil, bitis) {
  const dLat = r / 111000;
  const dLng = r / (111000 * Math.max(Math.cos((la * Math.PI) / 180), 0.01));
  const kutu = `${lo - dLng},${la + dLat},${lo + dLng},${la - dLat}`;
  const bulunan = new Map();
  let hata = '';
  for (const ara of ['cami', 'mosque']) {
    if (ara !== 'cami') await bekle(1100); // Nominatim kuralı: saniyede en fazla bir istek
    const sure = Math.min(bitis - Date.now(), 8000);
    if (sure < 500) break;
    try {
      const c = await fetch(
        `https://nominatim.openstreetmap.org/search?q=${ara}&format=jsonv2&limit=50&bounded=1&extratags=1&viewbox=${kutu}&accept-language=${dil}`,
        { headers: { Accept: 'application/json', 'User-Agent': 'Kurandan.ai/1.0 (+https://kurandan.ai)' }, signal: AbortSignal.timeout(sure) }
      );
      if (!c.ok) throw new Error(`HTTP ${c.status}`);
      for (const x of await c.json()) {
        if (x.category && x.category !== 'amenity' && x.category !== 'building') continue;
        const din = x.extratags?.religion;
        if (din ? din !== 'muslim' : !CAMI_ADI.test(x.name || '')) continue;
        bulunan.set(`${x.osm_type}${x.osm_id}`, { type: x.osm_type, id: x.osm_id, lat: Number(x.lat), lon: Number(x.lon), tags: { name: x.name || '' } });
      }
    } catch (e) {
      hata = String(e?.message || e);
    }
    if (bulunan.size >= 15) break;
  }
  if (!bulunan.size) throw new Error(`nominatim: ${hata || 'sonuç yok'}`);
  return { ogeler: [...bulunan.values()], kaynak: 'nominatim.openstreetmap.org' };
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  const r = Math.min(Math.max(Number(req.query.r) || 8000, 500), 25000);
  const dil = String(req.query.dil || 'tr').slice(0, 5).replace(/[^a-z-]/gi, '');
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    res.status(400).json({ error: 'lat/lng geçersiz' });
    return;
  }
  // Önbellek için konumu ~1 km'ye yuvarla (kişinin tam konumu sunucuda tutulmaz)
  const la = Math.round(lat * 100) / 100;
  const lo = Math.round(lng * 100) / 100;
  const q = `[out:json][timeout:25];nwr["amenity"="place_of_worship"]["religion"="muslim"](around:${r},${la},${lo});out center 80;`;

  try {
    const bitis = Date.now() + TOPLAM_MS;
    const overpass = overpassAra(q, bitis);
    // Yedek: Overpass hata verince hemen, yavaşsa YEDEK_MS sonra başlar; Overpass zamanında cevap verirse hiç sorulmaz
    let bitti = false;
    const yedek = Promise.race([overpass.then(() => (bitti = true), () => {}), bekle(YEDEK_MS)]).then(() => {
      if (bitti) throw new Error('nominatim: gerek kalmadı');
      return nominatimAra(la, lo, r, dil, bitis);
    });
    const { ogeler, kaynak } = await Promise.any([overpass, yedek]);
    const camiler = ogeler
      .map((e) => {
        const y = e.lat ?? e.center?.lat;
        const x = e.lon ?? e.center?.lon;
        if (y == null || x == null) return null;
        const t = e.tags || {};
        return { id: `${e.type}${e.id}`, ad: t[`name:${dil}`] || t.name || '', lat: y, lng: x };
      })
      .filter(Boolean);
    // Yedekten gelen liste daha eksik olabilir: kısa süre sakla ki Overpass düzelince tam liste gelsin
    const yedekten = kaynak.startsWith('nominatim');
    res.setHeader('Cache-Control', yedekten ? 'public, s-maxage=3600' : 'public, s-maxage=86400, stale-while-revalidate=604800');
    res.status(200).json({ camiler, kaynak });
  } catch (e) {
    const neden = (e?.errors || [e]).flatMap((x) => x?.errors || [x]).map((x) => String(x?.message || x)).join('; ');
    res.setHeader('Cache-Control', 'no-store');
    res.status(502).json({ error: 'Cami servisleri cevap vermedi', detay: neden });
  }
}
