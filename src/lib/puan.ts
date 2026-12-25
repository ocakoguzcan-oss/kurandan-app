// Nazik puan isteği. Kullanıcıyı zorlamadan, memnun olduğu bir dönemde bir kez sorar:
//  - ilk kurulumdan en az 3 gün geçmiş, en az 5 açılış ve en az 3 "olumlu an" (kart açma, namaz işaretleme) olmuş olmalı,
//  - en fazla 3 kez ve iki gösterim arasında en az 60 gün,
//  - "Evet" diyen bir daha hiç görmez (Apple/Google'ın kendi puan penceresi açılır),
//  - "Pek değil" diyen destek sayfasına yönlendirilir (mağazaya değil).
import { useSyncExternalStore } from 'react';
import { Linking, Platform } from 'react-native';
import { load, save } from './storage';

type Durum = { ilk: number; acilis: number; olumlu: number; son: number; gosterim: number; bitti: boolean };
const KEY = 'kurandan.puan.v1';
const GUN = 86400000;
const ilkDurum = (): Durum => ({ ilk: Date.now(), acilis: 0, olumlu: 0, son: 0, gosterim: 0, bitti: false });

let durum: Durum | null = null;
const dinleyiciler = new Set<() => void>();
const yay = () => dinleyiciler.forEach((l) => l());
const yaz = (d: Durum) => {
  durum = d;
  save(KEY, d);
  yay();
};

/** Uygulama açılışında bir kez çağrılır. */
export async function puanAcilis() {
  const d = (await load<Durum | null>(KEY, null)) ?? ilkDurum();
  yaz({ ...d, acilis: d.acilis + 1 });
}

/** Kullanıcının uygulamadan fayda gördüğü anlar (kart açma, namaz işaretleme). */
export function puanOlumlu() {
  if (!durum || durum.bitti) return;
  yaz({ ...durum, olumlu: durum.olumlu + 1 });
}

function uygunMu(d: Durum | null): boolean {
  if (!d || d.bitti || Platform.OS === 'web') return false;
  const simdi = Date.now();
  return simdi - d.ilk >= 3 * GUN && d.acilis >= 5 && d.olumlu >= 3 && d.gosterim < 3 && simdi - d.son >= 60 * GUN;
}

/** Ana sayfadaki puan kartı gösterilsin mi */
export function usePuanSor(): boolean {
  return useSyncExternalStore(
    (cb) => {
      dinleyiciler.add(cb);
      return () => dinleyiciler.delete(cb);
    },
    () => uygunMu(durum),
  );
}

const gosterildi = (bitti = false) => durum && yaz({ ...durum, son: Date.now(), gosterim: durum.gosterim + 1, bitti: durum.bitti || bitti });

/** "Evet, beğendim": mağazanın kendi puan penceresi (yoksa mağaza sayfası). */
export async function puanEvet() {
  gosterildi(true);
  try {
    const SR = await import('expo-store-review');
    if (await SR.hasAction()) {
      await SR.requestReview();
      return;
    }
    const url = SR.storeUrl();
    if (url) Linking.openURL(url);
  } catch {
    // eski derlemelerde modül yok: sessizce geç
  }
}

/** "Pek değil": şikâyeti mağazaya değil bize iletsin */
export function puanHayir() {
  gosterildi();
  Linking.openURL('https://ocakoguzcan-oss.github.io/kurandan-app/destek.html').catch(() => {});
}

/** Kartı kapattı: 60 gün sonra en fazla bir-iki kez daha */
export function puanSonra() {
  gosterildi();
}
