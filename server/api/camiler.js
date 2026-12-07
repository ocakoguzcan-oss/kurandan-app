// Yakın camiler (Vercel Serverless Function).
// Uygulama Overpass'a telefondan doğrudan bağlanınca sunucular sık sık dolu/yavaş olduğu için liste gelmiyordu.
// Burada üç Overpass sunucusu aynı anda denenir, ilk cevap kullanılır ve sonuç önbelleğe alınır
// (aynı ~1 km'lik bölge için bir gün). Yalnız OpenStreetMap'te "İslam" olarak işaretli ibadet yerleri döner.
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

async function sor(url, q) {
  const iptal = new AbortController();
  const zaman = setTimeout(() => iptal.abort(), 22000);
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

export default async function handler(req, res) {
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
    // Overpass sunucuları anlık dolu olabiliyor: hepsi reddederse kısa bir beklemeyle bir tur daha dene
    let sonuc;
    try {
      sonuc = await Promise.any(UCLAR.map((u) => sor(u, q)));
    } catch {
      await new Promise((ok) => setTimeout(ok, 2000));
      sonuc = await Promise.any(UCLAR.map((u) => sor(u, q)));
    }
    const { j, kaynak } = sonuc;
    const camiler = j.elements
      .map((e) => {
        const y = e.lat ?? e.center?.lat;
        const x = e.lon ?? e.center?.lon;
        if (y == null || x == null) return null;
        const t = e.tags || {};
        return { id: `${e.type}${e.id}`, ad: t[`name:${dil}`] || t.name || '', lat: y, lng: x };
      })
      .filter(Boolean);
    res.setHeader('Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=604800');
    res.status(200).json({ camiler, kaynak });
  } catch (e) {
    const neden = e?.errors ? e.errors.map((x) => x.message).join('; ') : String(e?.message || e);
    res.setHeader('Cache-Control', 'no-store');
    res.status(502).json({ error: 'Cami servisleri cevap vermedi', detay: neden });
  }
}
