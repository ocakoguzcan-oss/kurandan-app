import { puanAcilis } from '../src/lib/puan';
import { EzanNative } from '../modules/ezan-native';
import React, { useEffect, useState } from 'react';
import { Appearance, Platform, useColorScheme } from 'react-native';
import { Stack, router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import * as Notifications from 'expo-notifications';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFonts } from 'expo-font';
import { Amiri_400Regular, Amiri_700Bold } from '@expo-google-fonts/amiri';
import { Lora_400Regular_Italic, Lora_600SemiBold, Lora_700Bold } from '@expo-google-fonts/lora';
import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
} from '@expo-google-fonts/plus-jakarta-sans';
import { AppProvider, useApp, useNow } from '../src/context/AppContext';
import { getPrayerTimes } from '../src/lib/prayerTimes';
import { TourProvider } from '../src/tour/Tour';
import { colors } from '../src/theme';
import { yanitiIsle } from '../src/lib/bildirimEylem';
import { loadPrefs, usePrefs } from '../src/lib/prefs';
import { deviceLang, initLang, restartApp, t } from '../src/i18n';
import { setHicriDuzelt } from '../src/lib/hijri';
import { setSaat12 } from '../src/lib/tz';

SplashScreen.preventAutoHideAsync().catch(() => {});
const RTL_RELOAD_KEY = 'kurandan.rtlReloadAt';

function useNotificationRouting() {
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const go = async (r: Notifications.NotificationResponse) => {
      // "Sonra hatırlat" / "Kıldım" düğmeleri ekran açmaz
      if (await yanitiIsle(r).catch(() => false)) return;
      const url = r.notification.request.content.data?.url;
      if (typeof url === 'string' && url !== '/') router.push(url as never);
    };
    Notifications.getLastNotificationResponseAsync().then((r) => r && go(r));
    const sub = Notifications.addNotificationResponseReceivedListener((r) => go(r));
    return () => sub.remove();
  }, []);
}

/**
 * Gece modu: renkler (src/theme.ts) açık/koyu çiftidir; burada hangisinin kullanılacağı seçilir.
 * Otomatik: akşam ezanından güneş doğana kadar koyu, gündüz açık (seçili şehrin vakitlerine göre).
 */
function GeceModu() {
  const { place, calc, ready } = useApp();
  const tema = usePrefs().tema ?? 'auto';
  const now = useNow(60000);
  let koyu = tema === 'dark';
  if (tema === 'auto') {
    const v = getPrayerTimes(now, place.lat, place.lng, calc);
    koyu = now.getTime() >= v.aksam.getTime() || now.getTime() < v.gunes.getTime();
  }
  useEffect(() => {
    if (Platform.OS === 'web') return;
    // Kayıtlı şehir yüklenmeden karar verme: yüklenene kadar varsayılan şehir (İstanbul) kullanılıyor.
    // Android'de tema değişince ağaç yeniden kurulur ve şehir yine varsayılana döner; erken karar verilirse
    // akşamı İstanbul'dan önce giren şehirlerde (Erzurum vb.) ekran açık ↔ koyu arasında durmadan gidip gelir.
    if (tema === 'auto' && !ready) return;
    try {
      Appearance.setColorScheme((koyu ? 'dark' : 'light') as Parameters<typeof Appearance.setColorScheme>[0]);
      if (Platform.OS === 'android') EzanNative?.sistemCubugu?.(koyu);
    } catch {
      // eski sürüm
    }
  }, [koyu, ready, tema]);
  return null;
}

export default function RootLayout() {
  const [loaded, error] = useFonts({
    Amiri_400Regular,
    Amiri_700Bold,
    Lora_400Regular_Italic,
    Lora_600SemiBold,
    Lora_700Bold,
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
  });

  useNotificationRouting();

  // Dil, ilk çizimden önce belli olmalı (t() eşzamanlı çalışır).
  const [langReady, setLangReady] = useState(false);
  useEffect(() => {
    loadPrefs().then(async (p) => {
      const needsRestart = initLang(p.lang ?? deviceLang());
      if (needsRestart) {
        // Sağdan sola düzen ancak yeniden başlatınca uygulanır. Döngüye girmemek için
        // son bir dakikada denendiyse tekrar başlatma.
        const last = Number((await AsyncStorage.getItem(RTL_RELOAD_KEY).catch(() => null)) ?? 0);
        if (Date.now() - last > 60000) {
          await AsyncStorage.setItem(RTL_RELOAD_KEY, String(Date.now())).catch(() => {});
          restartApp();
          return;
        }
      }
      setLangReady(true);
    });
  }, []);
  const prefs = usePrefs();
  const lang = prefs.lang ?? deviceLang();
  // Android'de renkler kaynak dosyasından okunur ve geçişte kendiliğinden yenilenmez: görünüm değişince ağaç yeniden kurulur
  const sema = useColorScheme();
  const agacAnahtari = Platform.OS === 'android' ? `${lang}-${sema ?? 'light'}` : lang;


  useEffect(() => {
    if ((loaded || error) && langReady) SplashScreen.hideAsync().catch(() => {});
  }, [loaded, error, langReady]);

  // Nazik puan isteği için açılış sayısı
  useEffect(() => {
    puanAcilis().catch(() => {});
  }, []);

  if ((!loaded && !error) || !langReady) return null;

  // Kişisel ayarlar: hicri gün düzeltmesi ve saat biçimi (çizimden önce uygulanır)
  setHicriDuzelt(prefs.hicriDuzelt ?? 0);
  setSaat12(!!prefs.saat12, t('ÖÖ'), t('ÖS'));

  return (
    <SafeAreaProvider>
      <AppProvider key={agacAnahtari}>
        <StatusBar style="auto" />
        <GeceModu />
        <TourProvider>
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.paper } }}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="dua" />
          <Stack.Screen name="hadis" />
          <Stack.Screen name="cuma" />
          <Stack.Screen name="imsakiye" />
          <Stack.Screen name="konum" options={{ presentation: 'modal' }} />
          <Stack.Screen name="izin" options={{ presentation: 'fullScreenModal' }} />
          <Stack.Screen name="ezan" />
          <Stack.Screen name="namaz-takip" />
          <Stack.Screen name="kaza" />
          <Stack.Screen name="hatim" />
          <Stack.Screen name="camiler" />
          <Stack.Screen name="hicri-takvim" />
          <Stack.Screen name="zekat" />
          <Stack.Screen name="dini-gunler" />
          <Stack.Screen name="kabe-yolu" />
          <Stack.Screen name="dil" options={{ presentation: 'modal' }} />
          <Stack.Screen name="vakit-yontemi" />
          <Stack.Screen name="bildirim-sesi" />
          <Stack.Screen name="hatirlaticilar" />
          <Stack.Screen name="vakit-ayar" />
          <Stack.Screen name="kisisel" />
          <Stack.Screen name="kildin-mi" options={{ presentation: 'modal' }} />
          <Stack.Screen name="kart" />
          <Stack.Screen name="kart-sandigi" />
          <Stack.Screen name="kilit-ekrani" options={{ presentation: 'modal' }} />
        </Stack>
        </TourProvider>
      </AppProvider>
    </SafeAreaProvider>
  );
}
