/**
 * Konsultatsiya va Hamroh so'rovi: bot mijozdan barcha ma'lumotni so'rab oladi (egasi 2026-12-05).
 *
 * Majburiy maydonlar ro'yxati shu yerda: AI suhbat qilsa ham, ishlamasa ham (oddiy so'rovnoma) bot
 * hammasiga javob olmaguncha so'rovni yopmaydi. Mijoz "bilmayman" desa ham javob hisoblanadi.
 * Sof funksiyalar: baza va tarmoq yo'q, test qilinadi.
 */

export type Lang = 'uz' | 'ru' | 'en';
export type Kind = 'CONSULT' | 'HAMROH';
export type Brief = Record<string, string>;

/** Tartib = so'rash tartibi. phone Telegram orqali ma'lum bo'lsa so'ralmaydi. */
export const FIELDS = ['name', 'company', 'phone', 'from', 'to', 'cargo', 'volume', 'shipper', 'consignee', 'timing', 'services', 'docs', 'problem'] as const;
export type Field = (typeof FIELDS)[number];

export const LABEL: Record<Lang, Record<Field, string>> = {
  uz: {
    name: 'Ism', company: 'Korxona, STIR', phone: 'Telefon', from: 'Yuklash stansiyasi', to: 'Tushirish stansiyasi', cargo: 'Yuk',
    volume: 'Hajm, vagon', shipper: "Jo'natuvchi", consignee: 'Qabul qiluvchi', timing: 'Muddat', services: 'Kerakli xizmatlar', docs: 'Hujjatlar', problem: 'Muammo',
  },
  ru: {
    name: 'Имя', company: 'Компания, ИНН', phone: 'Телефон', from: 'Станция погрузки', to: 'Станция выгрузки', cargo: 'Груз',
    volume: 'Объем, вагоны', shipper: 'Грузоотправитель', consignee: 'Грузополучатель', timing: 'Сроки', services: 'Нужные услуги', docs: 'Документы', problem: 'Проблема',
  },
  en: {
    name: 'Name', company: 'Company, tax ID', phone: 'Phone', from: 'Loading station', to: 'Unloading station', cargo: 'Cargo',
    volume: 'Volume, wagons', shipper: 'Shipper', consignee: 'Consignee', timing: 'Timing', services: 'Services needed', docs: 'Documents', problem: 'Problem',
  },
};

const Q: Record<Lang, Record<Field, string>> = {
  uz: {
    name: 'Ismingiz va lavozimingiz?',
    company: "Qaysi korxona nomidan murojaat qilyapsiz? Nomi va STIR raqami.",
    phone: "Siz bilan bog'lanish uchun telefon raqamingiz?",
    from: 'Yuklash stansiyasi qaysi? Stansiya va davlat.',
    to: 'Tushirish (manzil) stansiyasi qaysi?',
    cargo: "Yuk nomi va qadoqlanishi? ETSNG kodi bo'lsa yozing.",
    volume: "Hajmi: necha tonna, nechta vagon va qaysi turdagi vagon (yarim vagon, yopiq, sisterna, platforma, xopper)?",
    shipper: "Yukni kim jo'natadi? Jo'natuvchi korxona nomi.",
    consignee: 'Yukni kim qabul qiladi? Qabul qiluvchi korxona nomi va shahri.',
    timing: "Qachon yuklash kerak? Bir martalikmi yoki muntazam (oyiga necha vagon)?",
    services: "Qaysi ishlar kerak: vagon topish, yuklash, tushirish, tarif to'lovi, hujjatlar, saqlash, avtoda yetkazish? Hammasi kerak bo'lsa \"hammasi\" deb yozing.",
    docs: 'Qaysi hujjatlar tayyor: shartnoma, sertifikat, GU-12 arizasi? Bilmasangiz "bilmayman" deb yozing.',
    problem: "Hozir eng katta muammo nima va qanchalik shoshilinch?",
  },
  ru: {
    name: 'Ваше имя и должность?',
    company: 'От имени какой компании обращаетесь? Название и ИНН.',
    phone: 'Ваш номер телефона для связи?',
    from: 'Станция погрузки? Станция и страна.',
    to: 'Станция выгрузки (назначения)?',
    cargo: 'Наименование груза и упаковка? Если знаете код ЕТСНГ, укажите.',
    volume: 'Объем: сколько тонн, сколько вагонов и какой тип (полувагон, крытый, цистерна, платформа, хоппер)?',
    shipper: 'Кто отправляет груз? Название грузоотправителя.',
    consignee: 'Кто получает груз? Название грузополучателя и город.',
    timing: 'Когда нужна погрузка? Разово или регулярно (сколько вагонов в месяц)?',
    services: 'Что нужно сделать: найти вагоны, погрузка, выгрузка, оплата тарифа, документы, хранение, автодоставка? Если все, напишите "все".',
    docs: 'Какие документы готовы: договор, сертификат, заявка ГУ-12? Если не знаете, напишите "не знаю".',
    problem: 'В чем сейчас главная проблема и насколько срочно?',
  },
  en: {
    name: 'Your name and position?',
    company: 'Which company are you contacting us for? Name and tax ID.',
    phone: 'Your phone number so we can reach you?',
    from: 'Loading station? Station and country.',
    to: 'Unloading (destination) station?',
    cargo: 'Cargo name and packaging? Add the ETSNG code if you know it.',
    volume: 'Volume: how many tonnes, how many wagons and which type (gondola, covered, tank, flat, hopper)?',
    shipper: 'Who ships the cargo? Shipper company name.',
    consignee: 'Who receives the cargo? Consignee company and city.',
    timing: 'When do you need loading? One-off or regular (wagons per month)?',
    services: 'What should we do: find wagons, loading, unloading, tariff payment, documents, storage, truck delivery? If everything, write "all".',
    docs: 'Which documents are ready: contract, certificate, GU-12 request? If unsure, write "not sure".',
    problem: 'What is the main problem right now and how urgent is it?',
  },
};

/** Maslahat so'rovida "xizmatlar" o'rniga "qanday masalada" so'raladi. */
const Q_CONSULT_SERVICES: Record<Lang, string> = {
  uz: 'Qanday masalada maslahat kerak: tarif, vagon topish, bojxona, hujjatlar, marshrut yoki boshqa?',
  ru: 'По какому вопросу нужна консультация: тариф, поиск вагонов, таможня, документы, маршрут или другое?',
  en: 'What do you need advice on: tariff, finding wagons, customs, documents, route or something else?',
};

/**
 * Tayyor javoblar (egasi 2026-12-05): savol ostida klaviatura tugmalari. Bosilsa oddiy matn bo'lib ketadi, mijoz
 * xohlasa o'zi yozadi. Erkin javob kerak bo'lgan maydonlarda (ism, korxona, stansiyalar) tugma yo'q.
 */
const QUICK: Record<Lang, Partial<Record<Field, string[]>> & { servicesConsult: string[] }> = {
  uz: {
    cargo: ["Ko'mir", "Bug'doy", 'Sement', 'Neft mahsulotlari', 'Metall', 'Konteyner'],
    volume: ['1-5 vagon', '5-20 vagon', "20 vagondan ko'p", 'Bilmayman'],
    shipper: ["O'zimiz (yuqoridagi korxona)"],
    consignee: ["O'zimiz (yuqoridagi korxona)", 'Hali aniq emas'],
    timing: ['Shu hafta', 'Shu oy ichida', 'Har oy muntazam', 'Hali aniq emas'],
    services: ['Hammasi', 'Vagon topish', 'Yuklash va tushirish', "Tarif to'lovi va hujjatlar"],
    servicesConsult: ['Tarif', 'Vagon topish', 'Bojxona', 'Hujjatlar', 'Marshrut'],
    docs: ['Hammasi tayyor', 'Qisman tayyor', "Hech biri yo'q", 'Bilmayman'],
    problem: ['Vagon topolmayapman', 'Tarif qimmat', 'Vagon kechikyapti', 'Bojxonada turib qoldi', 'Shoshilinch emas'],
  },
  ru: {
    cargo: ['Уголь', 'Пшеница', 'Цемент', 'Нефтепродукты', 'Металл', 'Контейнер'],
    volume: ['1-5 вагонов', '5-20 вагонов', 'Больше 20 вагонов', 'Не знаю'],
    shipper: ['Мы сами (компания выше)'],
    consignee: ['Мы сами (компания выше)', 'Пока неизвестно'],
    timing: ['На этой неделе', 'В этом месяце', 'Каждый месяц', 'Пока неизвестно'],
    services: ['Все', 'Найти вагоны', 'Погрузка и выгрузка', 'Оплата тарифа и документы'],
    servicesConsult: ['Тариф', 'Поиск вагонов', 'Таможня', 'Документы', 'Маршрут'],
    docs: ['Все готово', 'Частично готово', 'Ничего нет', 'Не знаю'],
    problem: ['Не могу найти вагоны', 'Дорогой тариф', 'Вагон задерживается', 'Застряли на таможне', 'Не срочно'],
  },
  en: {
    cargo: ['Coal', 'Wheat', 'Cement', 'Oil products', 'Metal', 'Container'],
    volume: ['1-5 wagons', '5-20 wagons', 'More than 20 wagons', 'Not sure'],
    shipper: ['Us (the company above)'],
    consignee: ['Us (the company above)', 'Not decided yet'],
    timing: ['This week', 'This month', 'Every month', 'Not decided yet'],
    services: ['Everything', 'Find wagons', 'Loading and unloading', 'Tariff payment and documents'],
    servicesConsult: ['Tariff', 'Finding wagons', 'Customs', 'Documents', 'Route'],
    docs: ['All ready', 'Partly ready', 'None yet', 'Not sure'],
    problem: ['Cannot find wagons', 'Tariff is high', 'Wagon is delayed', 'Stuck at customs', 'Not urgent'],
  },
};

/** Maydon uchun tayyor javoblar ikki ustunli qatorlarda; bo'lmasa undefined. */
export function quick(f: Field | undefined, lang: Lang, kind: Kind): string[][] | undefined {
  if (!f) return undefined;
  const list = f === 'services' && kind === 'CONSULT' ? QUICK[lang].servicesConsult : QUICK[lang][f];
  if (!list?.length) return undefined;
  const rows: string[][] = [];
  for (let i = 0; i < list.length; i += 2) rows.push(list.slice(i, i + 2));
  return rows;
}

export const question = (f: Field, lang: Lang, kind: Kind): string => (f === 'services' && kind === 'CONSULT' ? Q_CONSULT_SERVICES[lang] : Q[lang][f]);

/** Hali javob olinmagan maydonlar, so'rash tartibida. */
export const missing = (b: Brief): Field[] => FIELDS.filter((f) => !(b[f] ?? '').trim());

/** Mijozga ko'rsatiladigan va adminga ketadigan xulosa: "Yorliq: qiymat" qatorlari. */
export const summaryOf = (b: Brief, lang: Lang): string =>
  FIELDS.filter((f) => (b[f] ?? '').trim()).map((f) => `${LABEL[lang][f]}: ${b[f]!.trim().slice(0, 300)}`).join('\n');

export const T: Record<Lang, {
  helloConsult: string; helloHamroh: string; confirm: string; ok: string; edit: string; editAsk: string; sent: (no: string) => string;
  accepted: (no: string) => string; rejected: (no: string) => string; done: (no: string) => string; rate: string; thanks: string;
  price: (no: string, som: string) => string; agree: string; talk: string; agreed: (no: string) => string; fromExpert: (no: string) => string;
  cancelled: string; busy: string;
}> = {
  uz: {
    helloConsult: "Salom! Men YukSaroy yordamchisiman. Mutaxassisimiz to'g'ri maslahat berishi uchun bir nechta savol beraman, 2-3 daqiqa oladi.",
    helloHamroh: "Salom! «YukSaroy Hamroh»: yukingizni topshirasiz, qolganini biz olib boramiz. Hisob-kitob uchun bir nechta savol beraman, 2-3 daqiqa oladi.",
    confirm: "Hammasi to'g'rimi? Tasdiqlasangiz, so'rov mutaxassisga ketadi.", ok: 'Tasdiqlash', edit: "Tuzatish", editAsk: "Nimani tuzatamiz? Yozing.",
    sent: (no) => `So'rovingiz ${no} raqami bilan qabul qilindi. Mutaxassis ko'rib chiqib, shu chatda javob beradi.`,
    accepted: (no) => `${no}: mutaxassis so'rovingizni ishga oldi.`, rejected: (no) => `${no}: afsuski, bu so'rov bo'yicha yordam bera olmaymiz. Boshqa savol bo'lsa /konsult deb yozing.`,
    done: (no) => `${no}: ish yakunlandi. Xizmatimizni baholang:`, rate: 'Baho', thanks: 'Rahmat! Fikringiz biz uchun muhim.',
    price: (no, som) => `${no}: mutaxassis taklifi ${som}. Rozimisiz?`, agree: 'Roziman', talk: 'Kelishamiz', agreed: (no) => `${no}: narx kelishildi, ish boshlanadi.`,
    fromExpert: (no) => `Mutaxassis (${no}):`, cancelled: "So'rov bekor qilindi.", busy: "Kechirasiz, hozir javob bera olmadim. Bir daqiqadan keyin qayta yozing.",
  },
  ru: {
    helloConsult: 'Здравствуйте! Я помощник YukSaroy. Чтобы специалист дал точный совет, задам несколько вопросов, это 2-3 минуты.',
    helloHamroh: 'Здравствуйте! «YukSaroy Hamroh»: вы передаете груз, остальное мы ведем сами. Для расчета задам несколько вопросов, это 2-3 минуты.',
    confirm: 'Все верно? После подтверждения заявка уйдет специалисту.', ok: 'Подтвердить', edit: 'Исправить', editAsk: 'Что исправить? Напишите.',
    sent: (no) => `Заявка принята под номером ${no}. Специалист рассмотрит ее и ответит в этом чате.`,
    accepted: (no) => `${no}: специалист взял заявку в работу.`, rejected: (no) => `${no}: к сожалению, по этой заявке помочь не можем. Если есть другой вопрос, напишите /konsult.`,
    done: (no) => `${no}: работа завершена. Оцените, пожалуйста:`, rate: 'Оценка', thanks: 'Спасибо! Ваше мнение важно для нас.',
    price: (no, som) => `${no}: предложение специалиста ${som}. Согласны?`, agree: 'Согласен', talk: 'Обсудить', agreed: (no) => `${no}: цена согласована, начинаем работу.`,
    fromExpert: (no) => `Специалист (${no}):`, cancelled: 'Заявка отменена.', busy: 'Извините, сейчас не получилось ответить. Напишите через минуту.',
  },
  en: {
    helloConsult: 'Hello! I am the YukSaroy assistant. So our specialist can give precise advice, I will ask a few questions, it takes 2-3 minutes.',
    helloHamroh: 'Hello! "YukSaroy Hamroh": you hand over the cargo, we handle the rest. I will ask a few questions for the estimate, it takes 2-3 minutes.',
    confirm: 'Is everything correct? Once you confirm, the request goes to a specialist.', ok: 'Confirm', edit: 'Edit', editAsk: 'What should we correct? Write it.',
    sent: (no) => `Your request is registered as ${no}. A specialist will review it and reply in this chat.`,
    accepted: (no) => `${no}: a specialist has taken your request.`, rejected: (no) => `${no}: sorry, we cannot help with this request. For another question write /konsult.`,
    done: (no) => `${no}: the work is complete. Please rate us:`, rate: 'Rating', thanks: 'Thank you! Your feedback matters.',
    price: (no, som) => `${no}: specialist offer ${som}. Do you agree?`, agree: 'Agree', talk: 'Discuss', agreed: (no) => `${no}: price agreed, work starts.`,
    fromExpert: (no) => `Specialist (${no}):`, cancelled: 'Request cancelled.', busy: 'Sorry, I could not answer right now. Please write again in a minute.',
  },
};

/** Oddiy so'rovnoma qadami (AI yo'q yoki yiqildi): mijoz javobi navbatdagi bo'sh maydonga yoziladi. */
export function fallbackStep(b: Brief, answer: string): Brief {
  const next = missing(b)[0];
  return next ? { ...b, [next]: answer.trim().slice(0, 500) } : b;
}

export const CATEGORIES = ['WAGON', 'TARIFF', 'CUSTOMS', 'DOCS', 'LOADING', 'FULL_SERVICE', 'COMPLAINT', 'OTHER'] as const;
export const URGENCIES = ['LOW', 'NORMAL', 'HIGH'] as const;

/** AI ko'rsatmasi: maydonlar, til va qat'iy JSON javob. O'zgarmas qism keshlanadi. */
export function systemPrompt(lang: Lang, kind: Kind): string {
  const langName = { uz: 'Uzbek (Latin script)', ru: 'Russian', en: 'English' }[lang];
  return [
    'You are the intake assistant of YukSaroy, a rail freight marketplace in Uzbekistan. You talk to a client in Telegram.',
    kind === 'HAMROH'
      ? 'The client wants "Hamroh": YukSaroy organises the whole rail shipment (wagons, loading, unloading, tariff payment, documents, storage, truck delivery).'
      : 'The client wants a paid expert consultation about a rail freight question.',
    'Your only job: collect ALL of these fields so a human specialist can work without calling back:',
    ...FIELDS.map((f) => `- ${f}: ${question(f, 'en', kind)}`),
    `Write in ${langName}. Be warm, short and professional. Ask about one or two missing fields per message, in the order above, never re-ask a filled field.`,
    'Extract every answer the client gives, including answers to fields you did not ask about yet. If the client says they do not know, store exactly that.',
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
