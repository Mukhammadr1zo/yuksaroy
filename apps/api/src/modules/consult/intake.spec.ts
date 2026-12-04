import { describe, expect, it } from 'vitest';
import { FIELDS, fallbackStep, hello, missing, parseAi, question, quick, summaryOf } from './intake';

describe("konsultatsiya so'rovi: majburiy maydonlar", () => {
  it("egasi so'ragan ma'lumotlar so'raladi: yo'nalish (yuklash va tushirish stansiyasi), yuk, jo'natuvchi va qabul qiluvchi", () => {
    for (const f of ['route', 'cargo', 'parties', 'volume', 'company', 'phone'] as const) expect(FIELDS).toContain(f);
    expect(question('route', 'uz', 'HAMROH')).toContain('Yuklash va tushirish');
  });

  it("qadamlar kam: ism so'ralmaydi, ko'p savolga tayyor tugma bor", () => {
    expect(FIELDS).not.toContain('name' as never);
    const withButtons = FIELDS.filter((f) => quick(f, 'uz', 'HAMROH'));
    expect(withButtons.length).toBeGreaterThanOrEqual(7);
  });

  it("salomlashuv hurmat va minnatdorchilik bilan, ism bo'lsa ism bilan", () => {
    const h = hello('uz', 'HAMROH', 'Avazbek Karimov');
    expect(h).toContain('Assalomu alaykum, hurmatli Avazbek!');
    expect(h).toContain('rahmat');
    expect(hello('ru', 'CONSULT')).toContain('уважаемый клиент');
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
    const b = fallbackStep({ phone: '+998901234567' }, "Angren Ko'mir MChJ, 301234567");
    expect(missing(b)[0]).toBe('route');
  });

  it("maslahat so'rovida xizmatlar o'rniga masala so'raladi", () => {
    expect(question('services', 'uz', 'CONSULT')).toContain('maslahat');
    expect(quick('services', 'uz', 'HAMROH')!.flat()).toContain("Tarif to'lovi va hujjatlar");
  });

  it("xulosa faqat to'ldirilgan maydonlardan, mijoz tilida, ism birinchi", () => {
    expect(summaryOf({ route: 'Angren - Navoiy', name: 'Avazbek' }, 'ru')).toBe('Имя: Avazbek\nМаршрут (погрузка - выгрузка): Angren - Navoiy');
  });
});

describe("AI javobini tekshirish", () => {
  it("JSON dan faqat ma'lum maydonlar olinadi, matn atrofidagi gap tashlanadi", () => {
    const r = parseAi('Mana: {"reply":"Yuk nomi?","brief":{"route":"Almati-1 - Chuqursoy","hack":"x","cargo":""},"category":"WAGON","urgency":"HIGH"}');
    expect(r).toEqual({ reply: 'Yuk nomi?', brief: { route: 'Almati-1 - Chuqursoy' }, category: 'WAGON', urgency: 'HIGH' });
  });

  it("noma'lum toifa va buzuq javob rad etiladi", () => {
    expect(parseAi('{"reply":"ok","brief":{},"category":"SPAM"}')!.category).toBeUndefined();
    expect(parseAi('salom')).toBeNull();
    expect(parseAi('{"reply":""}')).toBeNull();
  });
});

describe("tayyor javob tugmalari", () => {
  it("erkin javobli maydonda tugma yo'q, tanlovli maydonda ikki ustunli qatorlar", async () => {
    const { quick } = await import('./intake');
    expect(quick('company', 'uz', 'HAMROH')).toBeUndefined();
    expect(quick('route', 'uz', 'HAMROH')).toBeUndefined();
    const docs = quick('docs', 'uz', 'HAMROH')!;
    expect(docs.every((row) => row.length <= 2)).toBe(true);
    expect(docs.flat()).toContain('Bilmayman');
    expect(quick('services', 'ru', 'CONSULT')!.flat()).toContain('Таможня');
    expect(quick('services', 'ru', 'HAMROH')!.flat()).toContain('Все');
  });
});
