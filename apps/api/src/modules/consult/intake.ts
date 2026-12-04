/**
 * Konsultatsiya va Hamroh so'rovi: bot mijozdan barcha ma'lumotni so'rab oladi (egasi 2026-12-05).
 *
 * Qisqa va iliq (egasining ikkinchi so'rovi): ism Telegram'dan olinadi, yo'nalish bitta savol, jo'natuvchi
 * va qabul qiluvchi bitta savol, ko'p savolga tayyor javob tugmasi bor. Majburiy ro'yxat shu yerda: AI suhbat
 * qilsa ham, ishlamasa ham (oddiy so'rovnoma) bot hammasiga javob olmaguncha so'rovni yopmaydi.
 * Sof funksiyalar: baza va tarmoq yo'q, test qilinadi.
 */

export type Lang = 'uz' | 'ru' | 'en';
export type Kind = 'CONSULT' | 'HAMROH';
export type Brief = Record<string, string>;

/**
 * So'rash tartibi. phone Telegram orqali ma'lum bo'lsa so'ralmaydi. Ism (name) so'ralmaydi: Telegram'dan
 * olinadi va faqat xulosaga yoziladi. route = yuklash va tushirish stansiyasi, parties = jo'natuvchi va qabul qiluvchi.
 */
export const FIELDS = ['company', 'phone', 'route', 'cargo', 'volume', 'parties', 'timing', 'services', 'docs', 'problem'] as const;
export type Field = (typeof FIELDS)[number];
type Shown = Field | 'name';
const SHOWN: readonly Shown[] = ['name', ...FIELDS];

export const LABEL: Record<Lang, Record<Shown, string>> = {
  uz: {
    name: 'Ism', company: 'Korxona, STIR', phone: 'Telefon', route: "Yo'nalish (yuklash - tushirish)", cargo: 'Yuk', volume: 'Hajm',
    parties: "Jo'natuvchi va qabul qiluvchi", timing: 'Muddat', services: 'Kerakli xizmatlar', docs: 'Hujjatlar', problem: 'Muammo',
  },
  ru: {
    name: 'Имя', company: 'Компания, ИНН', phone: 'Телефон', route: 'Маршрут (погрузка - выгрузка)', cargo: 'Груз', volume: 'Объем',
    parties: 'Отправитель и получатель', timing: 'Сроки', services: 'Нужные услуги', docs: 'Документы', problem: 'Проблема',
  },
  en: {
    name: 'Name', company: 'Company, tax ID', phone: 'Phone', route: 'Route (loading - unloading)', cargo: 'Cargo', volume: 'Volume',
    parties: 'Shipper and consignee', timing: 'Timing', services: 'Services needed', docs: 'Documents', problem: 'Problem',
  },
};

const Q: Record<Lang, Record<Field, string>> = {
  uz: {
    company: "Qaysi korxona nomidan murojaat qilyapsiz? Nomi va STIR raqamini yozing.",
    phone: "Mutaxassisimiz siz bilan bog'lanishi uchun telefon raqamingizni yozing.",
    route: "Yuk qayerdan qayerga boradi? Yuklash va tushirish stansiyasini yozing, masalan: Angren - Navoiy.",
    cargo: "Qanday yuk? Pastdagi tugmadan tanlang yoki yozing.",
    volume: "Taxminan necha vagon?",
    parties: "Yukni kim jo'natadi va kim qabul qiladi?",
    timing: 'Qachon yuklash kerak?',
    services: 'Sizga nimalar kerak?',
    docs: 'Hujjatlar qay holatda?',
    problem: "Hozir eng katta qiyinchilik nimada?",
  },
  ru: {
    company: 'От имени какой компании обращаетесь? Напишите название и ИНН.',
    phone: 'Напишите номер телефона, чтобы специалист мог с вами связаться.',
    route: 'Откуда и куда идет груз? Напишите станции погрузки и выгрузки, например: Ангрен - Навои.',
    cargo: 'Какой груз? Выберите кнопкой ниже или напишите.',
    volume: 'Примерно сколько вагонов?',
    parties: 'Кто отправляет и кто получает груз?',
    timing: 'Когда нужна погрузка?',
    services: 'Что вам нужно?',
    docs: 'В каком состоянии документы?',
    problem: 'В чем сейчас главная сложность?',
  },
  en: {
    company: 'Which company are you contacting us for? Write the name and tax ID.',
    phone: 'Please write your phone number so our specialist can reach you.',
    route: 'Where does the cargo go from and to? Write the loading and unloading stations, e.g. Angren - Navoi.',
    cargo: 'What cargo? Pick a button below or type it.',
    volume: 'Roughly how many wagons?',
    parties: 'Who ships the cargo and who receives it?',
    timing: 'When do you need loading?',
    services: 'What do you need?',
    docs: 'What is the status of the documents?',
    problem: 'What is the main difficulty right now?',
  },
};

/** Maslahat so'rovida "xizmatlar" o'rniga "qanday masalada" so'raladi. */
const Q_CONSULT_SERVICES: Record<Lang, string> = {
  uz: 'Qaysi masalada maslahat kerak?',
  ru: 'По какому вопросу нужна консультация?',
  en: 'What do you need advice on?',
};

/**
 * Tayyor javoblar: savol ostida klaviatura tugmalari. Bosilsa oddiy matn bo'lib ketadi, mijoz xohlasa o'zi
 * yozadi. Erkin javob kerak bo'lgan savollarda (korxona, telefon, yo'nalish) tugma yo'q.
 */
const QUICK: Record<Lang, Partial<Record<Field, string[]>> & { servicesConsult: string[] }> = {
  uz: {
    cargo: ["Ko'mir", "Bug'doy", 'Sement', 'Neft mahsulotlari', 'Metall', 'Konteyner'],
    volume: ['1-5 vagon', '5-20 vagon', "20 vagondan ko'p", 'Bilmayman'],
    parties: ["O'zimiz jo'natamiz va o'zimiz qabul qilamiz", "Jo'natuvchi yoki qabul qiluvchi boshqa korxona"],
    timing: ['Shu hafta', 'Shu oy ichida', 'Har oy muntazam', 'Hali aniq emas'],
    services: ['Hammasi', 'Vagon topish', 'Yuklash va tushirish', "Tarif to'lovi va hujjatlar"],
    servicesConsult: ['Tarif', 'Vagon topish', 'Bojxona', 'Hujjatlar', 'Marshrut'],
    docs: ['Hammasi tayyor', 'Qisman tayyor', "Hech biri yo'q", 'Bilmayman'],
    problem: ['Vagon topolmayapman', 'Tarif qimmat', 'Vagon kechikyapti', 'Bojxonada turib qoldi', 'Muammo yo\'q, hisob-kitob kerak'],
  },
  ru: {
    cargo: ['Уголь', 'Пшеница', 'Цемент', 'Нефтепродукты', 'Металл', 'Контейнер'],
    volume: ['1-5 вагонов', '5-20 вагонов', 'Больше 20 вагонов', 'Не знаю'],
    parties: ['Отправляем и получаем сами', 'Отправитель или получатель другая компания'],
    timing: ['На этой неделе', 'В этом месяце', 'Каждый месяц', 'Пока неизвестно'],
    services: ['Все', 'Найти вагоны', 'Погрузка и выгрузка', 'Оплата тарифа и документы'],
    servicesConsult: ['Тариф', 'Поиск вагонов', 'Таможня', 'Документы', 'Маршрут'],
    docs: ['Все готово', 'Частично готово', 'Ничего нет', 'Не знаю'],
    problem: ['Не могу найти вагоны', 'Дорогой тариф', 'Вагон задерживается', 'Застряли на таможне', 'Проблемы нет, нужен расчет'],
  },
  en: {
    cargo: ['Coal', 'Wheat', 'Cement', 'Oil products', 'Metal', 'Container'],
    volume: ['1-5 wagons', '5-20 wagons', 'More than 20 wagons', 'Not sure'],
    parties: ['We ship and receive ourselves', 'Shipper or consignee is another company'],
    timing: ['This week', 'This month', 'Every month', 'Not decided yet'],
    services: ['Everything', 'Find wagons', 'Loading and unloading', 'Tariff payment and documents'],
    servicesConsult: ['Tariff', 'Finding wagons', 'Customs', 'Documents', 'Route'],
    docs: ['All ready', 'Partly ready', 'None yet', 'Not sure'],
    problem: ['Cannot find wagons', 'Tariff is high', 'Wagon is delayed', 'Stuck at customs', 'No problem, need an estimate'],
  },
};

/** Maydon uchun tayyor javoblar: uzun matnlar bitta, qisqalari ikkita qatorda; bo'lmasa undefined. */
export function quick(f: Field | undefined, lang: Lang, kind: Kind): string[][] | undefined {
  if (!f) return undefined;
  const list = f === 'services' && kind === 'CONSULT' ? QUICK[lang].servicesConsult : QUICK[lang][f];
  if (!list?.length) return undefined;
  if (list.some((x) => x.length > 24)) return list.map((x) => [x]);
  const rows: string[][] = [];
  for (let i = 0; i < list.length; i += 2) rows.push(list.slice(i, i + 2));
  return rows;
}

export const question = (f: Field, lang: Lang, kind: Kind): string => (f === 'services' && kind === 'CONSULT' ? Q_CONSULT_SERVICES[lang] : Q[lang][f]);

/** Hali javob olinmagan maydonlar, so'rash tartibida. */
export const missing = (b: Brief): Field[] => FIELDS.filter((f) => !(b[f] ?? '').trim());

/** Mijozga ko'rsatiladigan va adminga ketadigan xulosa: "Yorliq: qiymat" qatorlari (ism Telegram'dan). */
export const summaryOf = (b: Brief, lang: Lang): string =>
  SHOWN.filter((f) => (b[f] ?? '').trim()).map((f) => `${LABEL[lang][f]}: ${b[f]!.trim().slice(0, 300)}`).join('\n');

/** Salomlashuv: mijozga hurmat va minnatdorchilik, keyin qisqa yo'l-yo'riq (egasi 2026-12-05). */
export function hello(lang: Lang, kind: Kind, name?: string | null): string {
  const n = name?.trim().split(/\s+/)[0];
  const H = {
    uz: {
      hi: n ? `Assalomu alaykum, hurmatli ${n}!` : 'Assalomu alaykum, hurmatli mijoz!',
      thanks: "YukSaroy'ni tanlaganingiz va bizga ishonch bildirganingiz uchun rahmat.",
      CONSULT: "Mutaxassisimiz sizga aniq va foydali maslahat berishi uchun bir nechta qisqa savol beraman.",
      HAMROH: "«YukSaroy Hamroh»da siz faqat yukni topshirasiz: vagon, yuklash, tarif, hujjat va tushirishni tajribali jamoamiz olib boradi. Hisob-kitob uchun bir nechta qisqa savol beraman.",
      easy: "Ko'p savolga pastdagi tugmani bosib javob berasiz, 1-2 daqiqa oladi.",
    },
    ru: {
      hi: n ? `Здравствуйте, уважаемый(ая) ${n}!` : 'Здравствуйте, уважаемый клиент!',
      thanks: 'Спасибо, что выбрали YukSaroy и доверяете нам.',
      CONSULT: 'Чтобы специалист дал точный и полезный совет, задам несколько коротких вопросов.',
      HAMROH: 'В «YukSaroy Hamroh» вы только передаете груз: вагоны, погрузку, тариф, документы и выгрузку ведет наша опытная команда. Для расчета задам несколько коротких вопросов.',
      easy: 'На большинство вопросов достаточно нажать кнопку ниже, это 1-2 минуты.',
    },
    en: {
      hi: n ? `Hello, dear ${n}!` : 'Hello, dear client!',
      thanks: 'Thank you for choosing YukSaroy and trusting us.',
      CONSULT: 'So our specialist can give you precise, useful advice, I will ask a few short questions.',
      HAMROH: 'With "YukSaroy Hamroh" you only hand over the cargo: our experienced team handles wagons, loading, tariff, documents and unloading. I will ask a few short questions for the estimate.',
      easy: 'Most questions take one tap on a button below, about 1-2 minutes.',
    },
  }[lang];
  return `${H.hi}\n${H.thanks}\n\n${H[kind]} ${H.easy}`;
}

export const T: Record<Lang, {
  confirm: string; ok: string; edit: string; editAsk: string; sent: (no: string) => string;
  accepted: (no: string) => string; rejected: (no: string) => string; done: (no: string) => string; rate: string; thanks: string;
  price: (no: string, som: string) => string; agree: string; talk: string; agreed: (no: string) => string; fromExpert: (no: string) => string;
  cancelled: string; busy: string;
}> = {
  uz: {
    confirm: "Rahmat! Mana yozib olganlarim. Hammasi to'g'rimi?", ok: "Ha, to'g'ri", edit: 'Tuzatish', editAsk: "Albatta. Nimani tuzatamiz? Yozing.",
    sent: (no) => `Rahmat! So'rovingiz ${no} raqami bilan mutaxassisimizga yetkazildi. Javob shu chatga keladi, qo'shimcha savol bo'lsa shu yerga yozavering.`,
    accepted: (no) => `${no}: mutaxassisimiz so'rovingizni ishga oldi.`, rejected: (no) => `${no}: kechirasiz, bu so'rov bo'yicha hozir yordam bera olmaymiz. Boshqa savol bo'lsa /konsult deb yozing, mamnuniyat bilan yordam beramiz.`,
    done: (no) => `${no}: ish yakunlandi. Bizni tanlaganingiz uchun rahmat! Xizmatimizni baholang:`, rate: 'Baho', thanks: 'Rahmat! Fikringiz xizmatimizni yaxshilashga yordam beradi.',
    price: (no, som) => `${no}: mutaxassisimiz taklifi ${som}. Rozimisiz?`, agree: 'Roziman', talk: 'Kelishamiz', agreed: (no) => `${no}: narx kelishildi, ishni boshlaymiz. Rahmat!`,
    fromExpert: (no) => `Mutaxassis (${no}):`, cancelled: "So'rov bekor qilindi. Kerak bo'lsa istalgan payt /hamroh yoki /konsult deb yozing.", busy: "Kechirasiz, hozir javob bera olmadim. Bir daqiqadan keyin qayta yozing.",
  },
  ru: {
    confirm: 'Спасибо! Вот что я записал. Все верно?', ok: 'Да, верно', edit: 'Исправить', editAsk: 'Конечно. Что исправить? Напишите.',
    sent: (no) => `Спасибо! Заявка ${no} передана специалисту. Ответ придет в этот чат, дополнительные вопросы можно писать сюда.`,
    accepted: (no) => `${no}: специалист взял заявку в работу.`, rejected: (no) => `${no}: извините, сейчас не можем помочь с этой заявкой. Если есть другой вопрос, напишите /konsult, с радостью поможем.`,
    done: (no) => `${no}: работа завершена. Спасибо, что выбрали нас! Оцените, пожалуйста:`, rate: 'Оценка', thanks: 'Спасибо! Ваше мнение помогает нам стать лучше.',
    price: (no, som) => `${no}: предложение специалиста ${som}. Согласны?`, agree: 'Согласен', talk: 'Обсудить', agreed: (no) => `${no}: цена согласована, начинаем работу. Спасибо!`,
    fromExpert: (no) => `Специалист (${no}):`, cancelled: 'Заявка отменена. Если понадобится, напишите /hamroh или /konsult в любое время.', busy: 'Извините, сейчас не получилось ответить. Напишите через минуту.',
  },
  en: {
    confirm: 'Thank you! Here is what I noted. Is everything correct?', ok: 'Yes, correct', edit: 'Edit', editAsk: 'Of course. What should we correct? Write it.',
    sent: (no) => `Thank you! Request ${no} is with our specialist. The reply will come to this chat, feel free to add questions here.`,
    accepted: (no) => `${no}: our specialist has taken your request.`, rejected: (no) => `${no}: sorry, we cannot help with this request right now. For another question write /konsult, we will be glad to help.`,
    done: (no) => `${no}: the work is complete. Thank you for choosing us! Please rate us:`, rate: 'Rating', thanks: 'Thank you! Your feedback helps us improve.',
    price: (no, som) => `${no}: specialist offer ${som}. Do you agree?`, agree: 'Agree', talk: 'Discuss', agreed: (no) => `${no}: price agreed, we start the work. Thank you!`,
    fromExpert: (no) => `Specialist (${no}):`, cancelled: 'Request cancelled. Write /hamroh or /konsult any time you need us.', busy: 'Sorry, I could not answer right now. Please write again in a minute.',
  },
};

/** Oddiy so'rovnoma qadami (AI yo'q yoki yiqildi): mijoz javobi navbatdagi bo'sh maydonga yoziladi. */
export function fallbackStep(b: Brief, answer: string): Brief {
  const next = missing(b)[0];
  return next ? { ...b, [next]: answer.trim().slice(0, 500) } : b;
}

export const CATEGORIES = ['WAGON', 'TARIFF', 'CUSTOMS', 'DOCS', 'LOADING', 'FULL_SERVICE', 'COMPLAINT', 'OTHER'] as const;
export const URGENCIES = ['LOW', 'NORMAL', 'HIGH'] as const;

/** AI ko'rsatmasi: maydonlar, til, ohang va qat'iy JSON javob. O'zgarmas qism keshlanadi. */
export function systemPrompt(lang: Lang, kind: Kind): string {
  const langName = { uz: 'Uzbek (Latin script)', ru: 'Russian', en: 'English' }[lang];
  return [
    'You are the intake assistant of YukSaroy, a rail freight marketplace in Uzbekistan. You talk to a client in Telegram.',
    kind === 'HAMROH'
      ? 'The client wants "Hamroh": YukSaroy organises the whole rail shipment (wagons, loading, unloading, tariff payment, documents, storage, truck delivery).'
      : 'The client wants a paid expert consultation about a rail freight question.',
    'Collect ALL of these fields so a human specialist can work without calling back:',
    ...FIELDS.map((f) => `- ${f}: ${question(f, 'en', kind)}`),
    `Write in ${langName}. Tone: warm, respectful and professional, like a good account manager. Thank the client briefly when it fits, never flatter or repeat greetings.`,
    'Each message asks about exactly ONE field: the first missing field in the order above. Keep it to one or two short sentences. The app shows answer buttons for that field below your message, so do not list options yourself.',
    'If the client says the shipper or consignee is another company, ask for those company names before moving on. Route must contain both the loading and unloading station.',
    'Extract every answer the client gives, including answers to later fields. If the client says they do not know, store exactly that. Never re-ask a filled field.',
    'Never give advice, prices, tariffs, deadlines or promises yourself: a specialist will answer after the intake.',
    'Reply with ONE JSON object and nothing else:',
    '{"reply": string, "brief": {field: value, ...only filled fields}, "category": one of ' + CATEGORIES.join('|') + ', "urgency": one of ' + URGENCIES.join('|') + '}',
  ].join('\n');
}

/** AI javobini tekshiradi: faqat ma'lum maydonlar, matn, uzunlik chegarasi. Buzuq javob null. */
export function parseAi(raw: string): { reply: string; brief: Brief; category?: string; urgency?: string } | null {
  const m = raw.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try {
    const o = JSON.parse(m[0]) as { reply?: unknown; brief?: unknown; category?: unknown; urgency?: unknown };
    if (typeof o.reply !== 'string' || !o.reply.trim()) return null;
    const brief: Brief = {};
    if (o.brief && typeof o.brief === 'object') {
      for (const f of FIELDS) {
        const v = (o.brief as Record<string, unknown>)[f];
        if (typeof v === 'string' && v.trim()) brief[f] = v.trim().slice(0, 500);
      }
    }
    return {
      reply: o.reply.trim().slice(0, 1500), brief,
      category: typeof o.category === 'string' && (CATEGORIES as readonly string[]).includes(o.category) ? o.category : undefined,
      urgency: typeof o.urgency === 'string' && (URGENCIES as readonly string[]).includes(o.urgency) ? o.urgency : undefined,
    };
  } catch { return null; }
}
