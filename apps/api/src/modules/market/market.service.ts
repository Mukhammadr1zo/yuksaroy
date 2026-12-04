import { Injectable } from '@nestjs/common';
import { PAYMENT_TERM_LABELS, RAIL_DIRECTION_LABELS, RAIL_NEED_KIND, RAIL_NEED_LABELS, REGION_LABELS, LISTING_LABELS, SERVICE_TYPE_LABELS, TRUCKS_WORD, uzDateText, uzLocalDate, type PaymentTerm, type RailDirection, type RailNeed, type RegionCode, type WagonType, type SearchLang, type ServiceType, businessScore, cleanDetails, cleanPrices, medianHours, profileCompleteness } from '@yuksaroy/domain';
import { env } from '../../common/env';
import { logFanout } from '../../common/fanout';
import { PrismaService } from '../../common/prisma.service';
import { esc, notifyBoth, personLabel, sendTelegram, webUrl } from '../../common/telegram';
import { NotificationsService, type NotificationKind } from '../notifications/notifications.service';
import { isListed, notifyRegions } from './market.rules';
import { watchers } from '../watch/watchers';

export type RequestRow = {
  id: string; no: string; board: string; serviceType: string | null; regionCode: string | null;
  fromRegion: string | null; toRegion: string | null; fromText: string | null; toText: string | null;
  cargoName: string | null; weightT: number | null; loadDate: Date | null; truckType: string | null;
  volumeM3: number | null; trucksCount: number | null; paymentTerm: string | null;
  direction?: string | null; wagonType?: string | null; wagonsCount?: number | null; needs?: string[];
  title: string; description: string; contactPhone: string | null; createdById: string; orgId: string | null;
  status: string; awardedOfferId: string | null; statusToken: string; isDemo: boolean; createdAt: Date; updatedAt: Date;
};
export type OfferRow = { id: string; requestId: string; providerUserId: string; providerOrgId: string | null; priceTiyin: bigint | null; message: string | null; status: string; createdAt: Date };
export type OrgRef = { id: string; name: string; slug: string | null; kycStatus: string };

/**
 * Ochiq javob: telefon va token yo'q, faqat hasPhone. Egasi uchun withPhone = true.
 * Egasiga listed ham: kabinet "so'rovingiz doskada turadi" ni faqat shunda aytadi.
 */
export function requestView(r: RequestRow, offersCount: number, withPhone = false) {
  const { contactPhone, statusToken: _t, ...rest } = r;
  return { ...rest, hasPhone: !!contactPhone?.trim(), ...(withPhone ? { contactPhone, statusUrl: webUrl(`/m/${r.statusToken}`), listed: isListed(r) } : {}), offersCount };
}

/** BigInt -> Number (JSON); tashkilot nomi bo'lsa qo'shiladi. */
export const offerView = (o: OfferRow, orgs: Map<string, OrgRef> = new Map(), users: Map<string, { name: string | null; phoneVerified: boolean; done: number }> = new Map()) => {
  const org = o.providerOrgId ? orgs.get(o.providerOrgId) : undefined;
  const u = users.get(o.providerUserId);
  return {
    ...o, priceTiyin: o.priceTiyin == null ? null : Number(o.priceTiyin),
    providerOrg: org ? { id: org.id, name: org.name, slug: org.slug, kyc: org.kycStatus } : null,
    providerName: org?.name ?? u?.name ?? null,
    // Faqat xaritada yozuv bo'lganda: offerView uch joyda xaritasiz chaqiriladi va
    // u yerda `false` yozilsa raqami tasdiqlangan odam haqida yolg'on aytilardi.
    // Bajarilgan ish soni ham shunday: so'ralmagan joyda 0 yozish "hech narsa qilmagan" degan yolg'on
    ...(u ? { providerPhoneVerified: u.phoneVerified, providerDoneCount: u.done } : {}),
  };
};

const lang = (l: string): SearchLang => (l === 'ru' || l === 'en' ? l : 'uz');
const region = (c: string | null) => (c ? REGION_LABELS[c as RegionCode] ?? c : '');
const svc = (l: string, t: string | null) => (t ? SERVICE_TYPE_LABELS[lang(l)][t as ServiceType] ?? t : '');
/**
 * Yuk qatori: nomi, og'irligi, hajmi, nechta mashina va to'lov sharti.
 * Oluvchining tilida yig'iladi, chunki Telegram xabari har kimga o'z tilida ketadi.
 * Bo'sh maydonlar umuman chiqmaydi.
 */
const cargoLine = (r: RequestRow, l: string) => [
  r.cargoName,
  r.weightT ? `${r.weightT} t` : '',
  r.volumeM3 ? `${r.volumeM3} m3` : '',
  r.trucksCount && r.trucksCount > 1 ? `${r.trucksCount} ${TRUCKS_WORD[lang(l)]}` : '',
  r.paymentTerm ? PAYMENT_TERM_LABELS[lang(l)][r.paymentTerm as PaymentTerm] ?? '' : '',
].filter(Boolean).join(', ');
/**
 * Temir yo'l so'rovi qatori: yo'nalish turi, yuk, vagon turi va soni, qanday yordam kerak.
 * Oluvchining tilida, bo'sh maydonlar chiqmaydi.
 */
const railLine = (r: RequestRow, l: string) => {
  const L = lang(l);
  const wagons = [r.wagonsCount ? String(r.wagonsCount) : '', r.wagonType ? LISTING_LABELS[L].wagonType[r.wagonType as WagonType] ?? r.wagonType : ''].filter(Boolean).join(' ');
  const needs = (r.needs ?? []).map((n) => RAIL_NEED_LABELS[L][n as RailNeed] ?? n).join(', ');
  return [
    r.direction ? RAIL_DIRECTION_LABELS[L][r.direction as RailDirection] ?? '' : '',
    r.cargoName,
    wagons,
    r.weightT ? `${r.weightT} t` : '',
    needs ? `+ ${needs}` : '',
  ].filter(Boolean).join(', ');
};
/** Yuk: viloyatlar; temir yo'l: stansiyalar; xizmat: viloyat. */
const whereOf = (r: RequestRow) =>
  r.board === 'CARGO' ? `${region(r.fromRegion)} -> ${region(r.toRegion)}` : r.board === 'RAIL' ? `${r.fromText ?? ''} -> ${r.toText ?? ''}` : region(r.regionCode);
const whatOf = (r: RequestRow, l: string) => (r.board === 'CARGO' ? cargoLine(r, l) : r.board === 'RAIL' ? railLine(r, l) : svc(l, r.serviceType));
const KIND: NotificationKind = 'market';
/** Telegramdagi "Taklif yuborish" tugmasi matni (shoshilinch so'rovdagi bilan bir xil). */
const OFFER_BTN: Record<SearchLang, string> = { uz: 'Taklif yuborish', ru: 'Предложить', en: 'Make an offer' };
/** So'rov sahifasi: yuk va xizmat har xil joyda ochiladi. */
const hrefOf = (r: { board: string; no: string }) => (r.board === 'CARGO' ? `/cargo/${r.no}` : r.board === 'RAIL' ? `/tg/rail/${r.no}` : `/services/requests/${r.no}`);

/** Bozor uchun umumiy o'qishlar va bildirishnomalar. Xabar yuborish chaqiruvchini kuttirmaydi (void ... .catch). */
@Injectable()
export class MarketService {
  constructor(private readonly prisma: PrismaService, private readonly notifications: NotificationsService) {}

  async orgsOf(rows: { providerOrgId: string | null }[]): Promise<Map<string, OrgRef>> {
    const ids = [...new Set(rows.map((o) => o.providerOrgId).filter((x): x is string => !!x))];
    if (!ids.length) return new Map();
    const orgs = await this.prisma.organization.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, slug: true, kycStatus: true } });
    return new Map(orgs.map((o) => [o.id, o]));
  }

  /**
   * Tashkilotsiz ta'minotchi (haydovchi) haqida: nomi va raqami tasdiqlanganmi.
   * Raqam User qatoriga faqat kod tasdig'idan keyin tushadi, ya'ni uning borligi
   * tasdiqlanganlik belgisi (e'lon kartasidagi qoida bilan bir xil).
   */
  async namesOf(userIds: string[]): Promise<Map<string, { name: string | null; phoneVerified: boolean; done: number }>> {
    const ids = [...new Set(userIds)];
    if (!ids.length) return new Map();
    // Ikkalasi yonma-yon: takliflar ro'yxati bitta javobda to'liq chiqadi
    const [users, done] = await Promise.all([
      this.prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, fullName: true, phone: true } }),
      this.doneCounts(ids),
    ]);
    return new Map(users.map((u) => [u.id, { name: u.fullName, phoneVerified: u.phone != null, done: done.get(u.id) ?? 0 }]));
  }

  /**
   * Bajarilgan ish soni: tanlangan taklifi bajarilgan so'rovda turganlar soni.
   *
   * Yangi ustun yo'q va kesh yo'q: sanoq ustuni saqlansa u eskirar va qayta hisoblash
   * uchun yana admin tugmasi kerak bo'lardi (terminal reytingida shunday bo'lgan).
   * Bitta guruhlash so'rovi butun sahifaga yetadi.
   *
   * ponytail: MarketRequest.status bo'yicha alohida indeks yo'q, ost so'rov jadvalni
   * to'liq ko'rib chiqadi. Jadval yuz minglab qatorga yetganda @@index([status]) qo'yiladi.
   */
  async doneCounts(userIds: string[]): Promise<Map<string, number>> {
    const ids = [...new Set(userIds)];
    if (!ids.length) return new Map();
    const rows = await this.prisma.marketOffer.groupBy({
      by: ['providerUserId'],
      where: { providerUserId: { in: ids }, status: 'AWARDED', request: { status: 'DONE' } },
      _count: { _all: true },
    });
    return new Map(rows.map((r) => [r.providerUserId, r._count._all]));
  }

  /**
   * Xizmat profili balli (domain businessScore): baholar, to'liqlik, javob tezligi, tasdiqlangan kompaniya.
   * Javob tezligi: so'nggi 180 kundagi takliflarda so'rov va taklif orasidagi soatlar medianasi.
   * Baho, tahrir, tasdiq va yangi taklifdan keyin chaqiriladi; qiymat ustunda turadi, ro'yxat shu bo'yicha tartiblanadi.
   */
  async rescoreProfile(id: string): Promise<{ score: number; parts: Record<string, number>; replyHours: number | null } | null> {
    const p = await this.prisma.serviceProfile.findUnique({ where: { id }, include: { org: { select: { kycStatus: true } } } });
    if (!p) return null;
    const replyHours = await this.replyHours(p.userId);
    const completeness = profileCompleteness({ ...p, details: cleanDetails(p.details), prices: cleanPrices(p.prices) });
    const r = businessScore({ ratingAvg: p.ratingAvg, ratingCount: p.ratingCount, completeness, replyHours, verified: p.org?.kycStatus === 'VERIFIED' });
    if (r.score !== p.score) await this.prisma.serviceProfile.update({ where: { id }, data: { score: r.score } });
    return { ...r, replyHours };
  }
  async rescoreUser(userId: string): Promise<void> {
    const ps = await this.prisma.serviceProfile.findMany({ where: { userId }, select: { id: true } });
    for (const p of ps) await this.rescoreProfile(p.id);
  }
  async replyHours(userId: string): Promise<number | null> {
    const since = new Date(Date.now() - 180 * 86_400_000);
    const os = await this.prisma.marketOffer.findMany({ where: { providerUserId: userId, createdAt: { gte: since } }, select: { createdAt: true, request: { select: { createdAt: true } } }, take: 200, orderBy: { createdAt: 'desc' } });
    return medianHours(os.map((o) => o.createdAt.getTime() - o.request.createdAt.getTime()));
  }

  /** Odamning faol xizmat profillari turlari: xizmat so'roviga taklif berish huquqi shundan. */
  async activeServiceTypes(userId: string): Promise<string[]> {
    const rows = await this.prisma.serviceProfile.findMany({ where: { userId, status: 'ACTIVE' }, select: { serviceType: true } });
    return rows.map((r) => r.serviceType);
  }

  /**
   * Foydalanuvchi a'zo bo'lgan TASDIQLANGAN (namuna emas) tashkilotlar turlari: temir yo'l
   * so'roviga taklif berish huquqi shundan (vagon egasi, ekspeditor, deklarant).
   */
  async verifiedKinds(userId: string): Promise<string[]> {
    const ms = await this.prisma.membership.findMany({
      where: { userId, org: { kycStatus: 'VERIFIED', isDemo: false } },
      select: { org: { select: { kinds: true } } },
    });
    return [...new Set(ms.flatMap((m) => m.org.kinds as string[]))];
  }

  /** Tashkilot a'zosimi; a'zo bo'lmasa null (so'rov shaxsiy nomdan ketadi). */
  async memberOrgId(userId: string, orgId: string | null | undefined): Promise<string | null> {
    if (!orgId) return null;
    const m = await this.prisma.membership.findFirst({ where: { userId, orgId }, select: { orgId: true } });
    return m?.orgId ?? null;
  }

  /**
   * Yangi so'rovni kim oladi (recipients) va necha haqiqiy ijrochiga ketdi.
   *
   * So'rov yaratilayotganda, xabardan OLDIN sanaladi: yaratish javobi mijozga haqiqiy sonni
   * aytadi. Jurnal ham shu yerda (logFanout): birorta ham ijrochi bo'lmasa yoki qidiruv yiqilsa
   * adminlar darhol biladi. Xabarning o'zi notifyNew da, fonda.
   */
  async fanout(r: RequestRow): Promise<{ userIds: string[]; sentReal: number | null }> {
    const cargo = r.board === 'CARGO';
    const board = r.board === 'RAIL' ? 'RAIL' : cargo ? 'CARGO' : 'SERVICE';
    return logFanout(this.prisma, this.notifications, {
      entity: 'MarketRequest', id: r.id, no: r.no, createdById: r.createdById, find: () => this.recipients(r),
      board, region: (cargo ? r.fromRegion : null) ?? r.regionCode, type: cargo ? r.truckType : board === 'RAIL' ? r.wagonType ?? null : r.serviceType,
      what: (l) => whatOf(r, l), where: whereOf(r),
    });
  }

  /**
   * Oluvchilar: yuk bo'lsa yuklash viloyati va qo'shnilaridagi (yoki hududsiz) tashuvchi tashkilot
   * a'zolari, mashina e'loni egalari va shu yo'nalishni kuzatayotganlar; xizmat bo'lsa o'sha turdagi
   * faol profil egalari.
   */
  private async recipients(r: RequestRow): Promise<string[]> {
    let userIds: string[];
    if (r.board === 'CARGO') {
      // Yuklash viloyati va qo'shnilari: yuk shu atrofdagi mashinalarga ko'rinadi
      const regions = notifyRegions((r.fromRegion ?? r.regionCode) as RegionCode);
      const [ms, trucks] = await Promise.all([
        // isOwner sharti yo'q: dispetcher ham xabar olishi kerak, yukni u tanlaydi.
        // Namuna tashkilot va bloklangan hisob chetda: ular xabarni o'qimaydi, lekin oluvchi
        // bo'lib sanalardi va hech kimga ketmagan so'rov bir necha odamga ketgandek ko'rinardi
        this.prisma.membership.findMany({
          where: {
            userId: { not: r.createdById }, user: { isActive: true },
            org: { isDemo: false, kinds: { has: 'CARRIER' }, OR: [{ regionCode: { in: regions } }, { regionCode: null }] },
          },
          select: { userId: true }, take: 500,
        }),
        // Mashinasi bor odam tashkilotsiz ham bo'ladi: ro'yxatdan o'tish oqimi haydovchini
        // aynan shaxsiy e'lon berishga yuboradi, lekin unga hech qachon yuk xabari bormasdi.
        // Kuzov turi mos kelsa yoki e'londa ko'rsatilmagan bo'lsa yuboriladi: chatga soatiga
        // 5 xabar chegarasi bor, filtrsiz haydovchi mos yukni o'tkazib yuborardi.
        this.prisma.listing.findMany({
          where: {
            kind: 'TRUCK', status: 'ACTIVE', isDemo: false,
            AND: [
              { OR: [{ serviceRegions: { hasSome: regions } }, { regionCode: { in: regions } }] },
              ...(r.truckType ? [{ OR: [{ truckType: r.truckType }, { truckType: null }] }] : []),
            ],
          },
          select: { ownerUserId: true, orgId: true }, take: 500,
        }),
      ]);
      userIds = await this.notifications.recipients({
        userIds: [...ms.map((m) => m.userId), ...trucks.map((l) => l.ownerUserId)],
        orgIds: trucks.map((l) => l.orgId),
      });
      userIds = userIds.filter((id) => id !== r.createdById);
      // Mashinasi ham, tashuvchi tashkiloti ham yo'q, lekin shu yo'nalishni kutayotgan
      // odam (ekspeditor, dispetcher) ham shu ro'yxatga qo'shiladi. Alohida xabar EMAS,
      // aynan shu ro'yxat: pastdagi new Set bitta odamga bitta xabar qoldiradi.
      //
      // skipUserIds ga allaqachon oluvchilar ham kiradi: ularga xabar baribir ketyapti,
      // kuzatuvining bugungi yagona o'qi esa shunga sarflanmasin.
      userIds.push(...await watchers(this.prisma, {
        kind: 'CARGO',
        isDemo: r.isDemo,
        skipUserIds: [r.createdById, ...userIds],
        values: { fromRegion: r.fromRegion ?? r.regionCode, toRegion: r.toRegion, truckType: r.truckType },
      }));
    } else if (r.board === 'RAIL') {
      // Faqat admin TASDIQLAGAN tashkilotlar: vagon egasi, ekspeditor, deklarant, so'ralgan
      // yordamga qarab. Tasdiqlanmagan tashkilot mijoz so'rovini ko'rmaydi (2026-11-29).
      const kinds = [...new Set((r.needs ?? []).map((n) => RAIL_NEED_KIND[n as RailNeed]).filter(Boolean))];
      const ms = kinds.length ? await this.prisma.membership.findMany({
        where: { userId: { not: r.createdById }, user: { isActive: true }, org: { isDemo: false, kycStatus: 'VERIFIED', kinds: { hasSome: kinds } } },
        select: { userId: true }, take: 500,
      }) : [];
      userIds = ms.map((m) => m.userId).filter((id) => id !== r.createdById);
    } else {
      // Hudud: so'rov viloyati va qo'shnilari (yuk va shoshilinch so'rovdagi qoida). Hududi
      // ko'rsatilmagan profil hamma joyda ishlaydi deb hisoblanadi, /services ro'yxatida ham
      // shunday. Ilgari hudud umuman qaralmasdi: Xorazmdagi mutaxassis Andijondagi so'rovdan
      // xabar olardi.
      // isDemo: namuna profilning egasi ham "oluvchi" bo'lib sanalardi va hech kimga
      // ketmagan so'rov jurnalda bitta odamga ketgandek ko'rinardi.
      const regions = r.regionCode ? notifyRegions(r.regionCode as RegionCode) : null;
      const ps = await this.prisma.serviceProfile.findMany({
        where: {
          status: 'ACTIVE', isDemo: false, serviceType: r.serviceType ?? '', userId: { not: r.createdById },
          ...(regions ? { OR: [{ regions: { hasSome: regions } }, { regions: { isEmpty: true } }] } : {}),
        },
        select: { userId: true }, take: 500,
      });
      userIds = ps.map((p) => p.userId);
    }
    // Bloklangan hisob sanalmaydi va xabar olmaydi: bloklash e'lon va profilni yopmaydi,
    // ya'ni mashina egasi yoki profil orqali u ro'yxatga baribir kirib kelardi.
    // Bitta so'rov uchala manbani (a'zo, mashina egasi, profil) birdan yopadi
    const ids = [...new Set(userIds)];
    return ids.length ? (await this.prisma.user.findMany({ where: { id: { in: ids }, isActive: true }, select: { id: true } })).map((u) => u.id) : [];
  }

  /** Yangi so'rov xabari fanout topgan odamlarga: saytda ham, Telegramda ham. */
  async notifyNew(r: RequestRow, userIds: readonly string[]): Promise<void> {
    if (!userIds.length) return;
    const href = hrefOf(r);
    const where = whereOf(r);
    // Yuk xabari bir bosishda taklif beradigan Mini App sahifasini ochadi (2026-11-02): shoshilinch so'rovdagi kabi.
    // Tugma faqat https da: Telegram boshqa manzilni qabul qilmaydi, localhost da matndagi havola yetarli
    const tgPath = r.board === 'CARGO' ? `/tg/cargo/${r.no}` : r.board === 'RAIL' ? `/tg/rail/${r.no}` : null;
    const replyMarkup = tgPath && env.WEB_ORIGIN.startsWith('https://')
      ? (l: SearchLang) => ({ inline_keyboard: [[{ text: OFFER_BTN[l], web_app: { url: `${env.WEB_ORIGIN}${tgPath}` } }]] })
      : undefined;

    await notifyBoth(this.prisma, this.notifications, {
      target: { userIds: [...userIds] },
      kind: r.board === 'CARGO' ? 'marketCargoNew' : r.board === 'RAIL' ? 'marketRailNew' : 'marketServiceNew',
      inApp: KIND,
      href,
      vars: (l) => ({ no: r.no, title: r.title.slice(0, 200), where, what: whatOf(r, l) }),
      card: { title: `${r.no} · ${r.title}`, body: where },
      replyMarkup,
    });
  }

  /**
   * Yangi yuk Telegram kanaliga bitta post bo'lib chiqadi: bu birinchi bepul tarqatish yo'li.
   *
   * Narx ham, telefon ham yo'q: kanal ochiq, raqam esa faqat saytda va obuna ortida.
   * Namuna qatorlar chiqmaydi. Kanal id si muhit o'zgaruvchisida; qo'yilmagan bo'lsa
   * hech narsa yuborilmaydi va hech narsa buzilmaydi.
   *
   * Faqat prodda: dev va prod bitta bot tokenini bo'lishadi, ya'ni mahalliy ishga tushirish
   * haqiqiy kanalga post yozib yuborardi.
   */
  async postChannel(r: RequestRow): Promise<void> {
    const chat = env.TELEGRAM_CARGO_CHANNEL;
    if (!chat || env.NODE_ENV !== 'production' || r.board !== 'CARGO' || r.isDemo) return;
    const where = `${region(r.fromRegion)} -> ${region(r.toRegion)}`;
    const what = cargoLine(r, 'uz');
    const when = r.loadDate ? uzDateText(uzLocalDate(r.loadDate)) : '';
    const lines = [
      `<b>${esc(where)}</b>`,
      esc(what),
      when ? `Yuklash: ${esc(when)}` : '',
      webUrl(`/cargo/${r.no}`),
    ].filter(Boolean);
    await sendTelegram([chat], lines.join(String.fromCharCode(10)));
  }

  /** Yangi taklif: so'rov egasiga. */
  async notifyOffer(r: RequestRow, from: string | null): Promise<void> {
    const href = `/dashboard/market?tab=requests&id=${r.id}`;
    await notifyBoth(this.prisma, this.notifications, {
      target: { userIds: [r.createdById] },
      kind: 'marketOffer',
      inApp: KIND,
      href,
      // Ismsiz taklifchi telefon bilan emas, "Mijoz" deb ataladi (2026-11-02)
      vars: (l) => ({ no: r.no, title: r.title.slice(0, 200), from: personLabel(from, l) }),
      card: { title: `${r.no} · ${r.title}`, body: from },
    });
  }

  /**
   * Taklif tanlandi: g'olib ta'minotchiga.
   * Havola so'rov sahifasiga boradi, chunki buyurtmachining raqami aynan o'sha yerda ochiladi.
   */
  async notifyAward(r: RequestRow, providerUserId: string): Promise<void> {
    const href = hrefOf(r);
    await notifyBoth(this.prisma, this.notifications, {
      target: { userIds: [providerUserId] },
      kind: 'marketAward',
      inApp: KIND,
      href,
      vars: { no: r.no, title: r.title.slice(0, 200) },
    });
  }

  /**
   * Tanlanmagan ijrochilarga: "tanlanmadi" (boshqasi tanlandi) yoki "so'rov yopildi" (hech kim tanlanmadi).
   * Rad javobi ham yuboriladi: jimlik "hali qaror yo'q" deb o'qiladi va ijrochi resursini bo'sh ushlab turadi
   * (shoshilinch so'rovdagi qoida, 2026-11-02).
   */
  async notifyDeclined(r: RequestRow, providerUserIds: readonly string[], why: 'awarded' | 'closed'): Promise<void> {
    const userIds = [...new Set(providerUserIds)].filter((id) => id !== r.createdById);
    if (!userIds.length) return;
    await notifyBoth(this.prisma, this.notifications, {
      target: { userIds },
      kind: why === 'awarded' ? 'marketDeclined' : 'marketClosed',
      inApp: KIND,
      href: hrefOf(r),
      vars: { no: r.no, title: r.title.slice(0, 200) },
    });
  }
}
