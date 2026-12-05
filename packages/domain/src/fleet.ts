// Vagon operatori ish joyi (egasi 2026-12-05): park ma'lumotidan qaror uchun yordamchi qoidalar.
import type { WagonType } from './listing';

/**
 * Vagon turi 8 xonali raqamning birinchi raqamidan (1520 mm tizimidagi raqamlash): 2 yopiq, 4 platforma,
 * 6 yarim vagon, 7 sisterna, 8 izotermik. 5 (xususiy), 9 (boshqa: xopper, sementovoz) va qolganlari turini
 * raqam aytmaydi: null (taxmin qilinmaydi).
 */
export function wagonTypeByNo(no: string): WagonType | null {
  if (!/^\d{8}$/.test(no)) return null;
  return ({ '2': 'COVERED', '4': 'PLATFORM', '6': 'GONDOLA', '7': 'TANK', '8': 'REFRIGERATOR' } as Record<string, WagonType>)[no[0]!] ?? null;
}

/** Tutuq belgilari, qo'shtirnoq, qavs, tinish va bo'shliq: stansiya kalitida tashlanadi. */
const APOS = [0x2bb, 0x2bc, 0x2018, 0x2019, 0xab, 0xbb].map((c) => String.fromCharCode(c)).join('');
const NOISE = new RegExp(`[${APOS}'"().,\\-\\s\`]`, 'g');

/**
 * Stansiya nomi kaliti: spravkadagi (kirill) va so'rovdagi (lotin yoki kirill) nomlar bitta stansiyaga
 * tushishi uchun. Kichik harf, e/yo bir xil, tutuq belgi, bo'shliq va tinish belgilari tashlanadi.
 */
export function stationKey(name: string | null | undefined): string {
  return (name ?? '').toLowerCase().replace(/ё/g, 'е').replace(NOISE, '');
}

/**
 * Vagon rodi (egasi 2026-12-05: "operatorda o'z vagonining rodi ham bo'lsin, filtr ПВ, КР, ЦЕМ"): spravkadagi qisqa kod,
 * temiryo'lchilar shu kod bilan aytadi. To'liq nomi faqat izoh (title) uchun; ro'yxatda yo'q kod o'zicha qoladi.
 */
export const ROD_NAMES: Record<string, { uz: string; ru: string; en: string }> = {
  'ПВ': { uz: 'Yarim vagon', ru: 'Полувагон', en: 'Gondola' }, 'КР': { uz: 'Yopiq vagon', ru: 'Крытый', en: 'Covered wagon' },
  'ЦИС': { uz: 'Sisterna', ru: 'Цистерна', en: 'Tank' }, 'ПЛ': { uz: 'Platforma', ru: 'Платформа', en: 'Flat wagon' },
  'ФИТ': { uz: 'Fitingli platforma', ru: 'Фитинговая платформа', en: 'Container flat' }, 'ЦЕМ': { uz: 'Sementovoz', ru: 'Цементовоз', en: 'Cement hopper' },
  'ЗЕР': { uz: 'Donovoz', ru: 'Зерновоз', en: 'Grain hopper' }, 'ХОП': { uz: 'Xopper', ru: 'Хоппер', en: 'Hopper' },
  'МВЗ': { uz: 'Mineralovoz', ru: 'Минераловоз', en: 'Mineral hopper' }, 'ДУМ': { uz: 'Dumpkar', ru: 'Думпкар', en: 'Dump wagon' },
  'РЕФ': { uz: 'Refrijerator', ru: 'Рефрижератор', en: 'Refrigerated' }, 'АВТ': { uz: 'Avtomobilevoz', ru: 'Автомобилевоз', en: 'Car carrier' },
  'ТР': { uz: 'Transportyor', ru: 'Транспортёр', en: 'Heavy-load wagon' }, 'ПР': { uz: 'Boshqa', ru: 'Прочие', en: 'Other' },
};

/** Park rodlari soni bo'yicha (ko'pi oldinda); rodi noma'lum vagon sanalmaydi. */
export function rodCounts(ws: { rod?: string }[]): [string, number][] {
  const c = new Map<string, number>();
  for (const w of ws) if (w.rod) c.set(w.rod, (c.get(w.rod) ?? 0) + 1);
  return [...c.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

/** Park nazoratida kerak bo'lgan vagon maydonlari (spravka qatori). */
export type FleetRow = {
  no: string; station: string; op: string; loaded: boolean; dest: string; loadDate: string; train: string; opAt: number | null; idleDays: number | null;
};

/**
 * Nazorat toifalari (egasi 2026-12-05: "vagon operatoriga parkni boshqarish uchun nima kerak bo'lsa"):
 *  - thrown: poyezd stansiyada tashlab ketilgan (spravka operatsiyasi "Бросание п-да");
 *  - siding: mijoz yo'lida (yuklash, tushirish, kirish yo'liga topshirish) 2 sutkadan ortiq: ijara puli;
 *  - loadedIdle: yuklangan, poyezdda emas, oxirgi operatsiyadan 2 sutkadan ortiq;
 *  - emptyIdle: bo'sh, 3 sutkadan ortiq (avvalgi qoida);
 *  - longTrip: yuklanganiga 12 kundan ortiq, hali manzilda tushirilmagan;
 *  - faulty: nosoz yoki ta'mirda.
 * Bitta vagon bir nechta toifaga tushishi mumkin (masalan, tashlab ketilgan va uzoq yo'lda).
 */
export const FLEET_ISSUES = ['thrown', 'siding', 'loadedIdle', 'emptyIdle', 'longTrip', 'faulty'] as const;
export type FleetIssue = (typeof FLEET_ISSUES)[number];
export const FLEET_LIMITS = { siding: 2, loadedIdle: 2, emptyIdle: 3, longTrip: 12 } as const;

const DAY = 86_400_000;
/** Oxirgi operatsiyadan beri sutka (spravka vaqtiga nisbatan, kasr bilan). */
export function opDays(w: Pick<FleetRow, 'opAt'>, ref: number): number | null {
  return w.opAt ? Math.max(0, (ref - w.opAt) / DAY) : null;
}
const isThrown = (op: string) => /^Бросание/i.test(op);
const isSiding = (op: string) => /Погрузка|Выгрузка|подъез|СПВ/i.test(op);
const isFaulty = (op: string) => /в неиспр|ремонт|забрак|неисправ/i.test(op) && !/^Из неиспр/i.test(op);

export function fleetIssuesOf(w: FleetRow, ref: number): FleetIssue[] {
  const d = opDays(w, ref) ?? 0;
  const out: FleetIssue[] = [];
  if (isThrown(w.op)) out.push('thrown');
  if (isSiding(w.op) && d >= FLEET_LIMITS.siding) out.push('siding');
  if (w.loaded && !w.train && !isSiding(w.op) && d >= FLEET_LIMITS.loadedIdle) out.push('loadedIdle');
  if (!w.loaded && !w.train && (w.idleDays ?? d) >= FLEET_LIMITS.emptyIdle) out.push('emptyIdle');
  if (w.loaded && w.loadDate) {
    const t = Date.parse(`${w.loadDate}T00:00:00Z`);
    if (Number.isFinite(t) && (ref - t) / DAY >= FLEET_LIMITS.longTrip) out.push('longTrip');
  }
  if (isFaulty(w.op)) out.push('faulty');
  return out;
}

/** Toifa bo'yicha soni; bosh sahifa va kunlik xabar uchun. */
export function fleetIssueCounts(ws: FleetRow[], ref: number): Record<FleetIssue, number> {
  const c = Object.fromEntries(FLEET_ISSUES.map((k) => [k, 0])) as Record<FleetIssue, number>;
  for (const w of ws) for (const k of fleetIssuesOf(w, ref)) c[k]++;
  return c;
}

/** Spravka operatsiyasi o'zbekchada (keng tarqalganlari); topilmasa asl matn. */
const OP_UZ: [RegExp, string][] = [
  [/^Искл\. из поезда/i, 'Poyezddan ajratildi'], [/^Отправ\. поезда/i, 'Poyezd jo\'nadi'], [/^Включ\. в поезд/i, 'Poyezdga qo\'shildi'],
  [/^Бросание/i, 'Poyezd stansiyada tashlab ketildi'], [/^Кор-ка свед/i, 'Ma\'lumot tuzatildi'], [/^Прибытие/i, 'Stansiyaga keldi'],
  [/^Выгрузка/i, 'Tushirilmoqda (mijoz yo\'lida)'], [/^Погрузка/i, 'Yuklanmoqda (mijoz yo\'lida)'], [/^Изменение индекса/i, 'Poyezd indeksi o\'zgardi'],
  [/^Из неиспр/i, 'Nosozdan ishchi parkka'], [/^Сдача на подъез/i, 'Kirish yo\'liga topshirildi'], [/^Подг\.сдачи на СПВ/i, 'Topshirishga tayyorlanmoqda'],
  [/^Подг\.приема на СПВ/i, 'Qabulga tayyorlanmoqda'], [/^Прием с подъез/i, 'Kirish yo\'lidan qabul qilindi'], [/^Из резерва/i, 'Zaxiradan ishchi parkka'],
  [/^Прием ваг\.на гос/i, 'Davlatga qabul qilindi'], [/^Включ\. нов\.ваг/i, 'Yangi vagon kiritildi'],
];
export function opLabelUz(op: string): string {
  for (const [re, s] of OP_UZ) if (re.test(op)) return s;
  return op;
}

/** Oqim uchun vagon maydonlari: qayerdan (yuklangan stansiya), hozir qayerda, qayerga. */
export type FlowRow = { no: string; station: string; from: string; dest: string; loaded: boolean; cargo: string; train: string; destCountry?: string };
/**
 * Bitta yo'nalish: from -> to, yuklangan yoki bo'sh (bo'sh yurish). arrived: manzilga yetgan (hozir to da),
 * inTrain: poyezdda harakatda; now: hozir turgan stansiyalar (ko'pi oldinda), cargo: yuklar.
 */
export type FleetFlow = {
  from: string; to: string; loaded: boolean; wagons: number; inTrain: number; arrived: number;
  /** Manzil davlati (UZ, KZ...; d-railway bermasa bo'sh). */
  country: string;
  now: [string, number][]; cargo: [string, number][]; nos: string[];
};

/**
 * Vagon oqimi (egasi 2026-12-05: "d-railway «Yuk turlari»dagi oqim kabi, mo'ljal olishga qulay"):
 * yuklangan vagon yuklangan stansiyasidan (bo'lmasa turgan joyidan) manziliga; bo'sh vagon turgan joyidan
 * bo'sh yurish manziliga. Manzili yo'q yoki o'sha stansiyaning o'zi bo'lgan vagon oqim emas (turibdi).
 * Stansiyalar stationKey bo'yicha birlashadi, nom birinchi uchragan yozilishda.
 */
export function fleetFlows(ws: FlowRow[]): FleetFlow[] {
  const by = new Map<string, FleetFlow & { _now: Map<string, number>; _cargo: Map<string, number> }>();
  for (const w of ws) {
    const from = w.loaded ? (w.from || w.station) : w.station;
    const fk = stationKey(from);
    const tk = stationKey(w.dest);
    if (!fk || !tk || fk === tk) continue;
    const k = `${w.loaded ? 1 : 0}|${fk}|${tk}`;
    let f = by.get(k);
    if (!f) {
      f = { from, to: w.dest, loaded: w.loaded, country: w.destCountry ?? '', wagons: 0, inTrain: 0, arrived: 0, now: [], cargo: [], nos: [], _now: new Map(), _cargo: new Map() };
      by.set(k, f);
    }
    f.wagons++;
    f.nos.push(w.no);
    if (stationKey(w.station) === tk) f.arrived++;
    else if (w.train) f.inTrain++;
    if (w.station) f._now.set(w.station, (f._now.get(w.station) ?? 0) + 1);
    if (w.loaded && w.cargo) f._cargo.set(w.cargo, (f._cargo.get(w.cargo) ?? 0) + 1);
  }
  const top = (m: Map<string, number>) => [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return [...by.values()]
    .map(({ _now, _cargo, ...f }) => ({ ...f, now: top(_now), cargo: top(_cargo) }))
    .sort((a, b) => b.wagons - a.wagons || a.from.localeCompare(b.from));
}

/**
 * Spravkadagi yuk nomi (ruscha, katta harf) -> yuk guruhi (CARGO_GROUPS): oqimda yuk turi kartalari uchun.
 * Tartib muhim: konteyner va neft "mahsulot" so'zidan oldin, ko'mir "toshko'mir" qurilish toshidan oldin.
 * Lookbehind va \b ishlatilmaydi (kirillda ishonchsiz).
 */
const CARGO_RULES: [string, RegExp][] = [
  ['CONTAINER', /КОНТЕЙН/],
  // aniq istisnolar: so'z boshqa guruh so'zini o'z ichiga oladi
  ['FOOD', /САХАР|МАСЛО ПОДСОЛН|МАСЛО ХЛОПК|МАСЛА РАСТ|ВИНОМАТ|ВОДЫ МИНЕР|СОЛЬ ПОВАР|СОЛЬ ПИЩ/],
  ['BUILDING', /ЖЕЛЕЗОБЕТ|БЕТОН|ГИПС|КИРПИЧ|СМЕСИ СУХ|ШТУКАТУР|СТРОИТЕЛЬН/],
  ['CHEMICAL', /СОЛЬ ТЕХН/],
  ['TIMBER', /ДРЕВЕС|ДЕРЕВ/],
  ['COAL', /УГОЛ|УГЛИ|КОКС|АНТРАЦИТ/],
  ['OIL', /БЕНЗИН|ДИЗЕЛ|ТОПЛИВ|НЕФТ|МАЗУТ|КЕРОСИН|БИТУМ|СЖИЖ|ПРОПАН|БУТАН|СМАЗОЧ|МОТОРН|ИНДУСТРИАЛЬН|ТРАНСФОРМАТОРН|ТОСОЛ|АНТИФРИЗ|КОНДЕНСАТ|НАФТ|ПИРОЛИЗ|ПАРАФИН|ГАЗОЛИН/],
  ['FERTILIZER', /УДОБР|АММИА|АММОНИ|АММОФОС|СЕЛИТР|КАРБАМИД|ФОСФАТ|КАЛИЙ|КАЛИЯ|КАЛИМАГ|ФОСФОРИТ|МОЧЕВИН/],
  ['CHEMICAL', /КИСЛОТ|СОДА|СЕРА |СЕРА$|ХИМИ|ПОЛИЭТИЛ|ПОЛИМЕР|ПОЛИПРОП|ПОЛИВИНИЛ|СМОЛ|КАУСТ|НАТРИ|ХЛОР|СПИРТ|МЕТАНОЛ|ПЛАСТМАС|ОКСИД|РЕАГЕНТ|ВЗРЫВ|ГЛИКОЛ|МЫЛО|КРАСИТ|КРАСК|БОРА /],
  ['CARS', /АВТОМОБ|ТРАКТОР|МАШИН|ТЕХНИК|ОБОРУДОВ|КОМБАЙН|ЭКСКАВАТ|БУЛЬДОЗ|КОЛЕСН|ЗАПАСН|БУРОВ/],
  ['METAL', /МЕТАЛ|СТАЛЬ|СТАЛИ|ЧУГУН|ПРОКАТ|ЧЕРМЕТ|ЛОМ |ЛОМ$|ЛОМ,|-ЛОМ|ТРУБ|АРМАТУР|ЖЕЛЕЗ|МЕДЬ|МЕДН|ЦИНК|АЛЮМИН|РУД|КОНЦЕНТРАТ|ЗАГОТОВ|КАТАНК|ШТРИПС|ШВЕЛЛЕР|РЕЛЬС|ФЛЮС|ПЕРЕВОД|КРЕСТОВИН|ОКАЛИН|ШЛАКИ МЕТАЛ/],
  ['BUILDING', /ЦЕМЕНТ|КЛИНКЕР|ЩЕБ|ПЕСОК|ПЕСК|ГРАВИ|ИЗВЕСТ|ШИФЕР|СТЕКЛ|ПЛИТ|БЛОК|МРАМОР|ГРАНИТ|КАМЕН|КАМН|ГЛИН|КЕРАМ|ДОЛОМИТ|КВАРЦ|ШЛАК|ГРУНТ|ШПАКЛ|МЕЛ |МЕЛ$|ЗОЛА|ШПАТ/],
  ['GRAIN', /ПШЕНИЦ|ЗЕРН|ЯЧМЕН|КУКУРУЗ|РИС |РИС$|МУКА|ОТРУБ|КОРМ|ЖМЫХ|ШРОТ|ОВЕС|СОЯ|ХЛЕБ|СЕМЕН|ГОРОХ|ФАСОЛ/],
  ['COTTON', /ХЛОП|ВОЛОКН|ПРЯЖ|ТКАН|ЛИНТ|ТЕКСТИЛ/],
  ['TIMBER', /ЛЕСОМАТ|ЛЕСН|ЛЕС |ЛЕС$|ДОСК|ФАНЕР|БРЕВ|ПИЛОМАТ|ЦЕЛЛЮЛ|БУМАГ|КАРТОН|ШПАЛЫ ДЕРЕВ/],
  ['FOOD', /РАСТИТЕЛЬН|СОЛЬ|ПРОДОВ|КОНСЕРВ|ФРУКТ|ОВОЩ|КАРТОФ|ЛУК |НАПИТ|ПИВО|ВИНО|МЯС|МОЛОЧ|МАСЛО|ПИЩ|КОНДИТ|ЧАЙ|ЯБЛОК|БАХЧ|ПЛОД|ВОДА/],
];
export function cargoGroupOf(name: string | null | undefined): string {
  const s = (name ?? '').toUpperCase().replace(/Ё/g, 'Е');
  if (!s.trim()) return 'GENERAL';
  for (const [g, re] of CARGO_RULES) if (re.test(s)) return g;
  return 'GENERAL';
}
