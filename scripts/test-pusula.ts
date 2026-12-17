// Kıble pusulası mantığı: node --experimental-strip-types scripts/test-pusula.ts
import assert from 'node:assert/strict';
import { gercekYon, kibleFarki, manyetikSapma, pusulaDurumu } from '../src/lib/pusula.ts';

const gun = new Date('2026-12-17T00:00:00Z');
const yakin = (a: number, b: number, pay: number) => assert.ok(Math.abs(a - b) <= pay, `${a} ≠ ${b} (±${pay})`);

// Manyetik sapma: doğu artı, batı eksi
for (const [ad, lat, lng] of [['İstanbul', 41.01, 28.98], ['Ankara', 39.93, 32.86], ['Berlin', 52.52, 13.4], ['New York', 40.71, -74]] as const)
  console.log(`${ad} sapma: ${manyetikSapma(lat, lng, gun).toFixed(1)}°`);
yakin(manyetikSapma(41.01, 28.98, gun), 6, 1.5);
yakin(manyetikSapma(40.71, -74, gun), -12.5, 1.5);

// Gerçek kuzey yoksa manyetik yöne sapma eklenir
assert.equal(gercekYon({ yon: 100, manyetik: 94, hassas: 3 }, 6), 100);
assert.equal(gercekYon({ yon: -1, manyetik: 358, hassas: 3 }, 6), 4);
assert.equal(gercekYon({ yon: -1, manyetik: -1, hassas: 0 }, 6), null);

// En kısa dönüş yönü
assert.equal(kibleFarki(10, 350), 20);
assert.equal(kibleFarki(350, 10), -20);

// iPhone 20°'den fazla yanılırken "iyi" denmez
assert.equal(pusulaDurumu({ yon: 1, hassas: 2 }, 'ios'), 'zayif');
assert.equal(pusulaDurumu({ yon: 1, hassas: 3 }, 'ios'), 'iyi');
assert.equal(pusulaDurumu({ yon: 1, hassas: 3, hata: 25 }, 'ios'), 'zayif');
assert.equal(pusulaDurumu({ yon: 1, hassas: 0, hata: -1 }, 'ios'), 'gecersiz');
assert.equal(pusulaDurumu({ yon: 1, hassas: 3, parazit: true }, 'android'), 'zayif');
assert.equal(pusulaDurumu({ yon: 1, hassas: 2 }, 'android'), 'iyi');
console.log('Pusula testleri geçti');
