import { Injectable, Logger } from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import { LEGAL_VERSION, formatSom } from '@yuksaroy/domain';
import { env } from '../../common/env';
import { PrismaService } from '../../common/prisma.service';
import { PlatformAdmin } from '../organizations/application/platform-admin';
import { T, fallbackStep, hello, missing, parseAi, question, quick, summaryOf, systemPrompt, type Brief, type Kind, type Lang } from './intake';

/** Bot yuboradigan xabar: kimga, matn (oddiy, HTML emas) va tugmalar (callback_data). */
export type Btn = { text: string; data: string };
export type Out = { chatId: string; text: string; buttons?: Btn[][] };
/** keyboard: savol ostidagi tayyor javoblar (oddiy klaviatura); removeKeyboard: eski tugmalarni yopish. */
export type BotReply = { handled: boolean; reply?: string; buttons?: Btn[][]; keyboard?: string[][]; removeKeyboard?: boolean; out?: Out[]; expect?: { mode: 'reply' | 'price'; id: string } };

/** Mijoz bilan yozishma davom etadigan holatlar (INTAKE va CONFIRM so'roq bosqichi). */
const LIVE = ['INTAKE', 'CONFIRM', 'NEW', 'ACCEPTED', 'PRICED', 'AGREED'];
const RELAY = ['NEW', 'ACCEPTED', 'PRICED', 'AGREED'];
const KIND_LABEL: Record<Kind, string> = { CONSULT: 'Konsultatsiya', HAMROH: 'Hamroh (to\'liq olib borish)' };
/** Bitta so'rovda AI ga ko'pi bilan shuncha murojaat: undan keyin oddiy so'rovnoma (xarajat chegarasi) */
const AI_TURNS = 25;
const log = new Logger('Consult');
/** Rozilik so'rovi: qisqa, iliq va aniq (nima olinadi va nima uchun). Havolalar matn ostida. */
const CONSENT: Record<Lang, string> = {
  uz: "Assalomu alaykum! Boshlashdan oldin bitta rasmiyat: so'rovingizni ko'rib chiqish uchun korxona, telefon va yuk haqidagi ma'lumotlaringizga ishlov beramiz. Ular O'zbekistondagi serverlarda saqlanadi va faqat so'rovingiz uchun ishlatiladi. «Roziman» tugmasini bosib, ommaviy ofertani qabul qilasiz va ma'lumotlaringizga ishlov berilishiga rozilik bildirasiz:",
  ru: 'Здравствуйте! Перед началом одна формальность: чтобы рассмотреть заявку, мы обрабатываем данные о компании, телефоне и грузе. Они хранятся на серверах в Узбекистане и используются только для вашей заявки. Нажимая «Согласен», вы принимаете публичную оферту и даете согласие на обработку персональных данных:',
  en: 'Hello! One formality before we start: to review your request we process data about your company, phone and cargo. It is stored on servers in Uzbekistan and used only for your request. By tapping "I agree" you accept the public offer and consent to the processing of your personal data:',
};
const CONSENT_BTN: Record<Lang, string> = { uz: 'Roziman', ru: 'Согласен', en: 'I agree' };

type Row = { id: string; no: string; kind: string; status: string; chatId: bigint; lang: string; brief: unknown; summary: string | null; category: string | null; urgency: string | null; priceTiyin: bigint | null };

/**
 * Konsultatsiya va Hamroh (egasi 2026-12-05): bot mijozdan barcha ma'lumotni so'rab oladi, mijoz
 * tasdiqlagach super adminlarga karta ketadi, keyingi yozishma bot orqali, narx kelishiladi.
 *
 * Xabarlarni API emas, BOT yuboradi: bu xizmat faqat kimga nima yuborishni qaytaradi (Out). Sabab:
 * sendTelegram bitta chatga soatiga 5 xabar bilan cheklangan, jonli suhbatga bu yetmaydi.
 */
@Injectable()
export class ConsultService {
  private readonly admin: PlatformAdmin;
  // Konstruktor parametri emas: Nest uni inject qilishga urinib yiqilardi. Testda useClient bilan almashtiriladi
  private client: Pick<Anthropic, 'messages'> | null = env.ANTHROPIC_API_KEY ? new Anthropic({ apiKey: env.ANTHROPIC_API_KEY }) : null;
  constructor(private readonly prisma: PrismaService) { this.admin = new PlatformAdmin(prisma); }

  /** Faqat test uchun: soxta AI klienti yoki null (oddiy so'rovnoma). */
  useClient(c: Pick<Anthropic, 'messages'> | null): this { this.client = c; return this; }

  // ── Mijoz ──

  /** Yangi so'rov: avvalgi tugallanmagan so'roq bekor qilinadi, birinchi savol qaytadi. */
  async start(chatId: string, lang: Lang, kind: Kind, name?: string): Promise<BotReply> {
    const chat = BigInt(chatId);
    // Birinchi so'rovdan oldin oferta va shaxsga doir ma'lumotlarga rozilik (egasi 2026-12-05): bot mijozdan
    // korxona, telefon va yuk ma'lumotini oladi, ya'ni rozilik so'ramasdan boshlab bo'lmaydi
    if (!(await this.consented(chat))) {
      const web = env.WEB_ORIGIN.replace(/\/+$/, '');
      const pre = lang === 'uz' ? '' : `/${lang}`;
      return {
        handled: true,
        reply: `${CONSENT[lang]}\n\n${web}${pre}/oferta\n${web}${pre}/privacy`,
        buttons: [[{ text: CONSENT_BTN[lang], data: `ks:consent:${kind}:${lang}` }]],
      };
    }
    await this.prisma.consult.updateMany({ where: { chatId: chat, status: { in: ['INTAKE', 'CONFIRM'] } }, data: { status: 'CANCELLED' } });
    const link = await this.prisma.telegramLink.findUnique({ where: { chatId: chat }, select: { userId: true, user: { select: { phone: true, fullName: true } } } });
    const brief: Brief = {};
    if (link?.user.phone) brief.phone = link.user.phone;
    // Ism so'ralmaydi: Telegram'dagi ism (yoki hisobdagi) salomlashuvga va xulosaga yoziladi
    const who = (name ?? link?.user.fullName ?? '').trim().slice(0, 80);
    if (who) brief.name = who;
    const [{ nextval }] = await this.prisma.$queryRaw<{ nextval: bigint }[]>`SELECT nextval('consult_no_seq')`;
    const no = `${kind === 'HAMROH' ? 'HM' : 'KS'}-${Number(nextval)}`;
    const firstField = missing(brief)[0]!;
    const reply = `${hello(lang, kind, who)}\n\n${question(firstField, lang, kind)}`;
    await this.prisma.consult.create({
      data: { no, kind, chatId: chat, userId: link?.userId ?? null, lang, brief, messages: { create: [{ role: 'BOT', text: reply }] } },
    });
    const kb = quick(firstField, lang, kind);
    return { handled: true, reply, ...(kb ? { keyboard: kb } : { removeKeyboard: true }) };
  }

  /** Mijoz matni: so'roq bosqichida keyingi savol, keyin esa mutaxassisga uzatiladi. Faol so'rov bo'lmasa handled: false. */
  async message(chatId: string, text: string): Promise<BotReply> {
    const r = await this.active(chatId);
    if (!r) return { handled: false };
    const lang = r.lang as Lang;
    const t = text.trim().slice(0, 2000);
    await this.prisma.consultMessage.create({ data: { consultId: r.id, role: 'CLIENT', text: t } });
    if (r.status === 'INTAKE' || r.status === 'CONFIRM') return this.intake(r, t);
    // Mutaxassis bilan yozishma: super adminlarga uzatiladi
    const owners = await this.ownerChats();
    return {
      handled: true,
      out: owners.map((c) => ({ chatId: c, text: `${r.no} mijoz:\n${t}`, buttons: [[{ text: 'Javob yozish', data: `ks:reply:${r.id}` }]] })),
    };
  }

  private async intake(r: Row, text: string): Promise<BotReply> {
    const lang = r.lang as Lang;
    const kind = r.kind as Kind;
    let brief = (r.brief ?? {}) as Brief;
    let reply: string | null = null;
    let category = r.category;
    let urgency = r.urgency;
    const turns = await this.prisma.consultMessage.count({ where: { consultId: r.id, role: 'CLIENT' } });
    if (this.client && turns <= AI_TURNS) {
      const ai = await this.ask(r, brief, lang, kind);
      if (ai) {
        brief = { ...brief, ...ai.brief };
        reply = ai.reply;
        category = ai.category ?? category;
        urgency = ai.urgency ?? urgency;
      }
    }
    // AI yo'q yoki yiqildi: oddiy so'rovnoma (javob navbatdagi bo'sh maydonga)
    if (reply === null) brief = fallbackStep(brief, text);
    const left = missing(brief);
    if (!left.length) {
      const summary = summaryOf(brief, lang);
      const msg = `${summary}\n\n${T[lang].confirm}`;
      await this.save(r.id, { brief, summary, category, urgency, status: 'CONFIRM' }, msg);
      return { handled: true, reply: msg, buttons: [[{ text: T[lang].ok, data: `ks:ok:${r.id}` }, { text: T[lang].edit, data: `ks:edit:${r.id}` }]] };
    }
    // AI javobi so'ralmagan maydonni so'ramasa ham, majburiy ro'yxat tugamaguncha so'roq davom etadi
    const msg = reply ?? question(left[0]!, lang, kind);
    await this.save(r.id, { brief, category, urgency, status: 'INTAKE' }, msg);
    const kb = quick(left[0], lang, kind);
    return { handled: true, reply: msg, ...(kb ? { keyboard: kb } : { removeKeyboard: true }) };
  }

  private async ask(r: Row, brief: Brief, lang: Lang, kind: Kind) {
    try {
      const history = await this.prisma.consultMessage.findMany({ where: { consultId: r.id }, orderBy: { createdAt: 'asc' }, take: 40, select: { role: true, text: true } });
      const transcript = history.map((m) => `${m.role === 'CLIENT' ? 'Client' : 'Assistant'}: ${m.text}`).join('\n');
      const res = await this.client!.messages.create({
        model: env.YORDAMCHI_MODEL ?? 'claude-sonnet-5',
        max_tokens: 900,
        thinking: { type: 'disabled' },
        output_config: { effort: 'low' },
        system: [{ type: 'text', text: systemPrompt(lang, kind), cache_control: { type: 'ephemeral' } }],
        messages: [{ role: 'user', content: `Known fields so far (JSON): ${JSON.stringify(brief)}\nMissing fields: ${missing(brief).join(', ') || 'none'}\n\nConversation:\n${transcript}` }],
      }, { timeout: 15_000, maxRetries: 0 });
      if (res.stop_reason === 'refusal' || res.stop_reason === 'max_tokens') return null;
      const raw = res.content.filter((b): b is Anthropic.TextBlock => b.type === 'text').map((b) => b.text).join('');
      return parseAi(raw);
    } catch (e) {
      log.warn(`AI so'roq yiqildi (${r.no}): ${e instanceof Error ? e.message : String(e)}`);
      return null;
    }
  }

  /** Tugma bosildi: mijoz (tasdiq, tuzatish, narxga rozilik, baho) yoki super admin amallari. */
  async callback(chatId: string, data: string): Promise<BotReply> {
    const [, action, id, arg] = data.split(':');
    // Rozilik tugmasi: jurnalga yoziladi va so'rov shu zahoti boshlanadi
    if (action === 'consent' && (id === 'CONSULT' || id === 'HAMROH')) {
      const chat = BigInt(chatId);
      if (!(await this.consented(chat))) {
        const link = await this.prisma.telegramLink.findUnique({ where: { chatId: chat }, select: { userId: true } });
        await this.prisma.consent.create({ data: { chatId: chat, userId: link?.userId ?? null, version: LEGAL_VERSION, channel: 'bot' } });
      }
      const lang: Lang = arg === 'ru' || arg === 'en' ? arg : 'uz';
      return this.start(chatId, lang, id);
    }
    const r = id ? await this.prisma.consult.findUnique({ where: { id } }) : null;
    if (!r || !action) return { handled: true, reply: '-' };
    const lang = r.lang as Lang;
    const client = String(r.chatId);
    const isClient = client === chatId;

    if (isClient && action === 'ok' && r.status === 'CONFIRM') {
      await this.save(r.id, { status: 'NEW' });
      const prev = await this.prisma.consult.count({ where: { chatId: r.chatId, status: { notIn: ['INTAKE', 'CONFIRM', 'CANCELLED'] }, id: { not: r.id } } });
      const head = `Yangi so'rov ${r.no} · ${KIND_LABEL[r.kind as Kind] ?? r.kind}` + (r.category ? ` · ${r.category}` : '') + (r.urgency === 'HIGH' ? ' · SHOSHILINCH' : '') + (prev ? `\nBu mijozning ${prev} ta oldingi so'rovi bor` : '');
      const owners = await this.ownerChats();
      return {
        handled: true, reply: T[lang].sent(r.no),
        out: owners.map((c) => ({
          chatId: c, text: `${head}\n\n${r.summary ?? ''}`,
          buttons: [
            [{ text: 'Qabul qilish', data: `ks:acc:${r.id}` }, { text: 'Javob yozish', data: `ks:reply:${r.id}` }],
            [{ text: 'Narx taklif qilish', data: `ks:price:${r.id}` }, { text: 'Rad etish', data: `ks:rej:${r.id}` }],
          ],
        })),
      };
    }
    if (isClient && action === 'edit' && r.status === 'CONFIRM') {
      await this.save(r.id, { status: 'INTAKE' }, T[lang].editAsk);
      return { handled: true, reply: T[lang].editAsk };
    }
    if (isClient && action === 'agree' && r.status === 'PRICED') {
      await this.save(r.id, { status: 'AGREED' });
      return { handled: true, reply: T[lang].agreed(r.no), out: (await this.ownerChats()).map((c) => ({ chatId: c, text: `${r.no}: mijoz narxga rozi bo'ldi.`, buttons: [[{ text: 'Bajarildi', data: `ks:done:${r.id}` }]] })) };
    }
    if (isClient && action === 'talk' && r.status === 'PRICED') {
      return { handled: true, reply: T[lang].editAsk, out: (await this.ownerChats()).map((c) => ({ chatId: c, text: `${r.no}: mijoz narxni muhokama qilmoqchi.`, buttons: [[{ text: 'Javob yozish', data: `ks:reply:${r.id}` }]] })) };
    }
    if (isClient && action === 'rate' && r.status === 'DONE') {
      const n = Math.min(5, Math.max(1, Number(arg) || 0));
      await this.prisma.consult.update({ where: { id: r.id }, data: { rating: n } });
      return { handled: true, reply: T[lang].thanks, out: (await this.ownerChats()).map((c) => ({ chatId: c, text: `${r.no}: mijoz bahosi ${n}/5` })) };
    }

    // Super admin amallari: faqat platforma egasi
    if (!(await this.isOwnerChat(chatId))) return { handled: true, reply: '-' };
    if (action === 'reply' || action === 'price') return { handled: true, reply: action === 'price' ? `${r.no}: narxni so'mda yozing (masalan 1500000).` : `${r.no}: mijozga javobni yozing.`, expect: { mode: action, id: r.id } };
    if (action === 'acc' && ['NEW'].includes(r.status)) {
      await this.save(r.id, { status: 'ACCEPTED' });
      return { handled: true, reply: `${r.no} qabul qilindi.`, out: [{ chatId: client, text: T[lang].accepted(r.no) }] };
    }
    if (action === 'rej' && RELAY.includes(r.status)) {
      await this.save(r.id, { status: 'REJECTED' });
      return { handled: true, reply: `${r.no} rad etildi.`, out: [{ chatId: client, text: T[lang].rejected(r.no) }] };
    }
    if (action === 'done' && RELAY.includes(r.status)) {
      await this.save(r.id, { status: 'DONE' });
      return {
        handled: true, reply: `${r.no} bajarildi.`,
        out: [{ chatId: client, text: T[lang].done(r.no), buttons: [[1, 2, 3, 4, 5].map((n) => ({ text: String(n), data: `ks:rate:${r.id}:${n}` }))] }],
      };
    }
    return { handled: true, reply: `${r.no}: hozirgi holatda (${r.status}) bu amal bajarilmaydi.` };
  }

  /** Super admin yozgan matn: mijozga javob yoki narx taklifi. */
  async adminText(chatId: string, id: string, mode: 'reply' | 'price', text: string): Promise<BotReply> {
    if (!(await this.isOwnerChat(chatId))) return { handled: false };
    const r = await this.prisma.consult.findUnique({ where: { id } });
    if (!r) return { handled: true, reply: "So'rov topilmadi." };
    const lang = r.lang as Lang;
    const t = text.trim().slice(0, 3000);
    if (mode === 'price') {
      const som = Number(t.replace(/[\s,]/g, ''));
      if (!Number.isFinite(som) || som <= 0 || som > 1e12) return { handled: true, reply: "Narxni faqat raqam bilan yozing, masalan 1500000.", expect: { mode, id } };
      const tiyin = BigInt(Math.round(som * 100));
      await this.save(r.id, { status: 'PRICED', priceTiyin: tiyin }, `Narx: ${som}`);
      return {
        handled: true, reply: `${r.no}: narx mijozga yuborildi.`,
        out: [{ chatId: String(r.chatId), text: T[lang].price(r.no, formatSom(Number(tiyin), lang)), buttons: [[{ text: T[lang].agree, data: `ks:agree:${r.id}` }, { text: T[lang].talk, data: `ks:talk:${r.id}` }]] }],
      };
    }
    await this.prisma.consultMessage.create({ data: { consultId: r.id, role: 'ADMIN', text: t } });
    if (r.status === 'NEW') await this.save(r.id, { status: 'ACCEPTED' });
    return { handled: true, reply: `${r.no}: javob mijozga yuborildi.`, out: [{ chatId: String(r.chatId), text: `${T[lang].fromExpert(r.no)}\n${t}` }] };
  }

  /** Mijoz bekor qiladi (/bekor): so'roq yoki ochiq so'rov. */
  async cancel(chatId: string): Promise<BotReply> {
    const r = await this.active(chatId);
    if (!r) return { handled: false };
    await this.save(r.id, { status: 'CANCELLED' });
    const lang = r.lang as Lang;
    const out = RELAY.includes(r.status) ? (await this.ownerChats()).map((c) => ({ chatId: c, text: `${r.no}: mijoz so'rovni bekor qildi.` })) : [];
    return { handled: true, reply: T[lang].cancelled, out };
  }

  /** Mini App "Ishlarim": foydalanuvchining so'rovlari (Telegram chat orqali ham bog'lanadi). */
  async mine(userId: string) {
    const link = await this.prisma.telegramLink.findUnique({ where: { userId }, select: { chatId: true } });
    const rows = await this.prisma.consult.findMany({
      where: { OR: [{ userId }, ...(link ? [{ chatId: link.chatId }] : [])], status: { not: 'CANCELLED' } },
      orderBy: { createdAt: 'desc' }, take: 30,
      select: { id: true, no: true, kind: true, status: true, summary: true, priceTiyin: true, createdAt: true, updatedAt: true },
    });
    return rows.map((r) => ({ ...r, priceTiyin: r.priceTiyin == null ? null : Number(r.priceTiyin) }));
  }

  // ── Yordamchilar ──

  /** Shu chat (yoki unga bog'langan hisob) joriy oferta versiyasiga rozi bo'lganmi. */
  private async consented(chat: bigint): Promise<boolean> {
    const link = await this.prisma.telegramLink.findUnique({ where: { chatId: chat }, select: { userId: true } });
    const row = await this.prisma.consent.findFirst({
      where: { version: LEGAL_VERSION, OR: [{ chatId: chat }, ...(link ? [{ userId: link.userId }] : [])] }, select: { id: true },
    });
    return !!row;
  }

  private active(chatId: string): Promise<Row | null> {
    return this.prisma.consult.findFirst({ where: { chatId: BigInt(chatId), status: { in: LIVE } }, orderBy: { createdAt: 'desc' } }) as Promise<Row | null>;
  }

  private async save(id: string, data: Record<string, unknown>, botText?: string) {
    await this.prisma.consult.update({ where: { id }, data: { ...data, ...(botText ? { messages: { create: [{ role: 'BOT', text: botText }] } } : {}) } });
  }

  /** Super adminlar (platforma egalari) Telegram chatlari. */
  async ownerChats(): Promise<string[]> {
    const ids = await this.admin.adminUserIds();
    const owners: string[] = [];
    for (const id of ids) if (await this.admin.isPlatformOwner(id)) owners.push(id);
    if (!owners.length) return [];
    const links = await this.prisma.telegramLink.findMany({ where: { userId: { in: owners } }, select: { chatId: true } });
    return links.map((l) => String(l.chatId));
  }

  private async isOwnerChat(chatId: string): Promise<boolean> {
    const link = await this.prisma.telegramLink.findUnique({ where: { chatId: BigInt(chatId) }, select: { userId: true } });
    return !!link && (await this.admin.isPlatformOwner(link.userId));
  }
}
