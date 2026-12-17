// Kıble pusulası: algılayıcıdan gelen yönü gerçek kuzeye çevirir ve güvenilir olup olmadığına karar verir.
// Ekran "Kıbleye yöneldiniz" demeden önce güvenilirlik şarttır: pusula yanılırken yeşil yanmasın.
import geomagnetism from 'geomagnetism';

export type PusulaOlcumu = {
  /** Gerçek kuzeye göre derece; telefon hesaplayamadıysa -1 */
  yon: number;
  /** Manyetik kuzeye göre derece (yalnız iOS / Expo) */
  manyetik?: number;
  /** Android ölçeğinde hassasiyet: 0 yok, 1 düşük, 2 orta, 3 yüksek */
  hassas: number;
  /** iOS'un bildirdiği hata payı (derece); negatifse ölçüm geçersiz. Eski derlemelerde gelmez. */
  hata?: number;
  /** Android: manyetik alan bu bölgede beklenenden çok farklı (mıknatıslı kılıf, araba, metal) */
  parazit?: boolean;
};

export type PusulaDurumu = 'iyi' | 'zayif' | 'gecersiz';

/** iOS'ta bundan büyük hata payı "düşük hassasiyet" sayılır */
export const HATA_SINIRI = 20;
/** Kıbleye bu kadar derece kala "yöneldiniz" denir */
export const HIZA_SINIRI = 4;

const duzelt = (d: number) => ((d % 360) + 360) % 360;

/** Manyetik sapma (derece, doğu artı): manyetik kuzey ile gerçek kuzey arasındaki fark. Türkiye'de yaklaşık 5–7°. */
export function manyetikSapma(lat: number, lng: number, tarih = new Date()): number {
  try {
    return geomagnetism.model(tarih, { allowOutOfBoundsModel: true }).point([lat, lng]).decl;
  } catch {
    return 0;
  }
}

/** Gerçek kuzeye göre yön. Telefon veremediyse manyetik yöne sapma eklenir; hiçbiri yoksa null. */
export function gercekYon(o: PusulaOlcumu, sapma: number): number | null {
  if (o.yon >= 0) return duzelt(o.yon);
  if (o.manyetik != null && o.manyetik >= 0) return duzelt(o.manyetik + sapma);
  return null;
}

export function pusulaDurumu(o: PusulaOlcumu, os: string): PusulaDurumu {
  if (os === 'ios') {
    if (o.hata != null) return o.hata < 0 || o.hata > 50 ? 'gecersiz' : o.hata > HATA_SINIRI ? 'zayif' : 'iyi';
    // Expo iOS hata payını üç basamağa indirir: 3 → en çok 20°, 2 → 35°, 1 → 50°, 0 → geçersiz
    return o.hassas >= 3 ? 'iyi' : o.hassas >= 1 ? 'zayif' : 'gecersiz';
  }
  return o.hassas >= 2 && !o.parazit ? 'iyi' : 'zayif';
}

/** Kıbleye dönmek için gereken açı: artı = sağa, eksi = sola (-180…180) */
export function kibleFarki(kible: number, yon: number): number {
  return duzelt(kible - yon + 180) - 180;
}
