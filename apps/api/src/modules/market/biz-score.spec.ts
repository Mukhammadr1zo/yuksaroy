import { describe, expect, it } from 'vitest';
import { businessScore, cleanDetails, cleanPrices, listingCompleteness, medianHours, profileCompleteness } from '@yuksaroy/domain';

// Biznes balli (egasi 2026-12-05): baho 50, to'liqlik 20, javob tezligi 20, tasdiq 10.
describe('businessScore', () => {
  it("hammasi a'lo bo'lsa 100", () => {
    expect(businessScore({ ratingAvg: 5, ratingCount: 10, completeness: 1, replyHours: 0.5, verified: true }).score).toBe(100);
  });
  it("yangi biznes nolga tushmaydi: baho yo'q bo'lsa o'rtacha, javob noma'lum bo'lsa yarim", () => {
    const r = businessScore({ completeness: 0, verified: false });
    expect(r.parts).toEqual({ rating: 31, complete: 0, reply: 10, verified: 0 });
  });
  it("bitta yomon baho yangi biznesni yiqitmaydi, beshta yomon baho yiqitadi", () => {
    const one = businessScore({ ratingAvg: 1, ratingCount: 1, completeness: 0, verified: false }).parts.rating;
    const five = businessScore({ ratingAvg: 1, ratingCount: 5, completeness: 0, verified: false }).parts.rating;
    expect(one).toBeGreaterThan(20);
    expect(five).toBe(0);
  });
  it('sekin javob ball kamaytiradi', () => {
    const fast = businessScore({ completeness: 1, replyHours: 1, verified: false }).parts.reply;
    const slow = businessScore({ completeness: 1, replyHours: 48, verified: false }).parts.reply;
    expect(fast).toBe(20);
    expect(slow).toBe(4);
  });
});

describe('ekspeditor tafsilotlari va narxlar', () => {
  it("ro'yxatdan tashqari qiymat va bo'sh yo'nalish tashlanadi", () => {
    expect(cleanDetails({ countries: ['KZ', 'XX', 'KZ'], cargo: ['COAL', 1], wagonSource: 'ALIEN', routes: [{ from: ' Toshkent ', to: 'Moskva', days: 12 }, { from: '', to: 'a' }, { from: 'a', to: 'b', days: 500 }] }))
      .toEqual({ countries: ['KZ'], cargo: ['COAL'], routes: [{ from: 'Toshkent', to: 'Moskva', days: 12 }, { from: 'a', to: 'b' }] });
  });
  it("narx musbat butun va birligi ro'yxatdan", () => {
    expect(cleanPrices([{ name: 'Vagon topish', priceTiyin: 150_000_000, unit: 'WAGON' }, { name: 'x', priceTiyin: -1, unit: 'WAGON' }, { name: 'y', priceTiyin: 5, unit: 'KG' }]))
      .toEqual([{ name: 'Vagon topish', priceTiyin: 150_000_000, unit: 'WAGON' }]);
  });
  it("ekspeditor to'liqligi davlat, yuk, vagon va yo'nalishni ham so'raydi", () => {
    const base = { serviceType: 'FORWARDER', description: 'x'.repeat(80), regions: ['UZ-TK'], experienceYears: 3, contactPhone: '+998901234567', photos: ['a'], prices: [{ name: 'a', priceTiyin: 1, unit: 'WAGON' as const }] };
    expect(profileCompleteness(base)).toBeCloseTo(0.6);
    expect(profileCompleteness({ ...base, details: { countries: ['KZ'], cargo: ['COAL'], wagonTypes: ['GONDOLA'], routes: [{ from: 'a', to: 'b' }] } })).toBe(1);
    expect(profileCompleteness({ ...base, serviceType: 'DOCS' })).toBe(1);
  });
  it('javob tezligi medianasi soatda', () => {
    expect(medianHours([3_600_000, 7_200_000, 36_000_000])).toBe(2);
    expect(medianHours([])).toBeNull();
  });
});

describe("e'lon to'liqligi", () => {
  it("vagon e'loni: tavsif, surat, narx, telefon va vagon maydonlari", () => {
    const full = { kind: 'WAGON', description: 'x'.repeat(80), photos: ['a', 'b', 'c'], priceTiyin: 100n, contactPhone: '+998901234567', wagonType: 'GONDOLA', capacityT: 69, year: 2015, condition: 'GOOD' };
    expect(listingCompleteness(full)).toBe(1);
    expect(listingCompleteness({ kind: 'WAGON' })).toBe(0);
  });
  it("mashina e'lonida hudud yoki yo'nalish yetadi", () => {
    const base = { kind: 'TRUCK', truckType: 'TENT', tonnage: 20 };
    expect(listingCompleteness({ ...base, serviceRegions: ['UZ-TK'] })).toBeCloseTo(3 / 8);
    expect(listingCompleteness({ ...base, routes: [{ from: 'UZ-TK', to: 'UZ-SA' }] })).toBeCloseTo(3 / 8);
  });
});
