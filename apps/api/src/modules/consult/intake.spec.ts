import { describe, expect, it } from 'vitest';
import { FIELDS, fallbackStep, missing, parseAi, question, summaryOf } from './intake';

describe("konsultatsiya so'rovi: majburiy maydonlar", () => {
  it("egasi so'ragan maydonlarning hammasi ro'yxatda: yuklash va tushirish stansiyasi, yuk, jo'natuvchi, qabul qiluvchi", () => {
    for (const f of ['from', 'to', 'cargo', 'shipper', 'consignee', 'volume', 'company', 'phone'] as const) expect(FIELDS).toContain(f);
  });

  it("oddiy so'rovnoma: har javob navbatdagi bo'sh maydonga yoziladi, hammasi to'lguncha tugamaydi", () => {
    let b = {};
    for (let i = 0; i < FIELDS.length - 1; i++) {
      b = fallbackStep(b, `javob ${i}`);
      expect(missing(b).length).toBe(FIELDS.length - i - 1);
    }
    b = fallbackStep(b, 'oxirgi');
    expect(missing(b)).toEqual([]);
  });

  it("Telegram orqali ma'lum telefon qayta so'ralmaydi", () => {
    const b = fallbackStep(fallbackStep({ phone: '+998901234567' }, 'Avazbek'), 'Angren Ko\'mir MChJ');
    expect(missing(b)[0]).toBe('from');
  });

  it("maslahat so'rovida xizmatlar o'rniga masala so'raladi", () => {
    expect(question('services', 'uz', 'CONSULT')).toContain('maslahat');
    expect(question('services', 'uz', 'HAMROH')).toContain('tarif');
  });

  it("xulosa faqat to'ldirilgan maydonlardan, mijoz tilida", () => {
    expect(summaryOf({ from: 'Angren', to: 'Navoiy' }, 'ru')).toBe('Станция погрузки: Angren\nСтанция выгрузки: Navoiy');
  });
});

describe("AI javobini tekshirish", () => {
  it("JSON dan faqat ma'lum maydonlar olinadi, matn atrofidagi gap tashlanadi", () => {
    const r = parseAi('Mana: {"reply":"Yuk nomi?","brief":{"from":"Almati-1","hack":"x","to":""},"category":"WAGON","urgency":"HIGH"}');
    expect(r).toEqual({ reply: 'Yuk nomi?', brief: { from: 'Almati-1' }, category: 'WAGON', urgency: 'HIGH' });
  });

  it("noma'lum toifa va buzuq javob rad etiladi", () => {
    expect(parseAi('{"reply":"ok","brief":{},"category":"SPAM"}')!.category).toBeUndefined();
    expect(parseAi('salom')).toBeNull();
    expect(parseAi('{"reply":""}')).toBeNull();
  });
});
