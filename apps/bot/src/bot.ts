// YukSaroy Telegram bot: terminal qidiruvi (API /search/parse orqali) va kirish (OTP) kanali.
// Buyruqlar ro'yxati BotFather'da emas, bot ishga tushganda kodda o'rnatiladi (pastda CMD_DESC).
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { Context, Markup, Telegraf } from 'telegraf';
import { z } from 'zod';

// Monorepo ildizidagi .env (dotenv'siz, Node 21.7+). Bor muhit o'zgaruvchilari ustun turadi.
for (const p of [resolve(process.cwd(), '.env'), resolve(process.cwd(), '../../.env'), resolve(__dirname, '../../../.env')]) {
  if (existsSync(p)) { process.loadEnvFile(p); break; }
}

const env = z.object({
  BOT_TOKEN: z.string().min(10),
  API_URL: z.string().url().default('http://localhost:4000'),
  WEB_URL: z.string().url().default('http://localhost:3000'),
  TG_APP_URL: z.preprocess((v) => (v === '' ? undefined : v), z.string().url().optional()), // Mini App manzili, sukut WEB_URL + /tg; bo'sh = yo'q
  INTERNAL_SECRET: z.string().min(16),
}).parse(process.env);

// Telegram faqat OMMAVIY https havolani qabul qiladi (web_app tugma ham, url tugma ham):
// localhost yoki ichki manzil bo'lsa tugma umuman qo'yilmaydi, aks holda butun xabar
// "Wrong HTTP URL" bilan yuborilmay qoladi va foydalanuvchi hech nima ko'rmaydi.
const APP_URL = env.TG_APP_URL ?? `${env.WEB_URL}/tg`;
const publicHttps = (u: string) => /^https:\/\//.test(u) && !/localhost|127\.0\.0\.1|\.local(?::|\/|$)/.test(u);
const WEB_APP = publicHttps(APP_URL);
const PUBLIC_LINK = publicHttps(env.WEB_URL);
if (!WEB_APP) console.warn(`bot: ${APP_URL} https emas, web_app o'rniga url tugmalar ishlatiladi`);
if (!PUBLIC_LINK) console.warn(`bot: ${env.WEB_URL} ommaviy https emas, xabarlarda havola tugmalari qo'yilmaydi`);

const bot = new Telegraf(env.BOT_TOKEN);
const pendingToken = new Map<number, string>(); // chatId -> login token (/start login_<token>)

/**
 * API chaqiruvi, 10 s timeout. Tarmoq xatosi chaqiruvchida ushlanadi.
 *
 * content-type faqat tana bo'lganda: Fastify tanasi bo'sh JSON so'rovini 400 bilan
 * rad etadi va bu guardlargacha ham yetib bormaydi. Hozir bot DELETE chaqirmaydi,
 * lekin keyin qo'shilsa shu tuzoqqa tushmasin (web tomonda aynan shu xato bo'lgan).
 */
const api = (path: string, init?: RequestInit & { headers?: Record<string, string> }) =>
  fetch(`${env.API_URL}/v1${path}`, {
    ...init,
    headers: { ...(init?.body == null ? {} : { 'content-type': 'application/json' }), ...init?.headers },
    signal: AbortSignal.timeout(10_000),
  });

/**
 * Superadminlarga bot amali haqida xabar: API ga bir martalik, kutilmaydigan chaqiruv.
 * Javobni hech qachon sekinlatmaydi va buzmaydi (xato jim yutiladi, 3 s timeout).
 * Kirish tokeni va boshqa sirlar yuborilmaydi: /start uchun faqat 'login' belgisi.
 */
const report = (ctx: Context, action: 'bot.start' | 'bot.help' | 'bot.app' | 'bot.search', extra: { text?: string; start?: string } = {}) => {
  try {
    if (!ctx.chat || !ctx.from) return;
    void api('/activity/internal/bot', {
      method: 'POST',
      headers: { 'x-internal-secret': env.INTERNAL_SECRET },
      body: JSON.stringify({
        chatId: String(ctx.chat.id).slice(0, 32),
        username: ctx.from.username?.slice(0, 64),
        firstName: ctx.from.first_name?.slice(0, 64),
        action,
        ...extra,
      }),
      signal: AbortSignal.timeout(3_000),
    }).catch(() => {});
  } catch { /* hisobot hech qachon javobni buzmasin */ }
};

type Lang = 'uz' | 'ru' | 'en';
const langOf = (code?: string): Lang => (code?.startsWith('ru') ? 'ru' : code?.startsWith('en') ? 'en' : 'uz');
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// ── Qidiruv matnlari ──

type Chip = { key: string; type: string; value: string };
type ParseRes = {
  filters: { confidence: number };
  chips: Chip[];
  query: Record<string, string>;
  decision: { terminals: number; freeToday: number; cheapestTiyin: number | null; cheapestUnit: string | null; nearestKm: number | null };
};
type Card = { slug: string; name: string; kind: string; regionCode: string | null; fromPriceTiyin: number | null; freeToday?: number; isDemo?: boolean };

// Chip va karta yorliqlari: domain SEARCH_LABELS nusxasi, bot domain paketiga bog'lanmaydi.
// ponytail: yorliqlar takrorlangan, API chip.label qaytarsa shu jadval o'chadi
const LABELS: Record<Lang, Record<string, Record<string, string>>> = {
  uz: {
    region: {
      'UZ-TK': 'Toshkent', 'UZ-TO': 'Toshkent vil.', 'UZ-SI': 'Sirdaryo', 'UZ-JI': 'Jizzax', 'UZ-SA': 'Samarqand', 'UZ-BU': 'Buxoro', 'UZ-NW': 'Navoiy',
      'UZ-QA': 'Qashqadaryo', 'UZ-SU': 'Surxondaryo', 'UZ-XO': 'Xorazm', 'UZ-QR': "Qoraqalpog'iston", 'UZ-AN': 'Andijon', 'UZ-NG': 'Namangan', 'UZ-FA': "Farg'ona",
    },
    service: { LOAD: 'Yuklash', UNLOAD: 'Tushirish', WEIGH: 'Tarozi', STORAGE: 'Saqlash', SVX: 'Bojxona ombori', CONTAINER: 'Konteyner', LAST_MILE: 'Avtoda yetkazish', SHUNTING: 'Manevr' },
    kind: { RAIL: "Temir yo'l yuk terminali", ROAD: 'Avto yuk terminali', MULTI: "Avto va temir yo'l terminali" },
    category: { terminal: 'Terminal', equipment: "Temir yo'l texnikasi", truck: 'Avtotransport' },
    equipment: { SHUNTING_LOCO: 'Manevr teplovozi', WAGON: 'Vagon' },
    deal: { RENT: 'Ijara', SALE: 'Sotuv' },
    unit: { PER_TON: 't', PER_WAGON: 'vagon', PER_DAY: 'kun', PER_OPERATION: 'operatsiya' },
  },
  ru: {
    region: {
      'UZ-TK': 'Ташкент', 'UZ-TO': 'Ташкентская обл.', 'UZ-SI': 'Сырдарья', 'UZ-JI': 'Джизак', 'UZ-SA': 'Самарканд', 'UZ-BU': 'Бухара', 'UZ-NW': 'Навои',
      'UZ-QA': 'Кашкадарья', 'UZ-SU': 'Сурхандарья', 'UZ-XO': 'Хорезм', 'UZ-QR': 'Каракалпакстан', 'UZ-AN': 'Андижан', 'UZ-NG': 'Наманган', 'UZ-FA': 'Фергана',
    },
    service: { LOAD: 'Погрузка', UNLOAD: 'Выгрузка', WEIGH: 'Весы', STORAGE: 'Хранение', SVX: 'Таможенный склад', CONTAINER: 'Контейнер', LAST_MILE: 'Автодоставка', SHUNTING: 'Маневры' },
    kind: { RAIL: 'Железнодорожный грузовой терминал', ROAD: 'Автомобильный грузовой терминал', MULTI: 'Авто и железнодорожный терминал' },
    category: { terminal: 'Терминал', equipment: 'Ж/д техника', truck: 'Автотранспорт' },
    equipment: { SHUNTING_LOCO: 'Маневровый тепловоз', WAGON: 'Вагон' },
    deal: { RENT: 'Аренда', SALE: 'Продажа' },
    unit: { PER_TON: 'т', PER_WAGON: 'вагон', PER_DAY: 'день', PER_OPERATION: 'операция' },
  },
  en: {
    region: {
      'UZ-TK': 'Tashkent', 'UZ-TO': 'Tashkent region', 'UZ-SI': 'Syrdarya', 'UZ-JI': 'Jizzakh', 'UZ-SA': 'Samarkand', 'UZ-BU': 'Bukhara', 'UZ-NW': 'Navoi',
      'UZ-QA': 'Kashkadarya', 'UZ-SU': 'Surkhandarya', 'UZ-XO': 'Khorezm', 'UZ-QR': 'Karakalpakstan', 'UZ-AN': 'Andijan', 'UZ-NG': 'Namangan', 'UZ-FA': 'Fergana',
    },
    service: { LOAD: 'Loading', UNLOAD: 'Unloading', WEIGH: 'Weighing', STORAGE: 'Storage', SVX: 'Bonded warehouse', CONTAINER: 'Container', LAST_MILE: 'Truck delivery', SHUNTING: 'Shunting' },
    kind: { RAIL: 'Rail freight terminal', ROAD: 'Road freight terminal', MULTI: 'Road and rail terminal' },
    category: { terminal: 'Terminal', equipment: 'Rail equipment', truck: 'Road transport' },
    equipment: { SHUNTING_LOCO: 'Shunting locomotive', WAGON: 'Wagon' },
    deal: { RENT: 'Rent', SALE: 'Sale' },
    unit: { PER_TON: 't', PER_WAGON: 'wagon', PER_DAY: 'day', PER_OPERATION: 'operation' },
  },
};

// Miqdor so'zlari: uz o'zgarmas, en [birlik, ko'plik], ru [1, 2-4, 5+]
const QTY: Record<Lang, Record<string, string[]>> = {
  uz: { wagons: ['vagon'], tonnes: ['tonna'], containers: ['konteyner'] },
  ru: {
    wagons: ['вагон', 'вагона', 'вагонов'], tonnes: ['тонна', 'тонны', 'тонн'], containers: ['контейнер', 'контейнера', 'контейнеров'],
    terminals: ['терминал', 'терминала', 'терминалов'], slots: ['место', 'места', 'мест'],
  },
  en: { wagons: ['wagon', 'wagons'], tonnes: ['tonne', 'tonnes'], containers: ['container', 'containers'] },
};
function qtyWord(lang: Lang, unit: string, n: number): string {
  const w = QTY[lang][unit] ?? [unit];
  if (w.length < 3) return w[n === 1 ? 0 : w.length - 1]!;
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return w[0]!;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return w[1]!;
  return w[2]!;
}

function chipLabel(c: Chip, lang: Lang): string {
  const L = LABELS[lang];
  switch (c.type) {
    case 'corridor': { const [a, b] = c.value.split('>'); return `${L.region![a!] ?? a} → ${L.region![b!] ?? b}`; }
    case 'near': return lang === 'ru' ? `в радиусе ${c.value} км` : lang === 'en' ? `within ${c.value} km` : `${c.value} km ichida`;
    case 'qty': { const [unit, n] = c.value.split('='); return `${n} ${qtyWord(lang, unit!, Number(n))}`; }
    case 'bookable': return lang === 'ru' ? 'Свободно сегодня' : lang === 'en' ? 'Free today' : "Bugun bo'sh";
    default: return L[c.type]?.[c.value] ?? c.value;
  }
}

const T: Record<Lang, {
  som: string; filter: string; open: string; inApp: string; app: string; appHint: string; map: string; none: string; down: string; hint: string;
  // Saytdagi "Namuna" yorlig'ining matni: Telegram da belgi chizib bo'lmaydi, shuning uchun so'z bilan
  demo: string;
  terminals: (n: number) => string; free: (n: number) => string; cheapest: (p: string) => string; nearest: (km: number) => string; slots: (n: number) => string;
  // Kirish oqimi: /start dan kod kelguncha
  contactBtn: string; welcome: string; askPhone: string; askPhoneLogin: string; ownContactOnly: string;
  linkFailed: string; linkedApp: string; linkedCode: string; linkedNoCode: string; help: string;
}> = {
  uz: {
    som: "so'm", filter: 'Filtr', open: 'Ochish', inApp: 'Ilovada ochish', app: 'Ilovani ochish', map: 'Xaritada', demo: 'Namuna, haqiqiy taklif emas',
    appHint: 'Mini ilova: qidiruv, bron va buyurtmalar Telegram ichida.',
    none: "Hech narsa topilmadi. Filtrni kengaytirib ko'ring.",
    down: "Server javob bermadi. Bir daqiqadan keyin qayta urinib ko'ring.",
    hint: "Nima kerakligini oddiy so'zlar bilan yozing, masalan:\n• Andijonda tushirish\n• Toshkentga 50 km ichida tarozisi bor yuk saroyi\n• Qo'qonda vagon ijaraga",
    terminals: (n) => `${n} terminal`, free: (n) => `${n} tasida bugun bo'sh joy`, cheapest: (p) => `eng arzon ${p}`, nearest: (km) => `eng yaqini ${km} km`,
    slots: (n) => (n > 0 ? `Bugun ${n} ta bo'sh joy` : "Bugun bo'sh joy yo'q"),
    contactBtn: "📱 Telefon raqamimni yuborish",
    welcome: "YukSaroy: vagon qayerda, terminal, avto va boshqa xizmatlar bir joyda. Pastdagi tugmani bosing.",
    askPhone: "Platformaga kirish kodini shu yerda olasiz. Avval telefon raqamingizni tasdiqlang:",
    askPhoneLogin: 'Kirish uchun telefon raqamingizni tasdiqlang.',
    ownContactOnly: "Iltimos, faqat o'z raqamingizni yuboring. Buning uchun pastdagi tugmadan foydalaning.",
    linkFailed: "Xatolik yuz berdi. Birozdan keyin qayta urinib ko'ring.",
    linkedApp: "Telefon bog'landi, ilovaga qayting.",
    linkedCode: "Raqam bog'landi. Kirish kodi keyingi xabarda keladi.",
    linkedNoCode: "Raqam bog'landi. Endi platformada telefon raqamingizni kiriting, kod shu yerga keladi.",
    help: "YukSaroy: yuk logistikasi bozori.\n\nQidiruv: nima kerakligini oddiy so'zlar bilan yozing yoki /qidir buyrug'idan foydalaning, masalan: \"Andijonda tushirish\". Bot terminallar sonini, bugungi bo'sh joylarni va eng arzon tarifni ko'rsatadi.\n\nVagon qayerda: vagon raqamini yuboring yoki /vagon 24567890 deb yozing, bir xabarda 5 tagacha raqam. Oxirgi joylashuvi, stansiyasi va yuklangan yo bo'shligi chiqadi. Buning uchun telefon raqamingiz tasdiqlangan bo'lishi kerak.\n\nKirish: /start yuboring va telefon raqamingizni tasdiqlang. Platformada raqamingizni kiritganingizda kirish kodi shu yerga keladi, kod 5 daqiqa amal qiladi.",
  },
  ru: {
    som: 'сум', filter: 'Фильтр', open: 'Открыть', inApp: 'В приложении', app: 'Открыть приложение', map: 'На карте', demo: 'Образец, не настоящее предложение',
    appHint: 'Мини-приложение: поиск, бронирование и заказы внутри Telegram.',
    none: 'Ничего не найдено. Попробуйте расширить фильтр.',
    down: 'Сервер не ответил. Повторите через минуту.',
    hint: 'Напишите, что нужно, простыми словами, например:\n• Выгрузка в Андижане\n• Грузовой двор с весами в радиусе 50 км от Ташкента\n• Вагон в аренду в Коканде',
    terminals: (n) => `${n} ${qtyWord('ru', 'terminals', n)}`, free: (n) => `${n} со свободными местами сегодня`, cheapest: (p) => `дешевле всего ${p}`, nearest: (km) => `ближайший ${km} км`,
    slots: (n) => (n > 0 ? `Сегодня свободно: ${n} ${qtyWord('ru', 'slots', n)}` : 'Сегодня свободных мест нет'),
    contactBtn: "📱 Отправить мой номер",
    welcome: 'YukSaroy: где вагон, терминалы, авто и другие услуги в одном месте. Нажмите кнопку ниже.',
    askPhone: 'Код для входа на платформу придёт сюда. Сначала подтвердите номер телефона:',
    askPhoneLogin: 'Для входа подтвердите номер телефона.',
    ownContactOnly: 'Отправьте, пожалуйста, только свой номер. Воспользуйтесь кнопкой ниже.',
    linkFailed: 'Произошла ошибка. Попробуйте чуть позже.',
    linkedApp: 'Номер привязан, вернитесь в приложение.',
    linkedCode: 'Номер привязан. Код для входа придёт следующим сообщением.',
    linkedNoCode: 'Номер привязан. Теперь введите его на платформе, код придёт сюда.',
    help: 'YukSaroy: маркетплейс грузовой логистики.\n\nПоиск: напишите простыми словами, что нужно, или используйте /qidir. Бот покажет число терминалов, свободные места на сегодня и самый дешёвый тариф.\n\nГде вагон: отправьте номер вагона или напишите /vagon 24567890, до 5 номеров в одном сообщении. Придёт последнее местоположение, станция и гружёный или порожний. Для этого нужен подтверждённый номер телефона.\n\nВход: отправьте /start и подтвердите номер. Когда введёте его на платформе, код придёт сюда и будет действовать 5 минут.',
  },
  en: {
    som: 'UZS', filter: 'Filter', open: 'Open', inApp: 'In the app', app: 'Open the app', map: 'On map', demo: 'Sample, not a real offer',
    appHint: 'Mini App: search, booking and orders inside Telegram.',
    none: 'Nothing found. Try widening the filter.',
    down: 'Server did not respond. Try again in a minute.',
    hint: 'Describe what you need in plain words, for example:\n• Unloading in Andijan\n• Freight yard with a scale within 50 km of Tashkent\n• Wagon for rent in Kokand',
    terminals: (n) => `${n} terminal${n === 1 ? '' : 's'}`, free: (n) => `${n} with free spots today`, cheapest: (p) => `cheapest ${p}`, nearest: (km) => `nearest ${km} km`,
    slots: (n) => (n > 0 ? `${n} free spot${n === 1 ? '' : 's'} today` : 'No free spots today'),
    contactBtn: "📱 Send my phone number",
    welcome: 'YukSaroy: where your wagon is, terminals, trucks and other services in one place. Tap the button below.',
    askPhone: 'Your sign-in code will arrive here. First confirm your phone number:',
    askPhoneLogin: 'Confirm your phone number to sign in.',
    ownContactOnly: 'Please send only your own number. Use the button below.',
    linkFailed: 'Something went wrong. Try again shortly.',
    linkedApp: 'Phone linked, go back to the app.',
    linkedCode: 'Phone linked. The sign-in code arrives in the next message.',
    linkedNoCode: 'Phone linked. Enter the number on the platform and the code will arrive here.',
    help: 'YukSaroy: a freight logistics marketplace.\n\nSearch: describe what you need in plain words or use /qidir. The bot shows the number of terminals, free spots today and the cheapest tariff.\n\nWhere is my wagon: send a wagon number or write /vagon 24567890, up to 5 numbers per message. You get its last known location, station and whether it is loaded or empty. This needs your phone number confirmed.\n\nSign in: send /start and confirm your phone number. When you enter it on the platform, the code arrives here and is valid for 5 minutes.',
  },
};

// ── Vagon qidiruvi ──

/** POST /wagon/internal/telegram/search javobi (kerakli maydonlar). */
type WagonRes = {
  wagonNo: string;
  found: boolean;
  current: { date: string; station: string | null; state: 'loaded' | 'empty' | 'unknown' } | null;
  /** Faqat obunachiga: yo'l va vaqt chizig'i (yangisi birinchi). Obunasizga `locked`. */
  trip?: { from: string | null; loadDate: string | null; dest: string | null; cargo: string | null; weightT: number | null } | null;
  timeline?: { date: string; station: string | null; op: string | null }[];
  locked?: boolean;
  quota: { subscriber: boolean; freeUsed: number; freeTotal: number; priceSom: number; dailyUsed?: number; dailyLimit?: number };
};

/** Bir xabarda shuncha raqam qidiriladi: domain dagi WAGON.batchMax bilan bir xil (bot domain ga bog'lanmaydi). */
const WAGON_BATCH_MAX = 5;

/**
 * Matndagi vagon raqamlari yoki null.
 *
 * Faqat raqam, probel, vergul, nuqtali vergul, chiziqcha va yangi qatordan tashkil topgan
 * matn tekshiriladi: shunda "Andijonda tushirish" kabi so'rov vagon deb qabul qilinmaydi.
 * Raqamlar probel, vergul yoki yangi qator bilan ajraladi; chiziqcha raqam ichida qoladi
 * ("2456-7890" bitta vagon). Raqamlar soni domain dagi WAGON bilan bir xil (7 yoki 8).
 * Takror raqam bir marta olinadi (boshidagi nol farq qilmaydi). Birorta ham to'g'ri
 * raqam bo'lmasa null: matn terminal qidiruviga ketadi, avvalgidek.
 */
const wagonNosOf = (text: string): { ok: string[]; bad: string[] } | null => {
  if (!/^[\d\s,;-]+$/.test(text)) return null;
  const ok: string[] = []; const bad: string[] = []; const seen = new Set<string>();
  for (const part of text.split(/[\s,;]+/)) {
    const d = part.replace(/-/g, '');
    if (!d) continue;
    const key = d.replace(/^0+(?=\d)/, '');
    if (seen.has(key)) continue;
    seen.add(key);
    (d.length >= 7 && d.length <= 8 ? ok : bad).push(d);
  }
  return ok.length ? { ok, bad } : null;
};

/** Sana hisobotdan ISO ko'rinishda keladi; vaqti bo'lsa kesiladi, boshqa shakl tegilmaydi. */
const dayOf = (d: string) => (/^\d{4}-\d{2}-\d{2}/.test(d) ? d.slice(0, 10) : d);

/** Vagon matnlari: saytdagi wagon.json tarjimalari bilan bir xil so'zlar. */
const W: Record<Lang, {
  btn: string; hint: string; notLinked: string; notFound: (no: string) => string;
  /** Kanalga obuna majburiy (2026-12-08) */
  channel: string; channelCta: string;
  current: string; stationUnknown: string; state: Record<'loaded' | 'empty' | 'unknown', string>;
  date: string; subscribe: string; price: (som: string) => string; subscribeCta: string;
  quotaFree: (left: number) => string; quotaSub: (left: number, n: number) => string; err: Record<string, string>;
  rowNotFound: string; rowSkipped: string; invalid: (list: string) => string; tooMany: (n: number) => string;
  from: string; dest: string; cargo: string; steps: string; locked: string;
}> = {
  uz: {
    btn: 'Vagon qayerda',
    hint: "Vagon raqamini yozing, masalan: 24567890. Raqam 7 yoki 8 ta raqamdan iborat. Bir xabarda 5 tagacha raqam: probel, vergul yoki har qatorga bittadan.",
    rowNotFound: 'topilmadi', rowSkipped: 'qidirilmadi',
    from: 'Yuklangan', dest: 'Manzil', cargo: 'Yuk', steps: "Yo'l tarixi",
    locked: "Qayerda yuklangani, manzili, yuk nomi va yo'l tarixi obunachilarga ko'rinadi.",
    invalid: (list) => `Noto'g'ri raqam (7 yoki 8 ta raqam kerak): ${list}`,
    tooMany: (n) => `Bir xabarda eng ko'pi ${n} ta raqam qidiriladi, qolganini keyingi xabarda yuboring.`,
    notLinked: "Vagon qidiruvi uchun telefon raqamingizni tasdiqlash kerak.",
    channel: "Bepul vagon qidiruviga bir qadam qoldi. Kanalimizda har kuni bo'sh vagonlar, yangi so'rovlar va bozor yangiliklari. Qo'shiling va raqamni qayta yuboring.",
    channelCta: "Kanalni ochish",
    notFound: (no) => `${no} raqamli vagon topilmadi. Raqamni tekshirib qayta urinib ko'ring.`,
    current: 'Oxirgi joylashuvi', stationUnknown: "Stansiya ko'rsatilmagan",
    state: { loaded: 'Yuklangan', empty: "Bo'sh", unknown: "Holati noma'lum" },
    date: 'Vaqti',
    subscribe: 'Bepul qidiruv tugadi. Obuna bilan kuniga 5 tagacha vagon qidirasiz.',
    price: (som) => `Oyiga ${som} so'm.`, subscribeCta: "Obuna bo'lish",
    quotaFree: (left) => `Bepul qidiruv qoldi: ${left} ta`,
    quotaSub: (left, n) => `Bugun qoldi: ${left} / ${n} ta qidiruv`,
    err: {
      WAGON_NO_INVALID: "Raqam 7 yoki 8 ta raqamdan iborat bo'lishi kerak.",
      WAGON_NOT_CONFIGURED: "Vagon qidiruvi hozircha ishlamayapti. Tez orada ishga tushadi.",
      WAGON_UPSTREAM: "Hozir qidirib bo'lmadi. Birozdan keyin qayta urinib ko'ring.",
      RATE_LIMITED: "Juda ko'p qidiruv. Bir soatdan keyin davom etadi.",
      WAGON_DAILY_LIMIT: "Bugungi qidiruvlar tugadi. Ertaga yana qidirishingiz mumkin.",
      generic: "Qidirilmadi. Qayta urinib ko'ring.",
    },
  },
  ru: {
    btn: 'Где вагон',
    hint: 'Напишите номер вагона, например: 24567890. Номер состоит из 7 или 8 цифр. В одном сообщении до 5 номеров: через пробел, запятую или по одному в строке.',
    rowNotFound: 'не найден', rowSkipped: 'не искали',
    from: 'Погружен', dest: 'Назначение', cargo: 'Груз', steps: 'История пути',
    locked: 'Где погружен, куда идёт, название груза и история пути видны подписчикам.',
    invalid: (list) => `Неверный номер (нужно 7 или 8 цифр): ${list}`,
    tooMany: (n) => `В одном сообщении ищется не больше ${n} номеров, остальные отправьте следующим сообщением.`,
    notLinked: 'Для поиска вагона нужно подтвердить номер телефона.',
    channel: 'Один шаг до бесплатного поиска вагонов. В нашем канале каждый день свободные вагоны, новые заявки и новости рынка. Присоединяйтесь и отправьте номер ещё раз.',
    channelCta: 'Открыть канал',
    notFound: (no) => `Вагон ${no} не найден. Проверьте номер и попробуйте снова.`,
    current: 'Последнее местоположение', stationUnknown: 'Станция не указана',
    state: { loaded: 'Гружёный', empty: 'Порожний', unknown: 'Состояние неизвестно' },
    date: 'Время',
    subscribe: 'Бесплатный поиск закончился. С подпиской можно искать до 5 вагонов в день.',
    price: (som) => `${som} сум в месяц.`, subscribeCta: 'Оформить подписку',
    quotaFree: (left) => `Осталось бесплатных поисков: ${left}`,
    quotaSub: (left, n) => `Сегодня осталось: ${left} из ${n} поисков`,
    err: {
      WAGON_NO_INVALID: 'Номер должен состоять из 7 или 8 цифр.',
      WAGON_NOT_CONFIGURED: 'Поиск вагона пока не работает. Скоро заработает.',
      WAGON_UPSTREAM: 'Сейчас найти не получилось. Попробуйте чуть позже.',
      RATE_LIMITED: 'Слишком много запросов. Продолжить можно через час.',
      WAGON_DAILY_LIMIT: 'Поиски на сегодня закончились. Завтра можно искать снова.',
      generic: 'Не удалось найти. Попробуйте ещё раз.',
    },
  },
  en: {
    btn: 'Where is my wagon',
    hint: 'Send a wagon number, for example: 24567890. The number has 7 or 8 digits. Up to 5 numbers in one message: separated by spaces, commas or one per line.',
    rowNotFound: 'not found', rowSkipped: 'not searched',
    from: 'Loaded at', dest: 'Destination', cargo: 'Cargo', steps: 'Route history',
    locked: 'Where it was loaded, its destination, the cargo and the route history are shown to subscribers.',
    invalid: (list) => `Invalid number (7 or 8 digits needed): ${list}`,
    tooMany: (n) => `At most ${n} numbers are searched per message, send the rest in the next one.`,
    notLinked: 'Wagon search needs your phone number confirmed.',
    channel: 'One step from free wagon search. Our channel brings free wagons, new requests and market news every day. Join, then send the number again.',
    channelCta: 'Open channel',
    notFound: (no) => `Wagon ${no} was not found. Check the number and try again.`,
    current: 'Last known location', stationUnknown: 'Station not given',
    state: { loaded: 'Loaded', empty: 'Empty', unknown: 'State unknown' },
    date: 'Time',
    subscribe: 'Your free search is used up. A subscription lets you search up to 5 wagons a day.',
    price: (som) => `${som} UZS per month.`, subscribeCta: 'Subscribe',
    quotaFree: (left) => `Free searches left: ${left}`,
    quotaSub: (left, n) => `Left today: ${left} of ${n} searches`,
    err: {
      WAGON_NO_INVALID: 'The number must have 7 or 8 digits.',
      WAGON_NOT_CONFIGURED: 'Wagon search is not working yet. It will be available soon.',
      WAGON_UPSTREAM: 'The search did not go through. Try again in a little while.',
      RATE_LIMITED: 'Too many searches. You can continue in an hour.',
      WAGON_DAILY_LIMIT: "Today's searches are used up. You can search again tomorrow.",
      generic: 'Search failed. Try again.',
    },
  },
};

/** Tiyin -> "18 500 so'm / t" (domain formatSom bilan bir xil format). */
const price = (tiyin: number, unit: string | null, lang: Lang) =>
  `${Math.round(tiyin / 100).toLocaleString('ru-RU').replace(/\s/g, ' ')} ${T[lang].som}${unit ? ` / ${LABELS[lang].unit![unit] ?? unit}` : ''}`;

const webPath = (lang: Lang, p: string) => `${env.WEB_URL}${lang === 'uz' ? '' : `/${lang}`}${p}`;

/** Mini App tugmasi: https bo'lsa web_app (APP_URL + path), ommaviy sayt bo'lsa url, aks holda tugma yo'q. */
const appBtn = (text: string, path: string, lang: Lang, sitePath = path) =>
  WEB_APP ? Markup.button.webApp(text, `${APP_URL}${path}`) : PUBLIC_LINK ? Markup.button.url(text, webPath(lang, sitePath)) : null;
type Btn = ReturnType<typeof Markup.button.url> | ReturnType<typeof Markup.button.webApp>;
/** Faqat haqiqiy tugmalar qoladi: bo'sh qator Telegram xatosiga olib keladi. */
const rowsOf = (rows: (Btn | null)[][]) =>
  rows.map((r) => r.filter((b): b is Btn => b !== null)).filter((r) => r.length > 0);
const appKeyboard = (lang: Lang) => {
  // Bitta tugma (egasi qarori 2026-11-29: "ortiqcha narsalarni olib tashla"): vagon qidiruvi endi
  // Mini App bosh sahifasining eng tepasida, alohida tugma kerak emas.
  const rows = rowsOf([[appBtn(T[lang].app, '', lang)]]);
  return rows.length ? Markup.inlineKeyboard(rows) : undefined;
};

async function search(ctx: Context, q: string, lang: Lang) {
  const t = T[lang];
  let parsed: ParseRes, cards: Card[];
  try {
    // Uzun matn API da 400 beradi: kesib yuboriladi
    const p = await api('/search/parse', { method: 'POST', body: JSON.stringify({ q: q.slice(0, 300), lang }) });
    if (!p.ok) throw new Error(`parse ${p.status}`);
    parsed = (await p.json()) as ParseRes;
    // Oddiy nom ("Sergeli") hech qanday chip bermaydi, lekin nom bo'yicha topiladi:
    // maslahat matni faqat nom qidiruvi ham bo'sh bo'lganda ko'rsatiladi
    if (parsed.filters.confidence === 0 && parsed.chips.length === 0 && parsed.decision.terminals === 0) return ctx.reply(t.hint);
    // q nom bo'yicha filtrlaydi va ro'yxatda ham qoladi (aks holda "Sergeli" hamma terminalni beradi)
    const r = await api(`/terminals?${new URLSearchParams({ ...parsed.query, limit: '3' })}`);
    if (!r.ok) throw new Error(`terminals ${r.status}`);
    cards = ((await r.json()) as { items: Card[] }).items;
  } catch (e) {
    console.error('qidiruv xatosi:', e);
    return ctx.reply(t.down);
  }

  const d = parsed.decision;
  const decision = [
    // Nol sanoq yozilmaydi (egasi qarori 2026-10-07): sonlar namunasiz, faqat namuna topilganda
    // "0 terminal" ostida Namuna kartalari turardi. Bo'sh joy ham ko'pincha 0, namuna kartasi esa
    // "Bugun 8 ta bo'sh joy" deydi. freeToday > 0 bo'lsa terminal ham bor
    d.terminals > 0 ? t.terminals(d.terminals) : null,
    d.freeToday > 0 ? t.free(d.freeToday) : null,
    d.cheapestTiyin !== null ? t.cheapest(price(d.cheapestTiyin, d.cheapestUnit, lang)) : null,
    d.nearestKm !== null ? t.nearest(Math.round(d.nearestKm)) : null,
  ].filter(Boolean).join(' · ');
  const chips = parsed.chips.map((c) => chipLabel(c, lang)).join(' · ');

  const L = LABELS[lang];
  const body = cards.map((c, i) => [
    `${i + 1}. <b>${esc(c.name)}</b>`,
    // Namuna saytdagidek belgilanadi: odam uni haqiqiy terminal deb joy so'ramasin. Yuqoridagi son uni sanamaydi
    c.isDemo ? `<i>${esc(t.demo)}</i>` : null,
    [L.kind![c.kind] ?? c.kind, c.regionCode ? L.region![c.regionCode] ?? c.regionCode : null].filter(Boolean).join(' · '),
    c.fromPriceTiyin !== null ? price(c.fromPriceTiyin, 'PER_TON', lang) : null,
    typeof c.freeToday === 'number' ? t.slots(c.freeToday) : null,
  ].filter(Boolean).join('\n'));

  // Qaror satri bo'sh bo'lsa (hamma son 0) qatori ham yo'q: bo'sh <b></b> chiqmasin
  const text = [decision ? `<b>${esc(decision)}</b>` : null, chips ? `${t.filter}: ${esc(chips)}` : null, '', body.length ? body.join('\n\n') : t.none].filter((x) => x !== null).join('\n');
  // Har karta o'z qatorida: "Ilovada ochish N" web_app (https) yoki "Ochish N" sayt havolasi
  const rows = rowsOf([
    ...cards.map((c, i) => [appBtn(`${WEB_APP ? t.inApp : t.open} ${i + 1}`, `/terminals/${c.slug}`, lang)]),
    [PUBLIC_LINK ? Markup.button.url(t.map, webPath(lang, `/terminals?${new URLSearchParams(parsed.query)}`)) : null],
  ]);
  return ctx.reply(text, { parse_mode: 'HTML', link_preview_options: { is_disabled: true }, ...(rows.length ? Markup.inlineKeyboard(rows) : {}) });
}

/**
 * Vagon qayerda: qidiruvni API bajaradi, bot faqat chat raqamini beradi.
 *
 * Kvota, obuna devori va 6 soatlik kesh serverda: bot ularni bilmaydi va bila olmaydi.
 * Shu tufayli botdan qidirish bilan saytdan qidirish bir xil hisoblanadi.
 */
type WagonErr = { code: string; priceSom?: number; url?: string | null };

/** Bitta raqam: natija yoki xato kodi. Tarmoq xatosi 'DOWN' bo'ladi. */
async function lookupWagon(ctx: Context, no: string): Promise<{ r: WagonRes } | { e: WagonErr }> {
  let res: Response;
  try {
    res = await api('/wagon/internal/telegram/search', {
      method: 'POST',
      headers: { 'x-internal-secret': env.INTERNAL_SECRET },
      body: JSON.stringify({ chatId: String(ctx.chat?.id ?? ''), no }),
    });
  } catch {
    return { e: { code: 'DOWN' } };
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { code?: string; priceSom?: number; url?: string | null } | null;
    return { e: { code: body?.code ?? '', priceSom: body?.priceSom, url: body?.url } };
  }
  return { r: (await res.json()) as WagonRes };
}

/** Xato javobi. Natija qatorlari bo'lsa (partiya yarim yo'lda to'xtagan) ular xato matnidan oldin turadi. */
function replyWagonErr(ctx: Context, lang: Lang, e: WagonErr, head = '') {
  const w = W[lang];
  const pre = head ? `${head}\n\n` : '';
  const html = { parse_mode: 'HTML' as const, link_preview_options: { is_disabled: true } };
  if (e.code === 'DOWN') return ctx.reply(`${pre}${esc(T[lang].down)}`, html);
  // Telefon tasdiqlanmagan: matn bilan tushuntirmaymiz, darhol tugmani beramiz
  if (e.code === 'NOT_LINKED') return askContact(ctx, lang, w.notLinked);
  // Kanalga obuna majburiy (egasi 2026-12-08): tugma kanalni ochadi, obunadan keyin raqam qayta yuboriladi
  if (e.code === 'CHANNEL_REQUIRED') {
    const url = e.url ?? 'https://t.me/yuksaroy_uzbekistan';
    return ctx.reply(`${pre}${esc(w.channel)}`, { ...html, ...Markup.inlineKeyboard([[Markup.button.url(w.channelCta, url)]]) });
  }
  if (e.code === 'SUBSCRIPTION_REQUIRED') {
    const price = e.priceSom ? ` ${w.price(e.priceSom.toLocaleString('ru-RU').replace(/\s/g, ' '))}` : '';
    // Obuna sahifasi ikki tomonda ikki xil yo'lda: Mini App da /tg/subscription,
    // saytda /dashboard/subscription. Oldin ikkalasi uchun ham ikkinchisi berilardi,
    // ya'ni Mini App tugmasi mavjud bo'lmagan /tg/dashboard/subscription ga olib borardi.
    const rows = rowsOf([[appBtn(w.subscribeCta, '/subscription', lang, '/dashboard/subscription')]]);
    return ctx.reply(`${pre}${esc(w.subscribe + price)}`, { ...html, ...(rows.length ? Markup.inlineKeyboard(rows) : {}) });
  }
  return ctx.reply(`${pre}${esc(w.err[e.code] ?? w.err.generic!)}`, html);
}

/**
 * Yo'l satrlari (obunachiga): yuklangan joy va sana, manzil, yuk, oxirgi 5 qadam.
 * Obunasizga bitta "obunada ko'rinadi" satri, yo'l bo'lmasa hech narsa.
 */
function tripLines(lang: Lang, r: WagonRes): string[] {
  const w = W[lang];
  const t = r.trip;
  if (!t && !(r.timeline && r.timeline.length > 1)) return r.locked ? ['', `<i>${esc(w.locked)}</i>`] : [];
  const out: string[] = [''];
  if (t?.from) out.push(`${w.from}: <b>${esc(t.from)}</b>${t.loadDate ? ` · ${esc(t.loadDate)}` : ''}`);
  if (t?.dest) out.push(`${w.dest}: <b>${esc(t.dest)}</b>`);
  if (t?.cargo) out.push(`${w.cargo}: <b>${esc(t.cargo)}</b>${t.weightT ? ` · ${t.weightT} t` : ''}`);
  const steps = (r.timeline ?? []).slice(0, 5);
  if (steps.length > 1) {
    out.push('', `${w.steps}:`);
    for (const s of steps) out.push(`${esc(dayOf(s.date))} · ${esc(s.station ?? w.stationUnknown)}${s.op ? ` · ${esc(s.op)}` : ''}`);
  }
  return out;
}

/**
 * Kvota satri: obunasizga qolgan bepul qidiruv, obunachiga bugungi qolgan qidiruv
 * (kunlik chegara, egasi qarori 2026-11-28). API eski bo'lsa (son kelmasa) obunachiga satr yo'q.
 */
const quotaLine = (lang: Lang, r: WagonRes) => {
  const q = r.quota;
  if (!q.subscriber) return W[lang].quotaFree(Math.max(0, q.freeTotal - q.freeUsed));
  return typeof q.dailyLimit === 'number' ? W[lang].quotaSub(Math.max(0, q.dailyLimit - (q.dailyUsed ?? 0)), q.dailyLimit) : null;
};

/**
 * Vagon(lar) qayerda. Bitta raqam: avvalgi katta javob. Bir nechta (WAGON_BATCH_MAX gacha):
 * har biri bitta qator bitta xabarda. Raqamlar ketma-ket so'raladi va birinchi xatoda
 * to'xtaydi (obuna devori, chegara, manba): qolganlari "qidirilmadi" bo'lib qoladi, saytdagidek.
 */
async function wagons(ctx: Context, list: { ok: string[]; bad: string[] }, lang: Lang) {
  const w = W[lang];
  const nos = list.ok.slice(0, WAGON_BATCH_MAX);
  const notes = [
    list.bad.length ? esc(w.invalid(list.bad.join(', '))) : null,
    list.ok.length > WAGON_BATCH_MAX ? esc(w.tooMany(WAGON_BATCH_MAX)) : null,
  ].filter((x): x is string => x !== null);

  if (nos.length === 1) {
    const x = await lookupWagon(ctx, nos[0]!);
    if ('e' in x) return replyWagonErr(ctx, lang, x.e, notes.join('\n'));
    const r = x.r;
    if (!r.found || !r.current) return ctx.reply([...notes, esc(w.notFound(r.wagonNo))].join('\n\n'), { parse_mode: 'HTML' });
    const c = r.current;
    const lines = [
      ...(notes.length ? [...notes, ''] : []),
      `<b>${esc(c.station ?? w.stationUnknown)}</b>`,
      `${w.current} · ${esc(r.wagonNo)}`,
      `${w.state[c.state]} · ${w.date}: ${esc(dayOf(c.date))}`,
      ...tripLines(lang, r),
    ];
    const q = quotaLine(lang, r);
    if (q) lines.push('', q);
    return ctx.reply(lines.join('\n'), { parse_mode: 'HTML', link_preview_options: { is_disabled: true } });
  }

  const rows: string[] = [];
  let last: WagonRes | null = null;
  let stop: WagonErr | null = null;
  for (const no of nos) {
    if (stop) { rows.push(`${esc(no)} · ${w.rowSkipped}`); continue; }
    const x = await lookupWagon(ctx, no);
    if ('e' in x) {
      // Telefon bog'lanmagan: natija yo'q, darhol kontakt tugmasi
      if (x.e.code === 'NOT_LINKED') return replyWagonErr(ctx, lang, x.e);
      stop = x.e; rows.push(`${esc(no)} · ${w.rowSkipped}`); continue;
    }
    last = x.r;
    const c = x.r.found ? x.r.current : null;
    rows.push(c
      ? `<b>${esc(x.r.wagonNo)}</b> · ${esc(c.station ?? w.stationUnknown)} · ${w.state[c.state]} · ${esc(dayOf(c.date))}`
        // Obunachiga qisqa yo'l: qayerdan -> qayerga · yuk
        + (x.r.trip ? `\n   ${esc([x.r.trip.from, x.r.trip.dest].filter(Boolean).join(' → '))}${x.r.trip.cargo ? ` · ${esc(x.r.trip.cargo)}` : ''}` : '')
      : `<b>${esc(x.r.wagonNo)}</b> · ${w.rowNotFound}`);
  }
  const head = [...(notes.length ? [...notes, ''] : []), ...rows].join('\n');
  if (stop) return replyWagonErr(ctx, lang, stop, head);
  const q = last ? quotaLine(lang, last) : null;
  return ctx.reply(q ? `${head}\n\n${q}` : head, { parse_mode: 'HTML', link_preview_options: { is_disabled: true } });
}

// ── Konsultatsiya va Hamroh (egasi 2026-12-05) ──
// So'roq va yozishma holati API da (bot qayta ishga tushsa ham yo'qolmaydi). Bot faqat uzatadi va yuboradi:
// API qaytargan xabarlarni (out) o'zi jo'natadi, chunki API dagi sendTelegram chatga soatiga 5 xabar bilan cheklangan.

type KsBtn = { text: string; data: string };
type KsReply = { handled: boolean; reply?: string; buttons?: KsBtn[][]; keyboard?: string[][]; removeKeyboard?: boolean; out?: { chatId: string; text: string; buttons?: KsBtn[][] }[]; expect?: { mode: 'reply' | 'price'; id: string } };
// Super admin "Javob yozish" yoki "Narx" bosgan: keyingi matni shu so'rovga ketadi (ponytail: xotirada, qayta ishga tushsa tugma qayta bosiladi)
const adminMode = new Map<number, { mode: 'reply' | 'price'; id: string }>();
const kb = (b?: KsBtn[][]) => (b?.length ? Markup.inlineKeyboard(b.map((row) => row.map((x) => Markup.button.callback(x.text, x.data)))) : undefined);

async function ks(path: string, body: Record<string, unknown>): Promise<KsReply | null> {
  try {
    const r = await api(`/consult/internal/${path}`, { method: 'POST', headers: { 'x-internal-secret': env.INTERNAL_SECRET }, body: JSON.stringify(body) });
    return r.ok ? ((await r.json()) as KsReply) : null;
  } catch { return null; }
}

/** API javobini bajaradi: shu chatga javob, boshqalarga xabarlar, super admin rejimi. */
async function ksDo(ctx: Context, r: KsReply) {
  // Tayyor javoblar oddiy klaviaturada: bosilgani matn bo'lib keladi. Tasdiqlash bosqichida inline tugmalar
  const extra = r.buttons?.length ? kb(r.buttons)
    : r.keyboard?.length ? Markup.keyboard(r.keyboard).resize().oneTime()
      : r.removeKeyboard ? Markup.removeKeyboard() : undefined;
  if (r.reply && ctx.chat) await ctx.reply(r.reply, extra);
  for (const o of r.out ?? []) {
    try { await bot.telegram.sendMessage(o.chatId, o.text, kb(o.buttons)); } catch (e) { console.error('bot: konsult xabari yetmadi', o.chatId, e instanceof Error ? e.message : e); }
  }
  if (r.expect && ctx.chat) adminMode.set(ctx.chat.id, r.expect);
}

async function ksStart(ctx: Context, kind: 'CONSULT' | 'HAMROH') {
  if (!ctx.chat || !ctx.from) return;
  const lang = langOf(ctx.from.language_code);
  const name = [ctx.from.first_name, ctx.from.last_name].filter(Boolean).join(' ').slice(0, 80);
  const r = await ks('start', { chatId: String(ctx.chat.id), lang, kind, name });
  return r ? ksDo(ctx, r) : ctx.reply(T[lang].down);
}

// ── Kirish oqimi ──

// Biz kontakt so'ragan chatlar; ro'yxatda yo'q kontakt = Mini App requestContact
// ponytail: xotirada, bot qayta ishga tushsa eski keyboard kontakt ham "ilova" deb qabul qilinadi
const asked = new Set<number>();
const askContact = (ctx: Context, lang: Lang, text: string) => {
  if (ctx.chat) asked.add(ctx.chat.id);
  return ctx.reply(text, Markup.keyboard([Markup.button.contactRequest(T[lang].contactBtn)]).oneTime().resize());
};

bot.start(async (ctx) => {
  const payload = ctx.payload?.trim();
  if (payload?.startsWith('login_')) pendingToken.set(ctx.chat.id, payload.slice('login_'.length));
  const lang = langOf(ctx.from.language_code);
  report(ctx, 'bot.start', { start: payload?.startsWith('login_') ? 'login' : payload ? payload.slice(0, 32) : undefined });
  await ctx.reply(T[lang].welcome, appKeyboard(lang));
  // Telefon faqat saytga kirish havolasi bilan kelganda so'raladi: oddiy /start da ortiqcha qadam edi.
  // Mini App telefonni o'zi bir tugma bilan so'raydi, bot vagon qidiruvida kerak bo'lsa so'raydi (NOT_LINKED).
  if (payload?.startsWith('login_')) await askContact(ctx, lang, T[lang].askPhone);
  // Vagon qidiruvi devoridan (saytdagi 'Botga ulaning', 2026-12-08): telefon darhol so'raladi, tasdiqlansa akkaunt botga ulanadi
  if (payload === 'link') await askContact(ctx, lang, T[lang].askPhone);
  // Mini App dagi "Mutaxassis maslahati" va "Hamroh" kartalari botni shu belgilar bilan ochadi
  if (payload === 'konsult' || payload === 'hamroh') await ksStart(ctx, payload === 'hamroh' ? 'HAMROH' : 'CONSULT');
});

bot.on('contact', async (ctx) => {
  const c = ctx.message.contact;
  const lang = langOf(ctx.from.language_code);
  // Boshqa odamning kontaktini yuborib bo'lmaydi: raqam egasi shu foydalanuvchi bo'lishi shart
  if (c.user_id !== ctx.from.id) {
    return ctx.reply(T[lang].ownContactOnly);
  }
  const linkToken = pendingToken.get(ctx.chat.id);
  const fromApp = !asked.has(ctx.chat.id);
  let res: Response;
  try {
    res = await api('/auth/internal/telegram/link', {
      method: 'POST',
      headers: { 'x-internal-secret': env.INTERNAL_SECRET },
      body: JSON.stringify({ chatId: String(ctx.chat.id), phone: c.phone_number, username: ctx.from.username ?? null, linkToken }),
    });
  } catch {
    // Tarmoq yoki API tushib qolgan: foydalanuvchi aybdor emas, tugma qoladi
    return ctx.reply(T[lang].down);
  }
  pendingToken.delete(ctx.chat.id);
  asked.delete(ctx.chat.id);
  if (!res.ok) return ctx.reply(T[lang].linkFailed, Markup.removeKeyboard());
  if (fromApp) return ctx.reply(T[lang].linkedApp);

  const r = (await res.json().catch(() => ({ codeSent: false }))) as { codeSent: boolean };
  await ctx.reply(
    r.codeSent ? T[lang].linkedCode : T[lang].linkedNoCode,
    Markup.removeKeyboard(),
  );
});

bot.command('help', (ctx) => { report(ctx, 'bot.help'); return ctx.reply(T[langOf(ctx.from.language_code)].help); });
bot.command('app', (ctx) => { report(ctx, 'bot.app'); const lang = langOf(ctx.from.language_code); return ctx.reply(T[lang].appHint, appKeyboard(lang)); });

// /qidir matn: 'text' dan oldin ro'yxatga olinadi, aks holda umumiy matn ushlab qoladi
bot.command('qidir', (ctx) => {
  const lang = langOf(ctx.from.language_code);
  const q = ctx.payload.trim();
  if (q) report(ctx, 'bot.search', { text: q.slice(0, 200) });
  return q ? search(ctx, q, lang) : ctx.reply(T[lang].hint);
});

bot.command('vagon', (ctx) => {
  const lang = langOf(ctx.from.language_code);
  const q = ctx.payload.trim();
  if (!q) return ctx.reply(W[lang].hint);
  // Raqam shakli serverda ham tekshiriladi; bu yerda tekshirish bekor chaqiruvni to'xtatadi
  const list = wagonNosOf(q);
  return list ? wagons(ctx, list, lang) : ctx.reply(W[lang].err.WAGON_NO_INVALID!);
});

bot.command('konsult', (ctx) => ksStart(ctx, 'CONSULT'));
bot.command('hamroh', (ctx) => ksStart(ctx, 'HAMROH'));
bot.command('bekor', async (ctx) => {
  adminMode.delete(ctx.chat.id);
  const r = await ks('cancel', { chatId: String(ctx.chat.id) });
  if (r?.handled) return ksDo(ctx, r);
  return ctx.reply(T[langOf(ctx.from.language_code)].help);
});

bot.on('callback_query', async (ctx) => {
  const data = 'data' in ctx.callbackQuery ? ctx.callbackQuery.data : '';
  if (!data?.startsWith('ks:') || !ctx.chat) return ctx.answerCbQuery();
  await ctx.answerCbQuery();
  // Mijoz tugmalari bir marta bosiladi: ikki marta tasdiqlash yoki baho berish bo'lmasin
  if (/^ks:(ok|edit|agree|talk|rate):/.test(data)) { try { await ctx.editMessageReplyMarkup(undefined); } catch { /* eski xabar */ } }
  const r = await ks('callback', { chatId: String(ctx.chat.id), data });
  if (r) await ksDo(ctx, r);
});

// Erkin matn: login kutilayotgan bo'lsa kontakt so'raymiz, aks holda qidiruv
bot.on('text', async (ctx) => {
  // Bir marta so'raladi va qulf bo'shatiladi: tashlab ketilgan kirish havolasi
  // shu chat uchun erkin qidiruvni butunlay o'chirib qo'yardi
  const lang = langOf(ctx.from.language_code);
  if (pendingToken.has(ctx.chat.id)) { pendingToken.delete(ctx.chat.id); return askContact(ctx, lang, T[lang].askPhoneLogin); }
  const q = ctx.message.text.trim();
  if (q.startsWith('/')) return ctx.reply(T[lang].help);
  // Super admin javobi yoki narxi
  const am = adminMode.get(ctx.chat.id);
  if (am) {
    adminMode.delete(ctx.chat.id);
    const r = await ks('admin-text', { chatId: String(ctx.chat.id), id: am.id, mode: am.mode, text: q });
    if (r?.handled) return ksDo(ctx, r);
  }
  // Faol konsultatsiya bo'lsa matn unga ketadi (so'roq yoki mutaxassis bilan yozishma), aks holda qidiruv
  const kr = await ks('message', { chatId: String(ctx.chat.id), text: q });
  if (kr?.handled) return ksDo(ctx, kr);
  // Yalang'och raqam(lar) terminal qidiruvi uchun ma'no bermaydi: ular vagon raqamlari
  const list = wagonNosOf(q);
  if (list) return wagons(ctx, list, lang);
  report(ctx, 'bot.search', { text: q.slice(0, 200) });
  return search(ctx, q, lang);
});

bot.catch((err, ctx) => {
  console.error('bot xatosi:', ctx.updateType, err);
});

// ── Buyruqlar menyusi ──

// Telegram dagi "/" menyusi. Tartib shu ro'yxatdagidek ko'rinadi: avval kirish,
// keyin eng ko'p so'raladigan vagon qidiruvi.
// ponytail: scripts/setup-profile.mjs dagi CMDS endi ortiqcha (u qo'lda ishga tushirilardi
// va hech kim tushirmagan, shuning uchun menyu bo'sh edi). Keyingi tegishda o'sha fayldan
// faqat CMDS loop i o'chirilsin, nom va tavsif o'rnatish o'sha yerda qolaveradi.
const CMD_ORDER = ['start', 'vagon', 'hamroh', 'konsult', 'qidir', 'app', 'help'] as const;
// Tavsif kichik harfdan boshlanadi (Telegram menyusidagi odat) va 256 belgidan qisqa.
// Uchta til bitta jadvalda: kalitlar tipdan kelib chiqib aynan teng bo'lishga majbur.
const CMD_DESC: Record<Lang, Record<(typeof CMD_ORDER)[number], string>> = {
  uz: {
    start: 'boshlash va telefon raqamini tasdiqlash',
    vagon: 'vagon qayerda, masalan: /vagon 24567890',
    hamroh: "yukni boshidan oxirigacha biz olib boramiz",
    konsult: 'temir yo\'l yuki bo\'yicha mutaxassis maslahati',
    qidir: 'terminal qidirish, masalan: /qidir Andijonda tushirish',
    app: 'mini ilovani ochish',
    help: 'bot nima qiladi',
  },
  ru: {
    start: 'начать и подтвердить номер телефона',
    vagon: 'где вагон, например: /vagon 24567890',
    hamroh: 'ведем вашу перевозку от начала до конца',
    konsult: 'консультация специалиста по ж/д грузам',
    qidir: 'поиск терминала, например: /qidir выгрузка в Андижане',
    app: 'открыть мини-приложение',
    help: 'что умеет бот',
  },
  en: {
    start: 'start and confirm your phone number',
    vagon: 'where is my wagon, e.g. /vagon 24567890',
    hamroh: 'we handle your rail shipment end to end',
    konsult: 'expert advice on rail freight',
    qidir: 'find a terminal, e.g. /qidir unloading in Andijan',
    app: 'open the Mini App',
    help: 'what this bot does',
  },
};

/**
 * Buyruqlar ro'yxatini Telegram ga yozadi.
 *
 * Har til alohida chaqiriladi, chunki Telegram ro'yxatni mijozning language_code iga
 * qarab tanlaydi. Tilsiz chaqiruv sukut nusxa: mijoz tiliga ro'yxat topilmasa shu
 * ko'rinadi, bizda u uz.
 *
 * Xato butun botni yiqitmaydi: ro'yxat eskirgan bo'lsa ham bot javob berishi kerak,
 * shuning uchun har chaqiruv o'z catch i bilan va faqat console ga yoziladi.
 */
/** Bot profilidagi matn: short = profil ostida (120 belgigacha), long = START dan oldin ko'rinadigan oyna (512 gacha). */
const BOT_ABOUT: Record<Lang, { short: string; long: string }> = {
  uz: {
    short: "Temir yo'l yuki: vagon qayerda, vagon va ekspeditor topish, Hamroh: yukni boshidan oxirigacha olib boramiz.",
    long: "YukSaroy: temir yo'l yuki uchun yordamchi.\n\n- Vagon qayerda: raqamni yozing, stansiya va yuk chiqadi\n- Import, eksport, ichki: so'rov yozing, tasdiqlangan vagon egalari, ekspeditor va deklarantlar narx taklif qiladi\n- Hamroh: yukingizni topshiring, vagon, yuklash, tarif, hujjat va tushirishni biz olib boramiz\n- Mutaxassis maslahati\n\nBoshlash uchun START ni bosing.",
  },
  ru: {
    short: 'Ж/д грузы: где вагон, поиск вагонов и экспедиторов, Hamroh: ведем перевозку от начала до конца.',
    long: 'YukSaroy: помощник по ж/д грузам.\n\n- Где вагон: введите номер, увидите станцию и груз\n- Импорт, экспорт, внутренние: оставьте заявку, проверенные владельцы вагонов, экспедиторы и декларанты предложат цену\n- Hamroh: передайте груз, вагоны, погрузку, тариф, документы и выгрузку ведем мы\n- Консультация специалиста\n\nНажмите START, чтобы начать.',
  },
  en: {
    short: 'Rail freight: where is my wagon, find wagons and forwarders, Hamroh: we run your shipment end to end.',
    long: 'YukSaroy: your rail freight assistant.\n\n- Where is my wagon: type the number, see the station and cargo\n- Import, export, domestic: post a request, verified wagon owners, forwarders and customs brokers send prices\n- Hamroh: hand over the cargo, we handle wagons, loading, tariff, documents and unloading\n- Expert advice\n\nTap START to begin.',
  },
};

const setCommands = async () => {
  for (const lang of [null, 'uz', 'ru', 'en'] as const) {
    const commands = CMD_ORDER.map((command) => ({ command, description: CMD_DESC[lang ?? 'uz'][command] }));
    try {
      await bot.telegram.setMyCommands(commands, lang ? { language_code: lang } : undefined);
    } catch (e) {
      console.error('bot: setMyCommands', lang ?? 'default', e);
    }
  }
  /*
   * Chat pastidagi menyu tugmasi Mini App ni ochadi (egasi qarori 2026-11-29: botga kirgan odam
   * ilovani bir bosishda ochsin). Faqat ommaviy https manzilda: aks holda Telegram rad etadi va
   * sukut "/" menyusi qoladi. Xato botni yiqitmaydi.
   */
  // Bot profili tavsifi (egasi 2026-12-05): eskisi faqat "saytga kirish kodi" haqida edi
  for (const lang of [null, 'uz', 'ru', 'en'] as const) {
    const d = BOT_ABOUT[lang ?? 'uz'];
    try {
      await bot.telegram.setMyDescription(d.long, lang ?? undefined);
      await bot.telegram.setMyShortDescription(d.short, lang ?? undefined);
    } catch (e) {
      console.error('bot: setMyDescription', lang ?? 'default', e);
    }
  }
  if (WEB_APP) {
    try {
      await bot.telegram.setChatMenuButton({ menuButton: { type: 'web_app', text: 'YukSaroy', web_app: { url: APP_URL } } });
    } catch (e) {
      console.error('bot: setChatMenuButton', e);
    }
  }
};

// launch() promise'i to'xtaganda bajariladi: shuning uchun "ishga tushdi" xabari callbackda,
// xato esa ushlanadi (aks holda jim yiqilardi). Buyruqlar ro'yxati ham shu callbackda:
// launch() token ni tekshirgandan keyin bir marta yoziladi va kutilmaydi, shuning uchun
// polling boshlanishi kechikmaydi.
bot.launch(() => { console.log('bot: polling'); void setCommands(); }).catch((e) => { console.error('bot: launch failed', e); process.exit(1); });
process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));
