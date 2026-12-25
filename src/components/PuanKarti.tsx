// Nazik puan kartı (ana sayfa ve kıble ekranı). Ne zaman görüneceğine src/lib/puan.ts karar verir.
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { Button, Card } from './ui';
import { colors, fonts } from '../theme';
import { puanEvet, puanHayir, puanSonra } from '../lib/puan';
import { t } from '../i18n';

export function PuanKarti() {
  return (
    <Card style={{ gap: 12 }}>
      <View style={st.ust}>
        <Text style={st.baslik}>{t('Kurandan.ai işine yarıyor mu? 🤲')}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Kapat')} onPress={puanSonra} hitSlop={12}>
          <Text style={st.soluk}>✕</Text>
        </Pressable>
      </View>
      <Text style={st.soluk}>{t('Birkaç saniyelik bir puan ve yorum, uygulamayı başkalarının da bulmasını sağlar.')}</Text>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}><Button label={t('Evet, beğendim')} onPress={puanEvet} /></View>
        <View style={{ flex: 1 }}><Button variant="secondary" label={t('Pek değil')} onPress={puanHayir} /></View>
      </View>
    </Card>
  );
}

const st = StyleSheet.create({
  ust: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  baslik: { fontFamily: fonts.bodySemi, fontSize: 13, lineHeight: 18, color: colors.goldText, flex: 1 },
  soluk: { fontFamily: fonts.body, fontSize: 12, color: colors.muted },
});
