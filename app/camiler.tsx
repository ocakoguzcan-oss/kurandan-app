// Yakın camiler: iOS'ta önce Apple Haritalar araması (modules/ezan-native), sonuç yoksa ya da
// Android'de OpenStreetMap (Overpass API). Konum izni varsa telefonun konumu, yoksa seçili şehrin merkezi.
// Hangi kaynak kullanıldıysa atfı ekranda gösterilir (OSM verisi ODbL).
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, StyleSheet, View } from 'react-native';
import * as Location from 'expo-location';
import MapView, { Marker } from '../src/components/Harita';
import { TileMap } from '../src/components/TileMap';
import Constants from 'expo-constants';
import { Text } from '../src/components/Text';
import { Button, Screen, Card } from '../src/components/ui';
import { colors, fonts, radius } from '../src/theme';
import { useApp } from '../src/context/AppContext';
import { getLang, t } from '../src/i18n';
import { EzanNative } from '../modules/ezan-native';
import { formatNumber } from '../src/i18n/format';

type Cami = { id: string; ad: string; lat: number; lng: number; m: number };

const UCLAR = [
  'https://overpass-api.de/api/interpreter',
  'https://z.overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];
type Kaynak = 'apple' | 'osm';

/** Android'de Google haritası için anahtar gerekir; yoksa kendi OpenStreetMap haritamız (TileMap) gösterilir. */
const HARITA_VAR =
  Platform.OS !== 'web' &&
  (Platform.OS === 'ios' ||
  Constants.executionEnvironment === 'storeClient' ||
  !!(Constants.expoConfig?.android as { config?: { googleMaps?: { apiKey?: string } } } | undefined)?.config?.googleMaps?.apiKey);

function mesafe(aLat: number, aLng: number, bLat: number, bLng: number) {
  const R = 6371000;
  const r = Math.PI / 180;
  const dLat = (bLat - aLat) * r;
  const dLng = (bLng - aLng) * r;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

/** Apple Haritalar: "cami", "mescit" ve "mosque" aramaları birleştirilir */
async function appleAra(lat: number, lng: number, yaricap: number): Promise<Cami[]> {
  if (!EzanNative?.searchPlaces) return [];
  try {
    const l = await EzanNative.searchPlaces(lat, lng, yaricap, ['cami', 'mescit', 'mosque', 'مسجد']);
    return l
      .map((x, i) => ({ id: `a${i}`, ad: x.name, lat: x.lat, lng: x.lng, m: mesafe(lat, lng, x.lat, x.lng) }))
      .filter((x) => x.m <= yaricap * 1.5)
      .sort((a, b) => a.m - b.m);
  } catch {
    return [];
  }
}

/** Adından cami olduğu anlaşılan yerler (din etiketi eksik kayıtlar için) */
const CAMI_ADI = /cami|mescid|mescit|moschee|mosque|mosqu[eé]e|masjid|musalla|мечеть|مسجد|جامع|islam|dit[iı]b|igmg|vikz|atib/i;

/** Nominatim (OpenStreetMap arama): Overpass dolu olduğunda da hızlı yanıt verir. Bölge kutusu içinde arar. */
async function nominatimAra(lat: number, lng: number, yaricap: number, lang: string): Promise<Cami[]> {
  const dLat = yaricap / 111000;
  const dLng = yaricap / (111000 * Math.cos((lat * Math.PI) / 180));
  const kutu = `${lng - dLng},${lat + dLat},${lng + dLng},${lat - dLat}`;
  const sonuc = new Map<string, Cami>();
  for (const q of ['cami', 'mosque']) {
    const iptal = new AbortController();
    const zaman = setTimeout(() => iptal.abort(), 10000);
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=jsonv2&limit=50&bounded=1&extratags=1&viewbox=${kutu}&accept-language=${lang}`,
        { headers: { Accept: 'application/json', 'User-Agent': 'Kurandan.ai/1.0 (+https://kurandan.ai)', Referer: 'https://kurandan.ai' }, signal: iptal.signal }
      );
      clearTimeout(zaman);
      if (!res.ok) continue;
      const l = (await res.json()) as { osm_type: string; osm_id: number; lat: string; lon: string; name?: string; category?: string; type?: string; extratags?: Record<string, string> | null }[];
      for (const x of l) {
        if (x.category && x.category !== 'amenity' && x.category !== 'building') continue;
        // Nominatim "mosque" aramasını tüm ibadet yerleri olarak yorumlar (Almanya'da kiliseler geliyordu).
        // Yalnız din etiketi "muslim" olanları ya da adı açıkça cami olanları al; başka din etiketi olanı at.
        const din = x.extratags?.religion;
        if (din && din !== 'muslim') continue;
        if (din !== 'muslim' && !CAMI_ADI.test(x.name || '')) continue;
        const la = Number(x.lat);
        const lo = Number(x.lon);
        const id = `${x.osm_type}${x.osm_id}`;
        if (!sonuc.has(id)) sonuc.set(id, { id, ad: x.name || '', lat: la, lng: lo, m: mesafe(lat, lng, la, lo) });
      }
    } catch {
      clearTimeout(zaman);
    }
    if (sonuc.size >= 15) break;
    // Nominatim kuralı: saniyede en fazla bir istek
    await new Promise((r) => setTimeout(r, 1100));
  }
  return [...sonuc.values()].filter((c) => c.m <= yaricap * 1.5).sort((a, b) => a.m - b.m);
}

/** Kendi sunucumuz: Overpass'ı sunucu tarafında birden çok kaynaktan sorar ve önbelleğe alır (en güvenilir yol) */
const SUNUCU = ((Constants.expoConfig?.extra as { reelsApiUrl?: string } | undefined)?.reelsApiUrl || 'https://kurandan-app-server.vercel.app').replace(/\/+$/, '');
async function sunucuAra(lat: number, lng: number, yaricap: number, lang: string): Promise<Cami[]> {
  const iptal = new AbortController();
  const zaman = setTimeout(() => iptal.abort(), 25000);
  try {
    const res = await fetch(`${SUNUCU}/api/camiler?lat=${lat.toFixed(4)}&lng=${lng.toFixed(4)}&r=${yaricap}&dil=${lang}`, { signal: iptal.signal });
    if (!res.ok) throw new Error(String(res.status));
    const j = (await res.json()) as { camiler: { id: string; ad: string; lat: number; lng: number }[] };
    return j.camiler.map((c) => ({ ...c, m: mesafe(lat, lng, c.lat, c.lng) })).sort((a, b) => a.m - b.m);
  } finally {
    clearTimeout(zaman);
  }
}

async function camileriGetir(lat: number, lng: number, yaricap: number, lang: string): Promise<Cami[]> {
  const q = `[out:json][timeout:20];(nwr["amenity"="place_of_worship"]["religion"="muslim"](around:${yaricap},${lat},${lng}););out center 80;`;
  let son: unknown;
  for (const url of UCLAR) {
    const iptal = new AbortController();
    const zaman = setTimeout(() => iptal.abort(), 8000);
    try {
      const res = await fetch(`${url}?data=${encodeURIComponent(q)}`, {
        headers: { Accept: 'application/json', 'User-Agent': 'Kurandan.ai/1.0 (+https://kurandan.ai)' },
        signal: iptal.signal,
      });
      clearTimeout(zaman);
      if (!res.ok) throw new Error(String(res.status));
      const json = (await res.json()) as { elements: { type: string; id: number; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> }[] };
      return json.elements
        .map((e) => {
          const la = e.lat ?? e.center?.lat;
          const lo = e.lon ?? e.center?.lon;
          if (la == null || lo == null) return null;
          const tags = e.tags ?? {};
          const ad = tags[`name:${lang}`] || tags.name || '';
          return { id: `${e.type}${e.id}`, ad, lat: la, lng: lo, m: mesafe(lat, lng, la, lo) };
        })
        .filter((x): x is Cami => !!x)
        .sort((a, b) => a.m - b.m);
    } catch (e) {
      clearTimeout(zaman);
      son = e;
    }
  }
  throw son;
}

const mesafeYaz = (m: number) => (m < 1000 ? `${formatNumber(Math.round(m / 10) * 10)} m` : `${formatNumber(Math.round(m / 100) / 10)} km`);

export default function Camiler() {
  const { place } = useApp();
  const lang = getLang();
  const [konum, setKonum] = useState<{ lat: number; lng: number; gps: boolean } | null>(null);
  const [liste, setListe] = useState<Cami[] | null>(null);
  const [hata, setHata] = useState(false);
  const [kaynak, setKaynak] = useState<Kaynak>('osm');
  const [secili, setSecili] = useState<string | null>(null);
  const mapRef = useRef<MapView>(null);

  const yukle = useCallback(async () => {
    setHata(false);
    setListe(null);
    let k = { lat: place.lat, lng: place.lng, gps: false };
    try {
      const izin = await Location.getForegroundPermissionsAsync();
      const p = izin.granted ? izin : await Location.requestForegroundPermissionsAsync();
      if (p.granted) {
        const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        k = { lat: pos.coords.latitude, lng: pos.coords.longitude, gps: true };
      }
    } catch {
      // konum alınamazsa şehir merkezi
    }
    setKonum(k);
    // Önce Apple Haritalar (iOS), az sonuç çıkarsa daha geniş alan, yine yoksa OpenStreetMap
    let a = await appleAra(k.lat, k.lng, 3000);
    if (a.length < 5) a = await appleAra(k.lat, k.lng, 8000);
    if (a.length) {
      setKaynak('apple');
      setListe(a.slice(0, 40));
      return;
    }
    // OpenStreetMap: önce kendi sunucumuz (Overpass'ı birden çok kaynaktan sorar, önbellekli), sonra yedekler.
    // Hepsi çalışıp hiç cami bulunamazsa bu bir hata değildir: "yakında cami bulunamadı" gösterilir.
    let basarili = false;
    let l: Cami[] = [];
    try {
      l = await sunucuAra(k.lat, k.lng, 5000, lang).catch(() => sunucuAra(k.lat, k.lng, 5000, lang));
      basarili = true;
      if (l.length < 3) l = await sunucuAra(k.lat, k.lng, 20000, lang);
    } catch {
      // sunucuya ulaşılamadı: telefondan doğrudan dene
    }
    if (!l.length) {
      const n = await nominatimAra(k.lat, k.lng, 10000, lang);
      if (n.length) {
        l = n;
        basarili = true;
      }
    }
    if (!l.length) {
      try {
        l = await camileriGetir(k.lat, k.lng, 15000, lang);
        basarili = true;
      } catch {
        // hepsi başarısız
      }
    }
    setKaynak('osm');
    if (l.length || basarili) setListe(l.slice(0, 40));
    else setHata(true);
  }, [place.lat, place.lng, lang]);

  useEffect(() => {
    yukle();
  }, [yukle]);

  const yolTarifi = (c: Cami) => {
    const ad = encodeURIComponent(c.ad || t('Cami'));
    const url =
      Platform.OS === 'ios'
        ? `http://maps.apple.com/?daddr=${c.lat},${c.lng}&q=${ad}&dirflg=w`
        : `https://www.google.com/maps/dir/?api=1&destination=${c.lat},${c.lng}&travelmode=walking`;
    Linking.openURL(url).catch(() => {});
  };

  const [odak, setOdak] = useState<{ lat: number; lng: number } | null>(null);
  const [haritada, setHaritada] = useState(false);
  const odakla = (c: Cami) => {
    setSecili(c.id);
    setOdak({ lat: c.lat, lng: c.lng });
    mapRef.current?.animateToRegion({ latitude: c.lat, longitude: c.lng, latitudeDelta: 0.008, longitudeDelta: 0.008 }, 400);
  };

  return (
    <Screen title={t('Yakın Camiler')} scrollEnabled={!haritada}>
      {konum && !HARITA_VAR && Platform.OS !== 'ios' && (
        <View style={st.mapWrap}>
          <TileMap
            merkez={{ lat: konum.lat, lng: konum.lng }}
            odak={odak}
            ben={konum.gps ? { lat: konum.lat, lng: konum.lng } : null}
            noktalar={(liste ?? []).map((c) => ({ id: c.id, lat: c.lat, lng: c.lng, secili: c.id === secili }))}
            onNokta={setSecili}
            onEtkilesim={setHaritada}
          />
        </View>
      )}
      {konum && HARITA_VAR && (
        <View style={st.mapWrap}>
          <MapView
            ref={mapRef}
            style={StyleSheet.absoluteFill}
            initialRegion={{ latitude: konum.lat, longitude: konum.lng, latitudeDelta: 0.03, longitudeDelta: 0.03 }}
            showsUserLocation={konum.gps}
          >
            {(liste ?? []).map((c) => (
              <Marker
                key={c.id}
                coordinate={{ latitude: c.lat, longitude: c.lng }}
                title={c.ad || t('Cami')}
                description={mesafeYaz(c.m)}
                pinColor={c.id === secili ? '#A87628' : '#18583C'}
                onPress={() => setSecili(c.id)}
              />
            ))}
          </MapView>
        </View>
      )}
      <Text style={st.note}>
        {konum?.gps ? t('Bulunduğunuz yere göre') : t('{sehir} merkezine göre · yakınınızdakiler için konum izni verin', { sehir: place.label })}
      </Text>

      {!liste && !hata && (
        <View style={st.center}>
          <ActivityIndicator color={colors.greenText} />
          <Text style={st.note}>{t('Camiler aranıyor…')}</Text>
        </View>
      )}
      {hata && (
        <Card style={{ gap: 10 }}>
          <Text style={st.info}>{t('Cami listesi alınamadı. İnternet bağlantınızı kontrol edip tekrar deneyin.')}</Text>
          <Button label={t('Tekrar dene')} onPress={yukle} variant="secondary" />
        </Card>
      )}
      {liste && liste.length === 0 && (
        <Card>
          <Text style={st.info}>{t('Yakında kayıtlı cami bulunamadı.')}</Text>
        </Card>
      )}
      {liste && liste.length > 0 && (
        <Card style={{ padding: 0, paddingHorizontal: 14 }}>
          {liste.map((c, i) => (
            <Pressable
              key={c.id}
              accessibilityRole="button"
              accessibilityLabel={`${c.ad || t('Cami')}, ${mesafeYaz(c.m)}`}
              onPress={() => odakla(c)}
              style={[st.row, i < liste.length - 1 && st.divider, c.id === secili && st.rowOn]}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={st.name} numberOfLines={2}>{c.ad || t('Adı kayıtlı olmayan cami')}</Text>
                <Text style={st.dist}>{mesafeYaz(c.m)}</Text>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel={t('Yol tarifi')} onPress={() => yolTarifi(c)} style={st.go}>
                <Text style={st.goText}>{t('Yol tarifi')}</Text>
              </Pressable>
            </Pressable>
          ))}
        </Card>
      )}
      <Text style={st.attr}>{kaynak === 'apple' ? t('Cami verisi: Apple Haritalar') : t('Cami verisi © OpenStreetMap katkıda bulunanlar')}</Text>
    </Screen>
  );
}

const st = StyleSheet.create({
  mapWrap: { height: 260, borderRadius: radius.lg, overflow: 'hidden', borderWidth: 1, borderColor: colors.cardBorder, backgroundColor: colors.card },
  center: { alignItems: 'center', gap: 8, paddingVertical: 20 },
  note: { fontFamily: fonts.body, fontSize: 12, lineHeight: 17, color: colors.muted, textAlign: 'center' },
  info: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.inkSoft },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 64, paddingVertical: 8 },
  rowOn: { backgroundColor: colors.greenTint, marginHorizontal: -14, paddingHorizontal: 14 },
  divider: { borderBottomWidth: 1, borderBottomColor: colors.divider },
  name: { fontFamily: fonts.bodySemi, fontSize: 15, color: colors.ink },
  dist: { fontFamily: fonts.body, fontSize: 13, color: colors.muted, fontVariant: ['tabular-nums'] },
  go: { minHeight: 40, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1, borderColor: colors.greenText, alignItems: 'center', justifyContent: 'center' },
  goText: { fontFamily: fonts.bodySemi, fontSize: 13, color: colors.greenText },
  attr: { fontFamily: fonts.body, fontSize: 11, color: colors.muted, textAlign: 'center' },
});
