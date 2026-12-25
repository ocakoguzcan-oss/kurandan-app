import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { Linking, Platform, StyleSheet, View } from 'react-native';
import { Text } from '../../src/components/Text';
import * as Location from 'expo-location';
import * as Haptics from 'expo-haptics';
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { Screen, Button } from '../../src/components/ui';
import { IconCheck } from '../../src/components/Icons';
import { colors, fonts, radius } from '../../src/theme';
import { useApp } from '../../src/context/AppContext';
import { distanceToKaaba, qiblaDirection } from '../../src/lib/prayerTimes';
import { gercekYon, HIZA_SINIRI, kibleFarki, manyetikSapma, pusulaDurumu, type PusulaOlcumu } from '../../src/lib/pusula';
import { t, tx } from '../../src/i18n';
import { formatNumber } from '../../src/i18n/format';
import { EzanNative } from '../../modules/ezan-native';
import { puanOlumlu, usePuanSor } from '../../src/lib/puan';
import { PuanKarti } from '../../src/components/PuanKarti';

const YONLER = [tx('Kuzey'), tx('Kuzeydoğu'), tx('Doğu'), tx('Güneydoğu'), tx('Güney'), tx('Güneybatı'), tx('Batı'), tx('Kuzeybatı')];
const yon = (deg: number) => t(YONLER[Math.round(deg / 45) % 8]);

export default function Kible() {
  const { place } = useApp();
  // Kıble, seçili şehre değil telefonun bulunduğu yere göre hesaplanır (kullanıcı başka şehirde olabilir)
  const [konum, setKonum] = useState<{ lat: number; lng: number } | null>(null);
  const { lat, lng } = konum ?? place;
  const qibla = qiblaDirection(lat, lng);
  const km = distanceToKaaba(lat, lng);
  const [olcum, setOlcum] = useState<PusulaOlcumu | null>(null);
  const [denied, setDenied] = useState(false);
  const [izinli, setIzinli] = useState(false);
  const wasAligned = useRef(false);

  // Sapma yüz kilometrede bile çok az değişir: küçük konum farkında pusulayı yeniden başlatma
  const sLat = Math.round(lat * 2) / 2;
  const sLng = Math.round(lng * 2) / 2;
  const sapma = useMemo(() => manyetikSapma(sLat, sLng), [sLat, sLng]);

  // İzin ve konum: iOS'ta pusula için izin istenir; Android'de yalnız izin zaten varsa konum okunur
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS === 'web') return;
      let bitti = false;
      (async () => {
        const perm = Platform.OS === 'ios' ? await Location.requestForegroundPermissionsAsync() : await Location.getForegroundPermissionsAsync();
        if (bitti) return;
        setIzinli(perm.granted);
        setDenied(Platform.OS === 'ios' && !perm.granted);
        if (!perm.granted) {
          setKonum(null);
          return;
        }
        const yaz = (p: Location.LocationObject | null) => {
          if (p && !bitti) setKonum({ lat: p.coords.latitude, lng: p.coords.longitude });
        };
        yaz(await Location.getLastKnownPositionAsync({ maxAge: 3600000, requiredAccuracy: 5000 }).catch(() => null));
        yaz(await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(() => null));
      })().catch(() => {});
      return () => {
        bitti = true;
      };
    }, [])
  );

  // Yalnız bu sekme açıkken çalışır (arka planda algılayıcı pil harcamasın)
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS === 'web' || (Platform.OS === 'ios' && !izinli)) return;
      let bitti = false;
      let sub: { remove(): void } | null = null;
      // Yerel pusula. Android: jiroskoplu birleşik algılayıcı. iOS: gerçek hata payı ve sistemin kalibrasyon ekranı.
      if (EzanNative?.pusulaBasla && EzanNative.addListener) {
        try {
          const dinle = EzanNative.addListener('pusula', setOlcum);
          if (EzanNative.pusulaBasla(sLat, sLng)) {
            return () => {
              dinle.remove();
              EzanNative?.pusulaDur?.();
            };
          }
          dinle.remove();
        } catch {
          // Expo'nun pusulasına düş
        }
      }
      // Eski derleme: Expo'nun pusulası
      (async () => {
        if (!(await Location.requestForegroundPermissionsAsync()).granted) {
          if (!bitti) setDenied(true);
          return;
        }
        const s = await Location.watchHeadingAsync((h) => setOlcum({ yon: h.trueHeading, manyetik: h.magHeading, hassas: h.accuracy }));
        if (bitti) s.remove();
        else sub = s;
      })().catch(() => {});
      return () => {
        bitti = true;
        sub?.remove();
      };
    }, [izinli, sLat, sLng])
  );

  const hamYon = olcum ? gercekYon(olcum, sapma) : null;
  // iPhone ve eski derlemelerde yön ham gelir, ibre titrer: birim çember üzerinde yumuşat (359°→1° geçişinde zıplamaz).
  // Android'in yerel pusulası zaten yumuşattığı için orada dokunulmaz.
  const yumusak = useRef<{ x: number; y: number } | null>(null);
  const heading = useMemo(() => {
    if (hamYon == null) {
      yumusak.current = null;
      return null;
    }
    if (Platform.OS === 'android' && EzanNative?.pusulaBasla) return hamYon;
    const r = (hamYon * Math.PI) / 180;
    const k = 0.3;
    const o = yumusak.current;
    yumusak.current = o ? { x: o.x + k * (Math.cos(r) - o.x), y: o.y + k * (Math.sin(r) - o.y) } : { x: Math.cos(r), y: Math.sin(r) };
    return ((Math.atan2(yumusak.current.y, yumusak.current.x) * 180) / Math.PI + 360) % 360;
  }, [hamYon]);
  const durum = olcum ? pusulaDurumu(olcum, Platform.OS) : 'iyi';
  const diff = heading == null ? null : kibleFarki(qibla, heading);
  const yakin = diff != null && Math.abs(diff) <= HIZA_SINIRI;
  // Pusula güvenilir değilken "yöneldiniz" deme
  const aligned = yakin && durum === 'iyi';

  // Kıbleyi bulduğu an "olumlu an" sayılır (her ziyarette bir kez); puan kartı ancak bundan sonra görünür
  const [bulundu, setBulundu] = useState(false);
  const puanSor = usePuanSor();
  useFocusEffect(useCallback(() => () => setBulundu(false), []));
  useEffect(() => {
    if (aligned && !bulundu) {
      setBulundu(true);
      puanOlumlu();
    }
  }, [aligned, bulundu]);

  useEffect(() => {
    if (aligned && !wasAligned.current) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    wasAligned.current = aligned;
  }, [aligned]);

  // Kadran cihazla birlikte döner: kuzey her zaman gerçek kuzeyi gösterir.
  const dialRotation = heading == null ? 0 : -heading;

  let status: string;
  if (Platform.OS === 'web') status = t('Pusula yalnızca telefonda çalışır. Ok, kuzeye göre Kâbe yönünü gösterir.');
  else if (denied) status = t('Pusula için konum izni gerekli. Ayarlardan izin verebilirsiniz.');
  else if (heading == null) status = t('Pusula hazırlanıyor…');
  else if (durum === 'gecersiz') status = t('Pusula şu an yönü bulamıyor. Telefonu havada 8 çizer gibi birkaç kez hareket ettirin.');
  else if (aligned) status = t('Kıbleye yöneldiniz. Telefonu düz tutun, mıknatıslardan uzak durun.');
  else if (yakin) status = t('Kıble yaklaşık bu yönde. Kesinleşmesi için pusulayı ayarlayın.');
  else status = diff! > 0 ? t('{n}° sağa dönün.', { n: Math.abs(Math.round(diff!)) }) : t('{n}° sola dönün.', { n: Math.abs(Math.round(diff!)) });

  return (
    <Screen title={t('Kıble')} back={false}>
      <View style={st.center}>
        <Text style={st.muted}>{t('Kâbe yönü')}</Text>
        <Text style={st.deg}>{Math.round(qibla)}°</Text>
        <Text style={st.muted}>{t("{yon} · Kâbe'ye {km} km", { yon: yon(qibla), km: formatNumber(Math.round(km)) })}</Text>
        {Platform.OS !== 'web' && (
          <Text style={st.yer}>{konum ? t('Bulunduğunuz yere göre hesaplandı') : t('{yer} için hesaplandı. Başka bir yerdeyseniz konum izni verin.', { yer: place.label })}</Text>
        )}
      </View>

      <View style={st.center}>
        <Svg width={320} height={320} viewBox="0 0 320 320" accessibilityLabel={t('Kıble pusulası')}>
          <G transform={`rotate(${dialRotation} 160 160)`}>
            <Circle cx={160} cy={160} r={152} fill={colors.card} stroke={aligned ? colors.greenText : colors.gold} strokeWidth={aligned ? 4 : 2} />
            <Circle cx={160} cy={160} r={142} fill="none" stroke={colors.cardBorder} strokeWidth={1} />
            <G stroke="#B9A57A" strokeWidth={1.5}>
              {Array.from({ length: 36 }).map((_, i) => {
                const a = (i * 10 * Math.PI) / 180;
                const r1 = i % 9 === 0 ? 128 : 136;
                return (
                  <Line key={i} x1={160 + Math.sin(a) * r1} y1={160 - Math.cos(a) * r1} x2={160 + Math.sin(a) * 142} y2={160 - Math.cos(a) * 142} />
                );
              })}
            </G>
            {[
              { t: t('K'), x: 160, y: 58, c: '#9A3A2A' },
              { t: t('G'), x: 160, y: 274, c: colors.muted },
              { t: t('D'), x: 268, y: 165, c: colors.muted },
              { t: t('B'), x: 52, y: 165, c: colors.muted },
            ].map((l) => (
              <SvgText key={l.t} x={l.x} y={l.y} fill={l.c} fontFamily={fonts.bodyBold} fontSize={15} textAnchor="middle">
                {l.t}
              </SvgText>
            ))}
            <G transform={`rotate(${qibla} 160 160)`}>
              <Path d="M160 46 L172 160 L160 172 L148 160 Z" fill={colors.greenText} />
              <Path d="M160 274 L170 160 L160 150 L150 160 Z" fill={colors.buttonBorder} />
              <G transform={`translate(160 30) rotate(${-qibla - dialRotation})`}>
                <Rect x={-13} y={-13} width={26} height={26} rx={3} fill={colors.ink} />
                <Rect x={-13} y={-6} width={26} height={4} fill="#C9A24E" />
              </G>
            </G>
          </G>
          <Path d="M160 2 L166 14 L154 14 Z" fill={colors.greenText} />
          <Circle cx={160} cy={160} r={8} fill={colors.gold} />
          <Circle cx={160} cy={160} r={3} fill={colors.card} />
        </Svg>
      </View>

      <View style={[st.status, { backgroundColor: aligned ? colors.green : colors.card, borderWidth: aligned ? 0 : 1 }]}>
        {aligned && <IconCheck />}
        <Text style={[st.statusText, { color: aligned ? colors.onGreen : colors.ink }]}>{status}</Text>
      </View>

      {Platform.OS !== 'web' && heading != null && durum !== 'iyi' && (
        <View style={st.uyari}>
          {olcum?.parazit ? (
            <Text style={st.warn}>{t('Yakında mıknatıs veya metal var. Mıknatıslı kılıfı çıkarın; araba, hoparlör ve metal eşyalardan uzaklaşın.')}</Text>
          ) : (
            durum === 'zayif' && <Text style={st.warn}>{t('Pusula hassasiyeti düşük. Telefonu havada 8 çizer gibi birkaç kez hareket ettirin.')}</Text>
          )}
          {Platform.OS === 'ios' && (
            <Text style={st.warn}>
              {t('Düzelmezse mıknatıslı kılıfı çıkarın ve Ayarlar → Gizlilik ve Güvenlik → Konum Servisleri → Sistem Servisleri içinde Pusula Kalibrasyonu’nu açın.')}
            </Text>
          )}
        </View>
      )}
      {olcum?.hata != null && olcum.hata >= 0 && <Text style={st.yer}>{t('Pusulanın hata payı: ±{n}°', { n: Math.round(olcum.hata) })}</Text>}

      <Button
        variant="secondary"
        label={t('Haritada göster')}
        onPress={() => Linking.openURL(`https://www.google.com/maps/dir/?api=1&origin=${place.lat},${place.lng}&destination=21.4225,39.8262`)}
      />
      {bulundu && puanSor && <PuanKarti />}
    </Screen>
  );
}

const st = StyleSheet.create({
  center: { alignItems: 'center', gap: 4 },
  muted: { fontFamily: fonts.body, fontSize: 13, color: colors.muted },
  deg: { fontFamily: fonts.bodyBold, fontSize: 48, color: colors.greenText, letterSpacing: -1 },
  status: { borderRadius: radius.md + 2, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12, borderColor: colors.cardBorder },
  statusText: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, flexShrink: 1 },
  yer: { fontFamily: fonts.body, fontSize: 12, color: colors.muted, textAlign: 'center' },
  uyari: { gap: 6 },
  warn: { fontFamily: fonts.body, fontSize: 13, color: colors.goldText, textAlign: 'center' },
});
