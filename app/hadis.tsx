// Günün Hadisi: hadis metni, Arapçası, açıklaması ve faydaları; altta son günlerin hadisleri.
// Kaynak: HadeethEnc.com (metinler değiştirilmeden gösterilir).
import React, { useMemo, useRef, useState } from 'react';
import { Linking, Pressable, ScrollView, Share, StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Text } from '../src/components/Text';
import { Screen, Button, Eyebrow } from '../src/components/ui';
import { IconShare, StarOrnament } from '../src/components/Icons';
import { colors, fonts, radius } from '../src/theme';
import { HADIS_KAYNAK, HADIS_KAYNAK_URL, hadisById, hadisForDate, useArapca, useHadisler } from '../src/lib/hadisler';
import { getLang, isRTL, t } from '../src/i18n';
import { formatDay } from '../src/i18n/format';

export default function HadisScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  const liste = useHadisler();
  const bugun = useMemo(() => hadisForDate(new Date(), liste), [liste]);
  const [secili, setSecili] = useState<string | undefined>(params.id);
  const scrollRef = useRef<ScrollView>(null);
  const h = hadisById(secili, liste) ?? bugun;
  const ar = useArapca(h.id);
  const arapcaDil = getLang() === 'ar';
  const gunun = h.id === bugun.id;

  // Son 14 günün hadisleri (bugün hariç)
  const gecmis = useMemo(() => {
    const out: { tarih: Date; h: typeof h }[] = [];
    for (let i = 1; i <= 14; i++) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      out.push({ tarih: d, h: hadisForDate(d, liste) });
    }
    return out;
  }, [liste]);

  const paylas = () =>
    Share.share({ message: `${h.metin}\n\n(${h.kaynak} · ${h.derece})\n${t('Kaynak')}: ${HADIS_KAYNAK}\n\nKurandan.ai` }).catch(() => {});

  return (
    <Screen title={gunun ? t('Günün Hadisi') : t('Hadis')} scrollRef={scrollRef}>
      <View style={st.outer}>
        <View style={st.inner}>
          {!!h.baslik && !arapcaDil && <Text style={st.baslik}>{h.baslik}</Text>}
          <View style={{ alignItems: 'center' }}>
            <StarOrnament />
          </View>
          {!!ar && !arapcaDil && <Text style={st.ar}>{ar}</Text>}
          <Text style={arapcaDil ? st.ar : st.metin}>{h.metin}</Text>
          <View style={st.kaynakKutu}>
            <Text style={st.kaynak}>{h.kaynak}</Text>
            <Text style={st.derece}>{h.derece}</Text>
          </View>
        </View>
      </View>

      {!!h.aciklama && (
        <View style={st.kart}>
          <Eyebrow>{t('Açıklaması')}</Eyebrow>
          <Text style={[st.govde, isRTL() && st.rtl]}>{h.aciklama}</Text>
        </View>
      )}
      {!!h.faydalar?.length && (
        <View style={st.kart}>
          <Eyebrow>{t('Hadisten çıkan dersler')}</Eyebrow>
          {h.faydalar.map((f, i) => (
            <View key={i} style={[st.madde, isRTL() && { flexDirection: 'row-reverse' }]}>
              <Text style={st.nokta}>•</Text>
              <Text style={[st.govde, { flex: 1 }, isRTL() && st.rtl]}>{f}</Text>
            </View>
          ))}
        </View>
      )}

      <Button variant="secondary" label={t('Metin paylaş')} icon={<IconShare />} onPress={paylas} />
      {!gunun && <Button variant="text" label={t('Günün hadisine dön')} onPress={() => setSecili(undefined)} />}

      <Text style={st.h2}>{t('Önceki günler')}</Text>
      <View style={st.liste}>
        {gecmis.map(({ tarih, h: x }, i) => (
          <Pressable
            key={i}
            accessibilityRole="button"
            onPress={() => {
              setSecili(x.id);
              scrollRef.current?.scrollTo({ y: 0, animated: true });
            }}
            style={[st.satir, i < gecmis.length - 1 && st.ayrac, x.id === h.id && st.satirOn]}
          >
            <Text style={st.satirTarih}>{formatDay(tarih)}</Text>
            <Text style={st.satirBaslik} numberOfLines={2}>{x.baslik || x.metin}</Text>
          </Pressable>
        ))}
      </View>

      <Pressable accessibilityRole="link" onPress={() => Linking.openURL(HADIS_KAYNAK_URL).catch(() => {})}>
        <Text style={st.not}>{t('Hadisler ve açıklamaları {kaynak} sitesinden, değiştirilmeden alınmıştır.', { kaynak: HADIS_KAYNAK })}</Text>
      </Pressable>
    </Screen>
  );
}

const st = StyleSheet.create({
  outer: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.gold, borderRadius: radius.xl, padding: 6 },
  inner: { borderWidth: 1, borderColor: colors.cardBorder, borderRadius: 19, paddingVertical: 20, paddingHorizontal: 18, gap: 16 },
  baslik: { fontFamily: fonts.display, fontSize: 20, lineHeight: 28, color: colors.greenText, textAlign: 'center' },
  ar: { fontFamily: fonts.arabic, fontSize: 22, lineHeight: 42, color: colors.greenText, textAlign: 'center', writingDirection: 'rtl' },
  metin: { fontFamily: fonts.body, fontSize: 16, lineHeight: 26, color: colors.ink },
  kaynakKutu: { backgroundColor: colors.creamBox, borderRadius: 14, padding: 12, gap: 2 },
  kaynak: { fontFamily: fonts.bodySemi, fontSize: 13, lineHeight: 19, color: colors.ink },
  derece: { fontFamily: fonts.bodyBold, fontSize: 12, color: colors.goldText, textTransform: 'uppercase', letterSpacing: 0.6 },
  kart: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.cardBorder, borderRadius: radius.lg, padding: 16, gap: 10 },
  govde: { fontFamily: fonts.body, fontSize: 15, lineHeight: 24, color: colors.ink },
  rtl: { textAlign: 'right', writingDirection: 'rtl' },
  madde: { flexDirection: 'row', gap: 8 },
  nokta: { fontFamily: fonts.bodyBold, fontSize: 15, lineHeight: 24, color: colors.gold },
  h2: { fontFamily: fonts.display, fontSize: 22, color: colors.greenText, marginTop: 8 },
  liste: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.cardBorder, borderRadius: radius.lg, paddingHorizontal: 14 },
  satir: { paddingVertical: 12, gap: 3 },
  satirOn: { backgroundColor: 'rgba(226,194,122,0.22)', marginHorizontal: -14, paddingHorizontal: 14 },
  ayrac: { borderBottomWidth: 1, borderBottomColor: colors.divider },
  satirTarih: { fontFamily: fonts.bodyBold, fontSize: 12, color: colors.goldText },
  satirBaslik: { fontFamily: fonts.bodySemi, fontSize: 15, lineHeight: 21, color: colors.ink },
  not: { fontFamily: fonts.body, fontSize: 12, color: colors.muted, textAlign: 'center', textDecorationLine: 'underline' },
});
