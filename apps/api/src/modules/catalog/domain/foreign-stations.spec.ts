import { describe, expect, it } from 'vitest';
import { searchForeign } from './foreign-stations';

describe('chet el stansiyalari qidiruvi', () => {
  const list = [
    { n: 'Москва', c: null, e: null },
    { n: 'Алматы-1', a: ['Алма-Ата-1'], c: 'KZ', e: null },
    { n: 'Душанбе-II', c: 'TJ', e: '745309' },
    { n: 'Новоалматинская', c: null, e: null },
  ];

  it("kirillcha, lotincha va ESR kodi bo'yicha topadi", () => {
    expect(searchForeign('алмат', 8, list).map((r) => r.n)).toEqual(['Алматы-1', 'Новоалматинская']);
    expect(searchForeign('almat', 8, list)[0]!.n).toBe('Алматы-1');
    expect(searchForeign('7453', 8, list)[0]!.n).toBe('Душанбе-II');
  });

  it("2 belgidan kam bo'lsa bo'sh", () => {
    expect(searchForeign('a', 8, list)).toEqual([]);
  });

  it("haqiqiy faylda asosiy chegara va hamkor stansiyalar bor", () => {
    for (const q of ['Алматы', 'Достык', 'Сарыагаш', 'Туркменабат', 'Душанбе', 'Бишкек', 'Хайратон', 'Урумчи']) {
      expect(searchForeign(q, 8).length, q).toBeGreaterThan(0);
    }
    // O'zbekiston stansiyalari bu ro'yxatda yo'q: ular bazada
    expect(searchForeign('Ташкент', 8).filter((r) => r.n.startsWith('Ташкент'))).toEqual([]);
  });
});
