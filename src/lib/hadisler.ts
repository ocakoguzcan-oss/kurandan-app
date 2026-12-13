// Günün Hadisi. Hadisler HadeethEnc.com'dan (IslamHouse / Islamic Content Service Association) alınır,
// metinlere dokunulmaz ve kaynak her yerde gösterilir. Veri: content/hadis/<dil>.json (scripts/hadis-cek.py üretir).
// Uygulama seçili dilin dosyasını GitHub'dan bir kez indirip saklar; ilk açılışta ve internetsiz
// gömülü küçük kopya (content/hadis/ornek.json) kullanılır.
import { useEffect, useSyncExternalStore } from 'react';
import { load, save } from './storage';
import ornek from '../../content/hadis/ornek.json';
import { getLang, Lang } from '../i18n';

export type Hadis = {
  id: string;
  baslik: string;
  metin: string;
  aciklama?: string;
  faydalar?: string[];
  kaynak: string;
  derece: string;
};
type Dosya = { surum: number; dil: string; hadisler: Hadis[] };

export const HADIS_KAYNAK = 'HadeethEnc.com';
export const HADIS_KAYNAK_URL = 'https://hadeethenc.com';
const URL = (d: string) => `https://raw.githubusercontent.com/ocakoguzcan-oss/kurandan-app/main/content/hadis/${d}.json`;
const KEY = (d: string) => `kurandan.hadis.${d}.v1`;
const YENILE_MS = 7 * 24 * 3600 * 1000;

const gomulu = (ornek as unknown as { hadisler: Record<string, Hadis[]> & { ar_metin: Record<string, string> } }).hadisler;
const listeler: Partial<Record<string, Hadis[]>> = {};
const arapca: Record<string, string> = { ...gomulu.ar_metin };
const yukleniyor = new Set<string>();
const dinleyiciler = new Set<() => void>();
let surum = 0;
const yay = () => {
  surum++;
  dinleyiciler.forEach((l) => l());
};

const gecerli = (x: unknown): x is Dosya =>
  !!x && Array.isArray((x as Dosya).hadisler) && (x as Dosya).hadisler.length > 0 && (x as Dosya).hadisler.every((h) => typeof h.id === 'string' && typeof h.metin === 'string');

async function dilYukle(d: string) {
  if (yukleniyor.has(d)) return;
  yukleniyor.add(d);
  const kayit = await load<{ at: number; data: Dosya } | null>(KEY(d), null);
  if (kayit && gecerli(kayit.data)) {
    listeler[d] = kayit.data.hadisler;
    if (d === 'ar') kayit.data.hadisler.forEach((h) => (arapca[h.id] = h.metin));
    yay();
  }
  if (kayit && Date.now() - kayit.at < YENILE_MS) return;
  try {
    const res = await fetch(`${URL(d)}?t=${Math.floor(Date.now() / YENILE_MS)}`);
    if (!res.ok) return;
    const data = await res.json();
    if (!gecerli(data)) return;
    listeler[d] = data.hadisler;
    if (d === 'ar') data.hadisler.forEach((h) => (arapca[h.id] = h.metin));
    save(KEY(d), { at: Date.now(), data });
    yay();
  } catch {
    // internet yoksa kayıtlı ya da gömülü kopya kullanılır; bir sonraki açılışta yeniden denenir
    yukleniyor.delete(d);
  }
}

function abone(cb: () => void) {
  dinleyiciler.add(cb);
  dilYukle(getLang());
  return () => {
    dinleyiciler.delete(cb);
  };
}

/** Seçili dilin hadis listesi (indirilmemişse gömülü küçük kopya). */
export function useHadisler(): Hadis[] {
  useSyncExternalStore(abone, () => surum);
  const d = getLang();
  return listeler[d] ?? gomulu[d] ?? gomulu.tr;
}

/** Hadisin Arapça metni (ayrıntı ekranı için; gerekirse Arapça dosyayı indirir). */
export function useArapca(id: string | undefined): string | undefined {
  useSyncExternalStore(abone, () => surum);
  useEffect(() => {
    if (id && !arapca[id]) dilYukle('ar');
  }, [id]);
  return id ? arapca[id] : undefined;
}

/** Yılın gününe göre sabit sırayla seçer: aynı gün aynı dildeki herkes aynı hadisi görür. */
export function hadisForDate(d: Date, list: Hadis[]): Hadis {
  const bas = new Date(d.getFullYear(), 0, 0);
  const gun = Math.floor((d.getTime() - bas.getTime()) / 86400000);
  return list[(gun + d.getFullYear() * 3) % list.length];
}

export function hadisById(id: string | undefined, list: Hadis[]): Hadis | undefined {
  return id ? list.find((h) => h.id === id) : undefined;
}

export type { Lang };
