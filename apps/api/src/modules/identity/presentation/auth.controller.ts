import { Body, Controller, Get, HttpCode, HttpException, HttpStatus, Inject, Optional, Patch, Post, Req, Res, UseGuards } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { ApiTags } from '@nestjs/swagger';
import { AUDIENCES, BIZ_KINDS, PERSONAL_ROLES, normalizePhone, type Role } from '@yuksaroy/domain';
import { RequestOtpUseCase, InvalidPhoneError, TooManyRequestsError } from '../application/request-otp.usecase';
import { VerifyOtpUseCase } from '../application/verify-otp.usecase';
import { GoogleLoginUseCase, GoogleDisabledError, GoogleInvalidError } from '../application/google-login.usecase';
import { TelegramWebAppUseCase, TgInitDataError } from '../application/telegram-webapp.usecase';
import { LinkTelegramUseCase } from '../application/link-telegram.usecase';
import { PasswordUseCase } from '../application/password.usecase';
import { DeleteAccountUseCase } from '../application/delete-account.usecase';
import { TokenService, ACCESS_TTL_SEC, REFRESH_TTL_SEC } from '../application/token.service';
import { BadCredentialsError, LoginLockedError, NoPasswordError, OtpInvalidError, PhoneTakenError } from '../domain/errors';
import { deleteConfirmed } from '../domain/account';
import { DeleteMeDto, GoogleLoginDto, LoginDto, RequestOtpDto, ResetPasswordDto, SetPasswordDto, TelegramLinkDto, TelegramWebAppDto, UpdateMeDto, VerifyOtpDto } from './dto';
import { ACCESS_COOKIE, REFRESH_COOKIE, SESSION_FLAG_COOKIE, CurrentUserId, JwtGuard, optionalUserId, readAccessToken } from './jwt.guard';
import { InternalGuard } from './internal.guard';
import { USER_REPOSITORY, type UserPatch, type UserRecord, type UserRepository } from '../domain/ports';
import { PlatformAdmin } from '../../organizations/application/platform-admin';
import { AuditService } from '../../../common/audit.service';
import { ActivityService } from '../../activity/activity.service';
import { maskPhone } from '../../activity/format';
import { env } from '../../../common/env';
import { IpBucket } from '../../../common/ip-bucket';

const cookieBase = { httpOnly: true, sameSite: 'lax' as const, secure: env.NODE_ENV === 'production', path: '/' };
const tgBucket = new IpBucket(30, 60_000); // Mini App kirish: bitta IP daqiqasiga 30 ta
const otpBucket = new IpBucket(10, 3_600_000); // otp/request: bitta IP soatiga 10 ta
const loginBucket = new IpBucket(20, 600_000); // login: bitta IP 10 daqiqada 20 ta
const resetBucket = new IpBucket(5, 3_600_000); // parol tiklash so'rovi: bitta IP soatiga 5 ta
// Kodni ISTE'MOL qiluvchi yo'llar (verify/reset/phone-change): brute-force to'sig'i. Ilgari bular
// umuman cheklanmasdi - faqat kod bo'yicha 3 urinish bor edi, lekin ko'p kod olib chetlab o'tilardi.
const consumeIpBucket = new IpBucket(15, 600_000);   // bitta IP 10 daqiqada 15 tekshiruv
const consumePhoneBucket = new IpBucket(8, 600_000);  // bitta raqamga 10 daqiqada 8 tekshiruv
const otpPhoneBucket = new IpBucket(5, 3_600_000);    // bitta raqamga soatiga 5 kod so'rovi (Telegram toshqini)
/** Chelak oshsa 429; kalit sifatida IP. */
/** Joriy sessiya id si (access token ichida): "boshqa qurilmalarni yop" amallarida o'zi qolishi uchun. */
const sidOf = (req: FastifyRequest, tokens: TokenService): string | undefined => {
  const t = readAccessToken(req);
  if (!t) return undefined;
  try { return tokens.verifyAccess(t).sid; } catch { return undefined; }
};
const limit = (b: IpBucket, req: FastifyRequest) => { if (!b.take(req.ip ?? '?')) throw new HttpException({ code: 'RATE_LIMITED' }, 429); };
/** Telefon bo'yicha cheklov: bitta IP butun tarmoqni bloklamaydi, bitta raqam nishonlanmaydi. */
const limitPhone = (b: IpBucket, phone: string | null) => { if (phone && !b.take(phone)) throw new HttpException({ code: 'RATE_LIMITED' }, 429); };
/** Kod iste'mol qiluvchi yo'l: IP va telefon bo'yicha, VerifyOtpUseCase'dan oldin. */
const limitConsume = (req: FastifyRequest, phone: string | null) => { limit(consumeIpBucket, req); limitPhone(consumePhoneBucket, normalizePhone(phone ?? '')); };
type Ctx = { userAgent?: string; ip?: string };
const ctxOf = (req: FastifyRequest): Ctx => ({ userAgent: req.headers['user-agent'], ip: req.ip });

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly requestOtp: RequestOtpUseCase,
    private readonly verifyOtp: VerifyOtpUseCase,
    private readonly googleLogin: GoogleLoginUseCase,
    private readonly tgWebApp: TelegramWebAppUseCase,
    private readonly linkTelegram: LinkTelegramUseCase,
    private readonly password: PasswordUseCase,
    private readonly deleteAccount: DeleteAccountUseCase,
    private readonly tokens: TokenService,
    private readonly admin: PlatformAdmin,
    private readonly audit: AuditService,
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
    @Optional() private readonly activity?: ActivityService,
  ) {}

  @Post('otp/request') @HttpCode(200)
  async otpRequest(@Body() dto: RequestOtpDto, @Req() req: FastifyRequest) {
    limit(otpBucket, req);
    limitPhone(otpPhoneBucket, normalizePhone(dto.phone));
    return this.otpRequestOrThrow(dto.phone, dto.locale, 'auth.otp.request');
  }

  /** Kirgan telefonsiz foydalanuvchi (Google) shu yerda telefonini bog'laydi: yangi user ochilmaydi. */
  @Post('otp/verify') @HttpCode(200)
  async otpVerify(@Body() dto: VerifyOtpDto, @Req() req: FastifyRequest, @Res({ passthrough: true }) res: FastifyReply) {
    limitConsume(req, dto.phone);
    try {
      const r = await this.verifyOtp.execute(dto.phone, dto.code, ctxOf(req), optionalUserId(req, this.tokens));
      return await this.loggedIn(res, r, req.ip, 'otp');
    } catch (e) {
      const err = this.authError(e);
      this.failed('otp', err, dto.phone);
      throw err;
    }
  }

  @Post('google') @HttpCode(200)
  async google(@Body() dto: GoogleLoginDto, @Req() req: FastifyRequest, @Res({ passthrough: true }) res: FastifyReply) {
    try {
      const r = await this.googleLogin.execute(dto.credential, ctxOf(req));
      return await this.loggedIn(res, r, req.ip, 'google');
    } catch (e) {
      if (e instanceof GoogleDisabledError) throw new HttpException({ code: 'GOOGLE_DISABLED' }, 503);
      if (e instanceof GoogleInvalidError) {
        const err = new HttpException({ code: 'GOOGLE_INVALID' }, 401);
        this.failed('google', err);
        throw err;
      }
      throw e;
    }
  }

  /** Telegram Mini App: imzolangan initData -> chat bo'yicha user (yo'q bo'lsa telefonsiz yaratiladi, needsPhone). startParam: imzolangan start_param, bo'lmasa mijoz yuborgani. */
  @Post('telegram-webapp') @HttpCode(200)
  async telegramWebApp(@Body() dto: TelegramWebAppDto, @Req() req: FastifyRequest, @Res({ passthrough: true }) res: FastifyReply) {
    limit(tgBucket, req);
    try {
      const r = await this.tgWebApp.execute(dto.initData, ctxOf(req));
      const start = (r.startParam ?? dto.startParam ?? '').slice(0, 40);
      return { ...(await this.loggedIn(res, r, req.ip, 'telegram_webapp', 'auth.telegram_webapp', start ? { startParam: start } : {})), startParam: r.startParam ?? dto.startParam ?? null };
    } catch (e) {
      if (e instanceof TgInitDataError) {
        const err = new HttpException({ code: e.code }, 401);
        this.failed('telegram_webapp', err);
        throw err;
      }
      throw e;
    }
  }

  /** Telefon + parol. Noma'lum telefon va noto'g'ri parol bir xil javob (BAD_CREDENTIALS). */
  @Post('login') @HttpCode(200)
  async login(@Body() dto: LoginDto, @Req() req: FastifyRequest, @Res({ passthrough: true }) res: FastifyReply) {
    limit(loginBucket, req);
    try {
      const r = await this.password.login(dto.phone, dto.password, ctxOf(req));
      return await this.loggedIn(res, r, req.ip, 'password');
    } catch (e) {
      const err = this.authError(e);
      this.failed('password', err, dto.phone);
      throw err;
    }
  }

  @Post('password/set') @HttpCode(200) @UseGuards(JwtGuard)
  async passwordSet(@CurrentUserId() userId: string, @Body() dto: SetPasswordDto, @Req() req: FastifyRequest) {
    const u = await this.password.setPasswordChecked(userId, dto.password, dto.currentPassword, sidOf(req, this.tokens));
    await this.audit.log({ actorId: userId, action: 'auth.password.set', ip: req.ip });
    return publicUser(u, await perms(this.admin, userId));
  }

  @Post('password/reset/request') @HttpCode(200)
  async passwordResetRequest(@Body() dto: RequestOtpDto, @Req() req: FastifyRequest) {
    limit(resetBucket, req);
    limitPhone(otpPhoneBucket, normalizePhone(dto.phone));
    return this.otpRequestOrThrow(dto.phone, dto.locale, 'auth.password.reset.request');
  }

  @Post('password/reset') @HttpCode(200)
  async passwordReset(@Body() dto: ResetPasswordDto, @Req() req: FastifyRequest, @Res({ passthrough: true }) res: FastifyReply) {
    limitConsume(req, dto.phone);
    try {
      const r = await this.password.reset(dto.phone, dto.code, dto.password, ctxOf(req));
      await this.audit.log({ actorId: r.user.id, action: 'auth.password.reset', ip: req.ip });
      return await this.loggedIn(res, r, req.ip, 'password_reset');
    } catch (e) {
      const err = this.authError(e);
      this.failed('password_reset', err, dto.phone);
      throw err;
    }
  }

  @Post('refresh') @HttpCode(200)
  async refresh(@Req() req: FastifyRequest, @Res({ passthrough: true }) res: FastifyReply, @Body() body: { refreshToken?: string }) {
    const token = body?.refreshToken ?? (req as any).cookies?.[REFRESH_COOKIE];
    const r = await this.tokens.refresh(token);
    this.setCookies(res, r.accessToken, r.refreshToken);
    return { accessToken: r.accessToken, refreshToken: r.refreshToken };
  }

  @Post('logout') @HttpCode(204)
  async logout(@Req() req: FastifyRequest, @Res({ passthrough: true }) res: FastifyReply, @Body() body: { refreshToken?: string }) {
    // Kim chiqqani: token yaroqli bo'lsa. Mehmon (token yo'q yoki eskirgan) xabar qilinmaydi
    const who = optionalUserId(req, this.tokens);
    if (who) this.activity?.record({ action: 'auth.logout', actorId: who });
    // Mini App refresh tokenni tanada yuboradi, sayt cookie'dan (path '/')
    await this.tokens.logout(body?.refreshToken ?? (req as any).cookies?.[REFRESH_COOKIE]);
    this.clearCookies(res);
  }

  @Get('me') @UseGuards(JwtGuard)
  async me(@CurrentUserId() userId: string) {
    const u = await this.users.findById(userId);
    if (!u) throw new HttpException({ code: 'USER_NOT_FOUND' }, HttpStatus.UNAUTHORIZED);
    return publicUser(u, await perms(this.admin, u.id));
  }

  /** Email yagona (EMAIL_TAKEN) va Google bog'langanda o'zgarmaydi (EMAIL_LOCKED); personalRoles faqat PERSONAL_ROLES. */
  @Patch('me') @UseGuards(JwtGuard)
  async updateMe(@CurrentUserId() userId: string, @Body() dto: UpdateMeDto, @Req() req: FastifyRequest) {
    const me = await this.users.findById(userId);
    if (!me) throw new HttpException({ code: 'USER_NOT_FOUND' }, HttpStatus.UNAUTHORIZED);
    const patch: UserPatch = { fullName: dto.fullName?.trim(), locale: dto.locale };
    if (dto.email !== undefined) {
      const email = dto.email?.trim().toLowerCase() || null;
      if (email !== me.email) {
        if (me.googleSub) throw new HttpException({ code: 'EMAIL_LOCKED' }, 400);
        if (email && (await this.users.findByEmail(email))) throw new HttpException({ code: 'EMAIL_TAKEN' }, 409);
        patch.email = email;
      }
    }
    if (dto.avatarUrl !== undefined) patch.avatarUrl = dto.avatarUrl || null;
    if (dto.personalRoles) patch.personalRoles = dto.personalRoles.filter((r): r is Role => PERSONAL_ROLES.includes(r as Role));
    if (dto.audience !== undefined) patch.audience = (AUDIENCES as readonly string[]).includes(dto.audience) ? dto.audience : null;
    if (dto.bizKinds) patch.bizKinds = [...new Set(dto.bizKinds.filter((k) => (BIZ_KINDS as readonly string[]).includes(k)))];
    const u = await this.users.update(userId, patch);
    // Faqat o'zgargan maydon NOMLARI (qiymat emas: telefon, email, rasm manzili xabarga chiqmaydi)
    const fields = Object.entries(patch).filter(([k, v]) => v !== undefined && JSON.stringify(v) !== JSON.stringify((me as any)[k])).map(([k]) => k);
    if (fields.length) await this.audit.log({ actorId: userId, action: 'auth.profile.update', entity: 'User', entityId: userId, ip: req.ip, meta: { fields } });
    return publicUser(u, await perms(this.admin, u.id));
  }

  /** Telefon almashtirish: kod YANGI raqamga (o'sha OTP oqimi), keyin /phone/change kod bilan. */
  @Post('phone/change/request') @HttpCode(200) @UseGuards(JwtGuard)
  async phoneChangeRequest(@CurrentUserId() userId: string, @Body() dto: RequestOtpDto, @Req() req: FastifyRequest) {
    // otp/request bilan bir xil to'siqlar: bu yo'l ham shu OTP oqimini ishga tushiradi (Telegram toshqini, kod terish)
    limit(otpBucket, req);
    limitPhone(otpPhoneBucket, normalizePhone(dto.phone));
    const phone = normalizePhone(dto.phone);
    const me = await this.users.findById(userId);
    if (phone && me?.phone === phone) throw new HttpException({ code: 'SAME_PHONE' }, 400);
    return this.otpRequestOrThrow(dto.phone, dto.locale, 'auth.otp.request', userId);
  }

  @Post('phone/change') @HttpCode(200) @UseGuards(JwtGuard)
  async phoneChange(@CurrentUserId() userId: string, @Body() dto: VerifyOtpDto, @Req() req: FastifyRequest) {
    limitConsume(req, dto.phone);
    try {
      const phone = await this.verifyOtp.consume(dto.phone, dto.code);
      const before = await this.users.findById(userId);
      const u = await this.users.claimPhone(userId, phone);
      // Telefon kirish kaliti: eski raqam bilan ochilgan boshqa qurilmalar yopiladi
      await this.tokens.revokeOthers(userId, sidOf(req, this.tokens));
      await this.audit.log({ actorId: userId, action: 'auth.phone.change', ip: req.ip, meta: { from: before?.phone ?? undefined, to: u.phone ?? undefined } });
      return publicUser(u, await perms(this.admin, userId));
    } catch (e) {
      throw this.authError(e);
    }
  }

  /** Hisobni o'chirish (soft): tasdiq 'DELETE' yoki o'z telefoni. Buyurtma va hujjatlar qoladi. */
  @Post('me/delete') @HttpCode(200) @UseGuards(JwtGuard)
  async deleteMe(@CurrentUserId() userId: string, @Body() dto: DeleteMeDto, @Req() req: FastifyRequest, @Res({ passthrough: true }) res: FastifyReply) {
    const me = await this.users.findById(userId);
    if (!me) throw new HttpException({ code: 'USER_NOT_FOUND' }, HttpStatus.UNAUTHORIZED);
    if (!deleteConfirmed(dto.confirm, me.phone, normalizePhone)) throw new HttpException({ code: 'CONFIRM_MISMATCH' }, 400);
    const report = await this.deleteAccount.execute(userId);
    await this.audit.log({ actorId: userId, action: 'auth.delete', entity: 'User', entityId: userId, ip: req.ip, meta: { ...report, name: me.fullName ?? undefined, phone: me.phone ?? undefined } });
    this.clearCookies(res);
    return { deleted: true, transferred: report.transferred.length, orphanedOrgs: report.orphaned.length };
  }

  /** Bot -> API: kontakt keldi. */
  @Post('internal/telegram/link') @HttpCode(200) @UseGuards(InternalGuard)
  async telegramLink(@Body() dto: TelegramLinkDto) {
    const { userId, isNew, ...res } = await this.linkTelegram.execute({ chatId: BigInt(dto.chatId), username: dto.username ?? null, phone: dto.phone, linkToken: dto.linkToken });
    // Superadmin xabari: botga raqam ulashgan odam kim va yangimi (ip bot konteynerniki, ko'rsatilmaydi)
    await this.audit.log({ actorId: userId, action: 'auth.telegram.link', entity: 'User', entityId: userId, meta: { isNew, username: dto.username ?? undefined, codeSent: res.codeSent } });
    return res;
  }

  private async otpRequestOrThrow(phone: string, locale: string | null | undefined, action: 'auth.otp.request' | 'auth.password.reset.request', actorId?: string) {
    try {
      const r = await this.requestOtp.execute(phone, locale ?? null);
      this.noteRequest(action, phone, r.status === 'SENT', actorId);
      return r;
    } catch (e) {
      if (e instanceof InvalidPhoneError) throw new HttpException({ code: 'INVALID_PHONE' }, 400);
      if (e instanceof TooManyRequestsError) throw new HttpException({ code: 'TOO_MANY_REQUESTS', retryAfter: e.retryAfter }, 429);
      throw e;
    }
  }

  /**
   * Superadmin xabari: kira olmadi. Javob kutilmaydi va xato yutiladi. Kod, parol, credential va
   * initData hech qachon berilmaydi: faqat usul, sabab kodi va yashirilgan raqam. 429 (cheklov) va 5xx xabar qilinmaydi.
   */
  private failed(via: string, err: unknown, phone?: string | null) {
    const activity = this.activity;
    if (!activity || !(err instanceof HttpException)) return;
    const status = err.getStatus();
    const reason = (err.getResponse() as { code?: unknown } | undefined)?.code;
    if (status === 429 || status >= 500 || typeof reason !== 'string') return;
    void (async () => {
      const p = phone ? normalizePhone(phone) : null;
      // Telefon bazada bo'lsa xabar o'sha odamning oynasiga tushadi (faqat xato yo'lida bitta so'rov)
      const actorId = p ? await this.users.findByPhone(p).then((u) => u?.id, () => undefined) : undefined;
      activity.record({ action: 'auth.failed', actorId, guest: p ? { label: maskPhone(p) } : undefined, meta: { via, reason } });
    })().catch(() => {});
  }

  /** Superadmin xabari: kod so'raldi (kod o'zi hech qayerga yozilmaydi). */
  private noteRequest(action: 'auth.otp.request' | 'auth.password.reset.request', phone: string, sent: boolean, actorId?: string) {
    const activity = this.activity;
    if (!activity) return;
    void (async () => {
      const p = normalizePhone(phone);
      const id = actorId ?? (p ? await this.users.findByPhone(p).then((u) => u?.id, () => undefined) : undefined);
      activity.record({ action, actorId: id, guest: p ? { label: maskPhone(p) } : undefined, meta: { sent } });
    })().catch(() => {});
  }

  /** Domen xatolari -> HTTP. Tanilmagan xato o'zgarmay qaytadi. */
  private authError(e: unknown): unknown {
    if (e instanceof OtpInvalidError) return new HttpException({ code: `OTP_${e.reason}` }, e.reason === 'LOCKED' ? 423 : 400);
    if (e instanceof PhoneTakenError) return new HttpException({ code: 'PHONE_TAKEN' }, 409);
    if (e instanceof BadCredentialsError) return new HttpException({ code: 'BAD_CREDENTIALS' }, 401);
    if (e instanceof NoPasswordError) return new HttpException({ code: 'NO_PASSWORD' }, 400);
    if (e instanceof LoginLockedError) return new HttpException({ code: 'LOGIN_LOCKED', retryAfter: e.retryAfter }, 423);
    return e;
  }

  /** OTP, Google va parol uchun bir xil: cookie, audit, javob shakli. */
  private async loggedIn(res: FastifyReply, r: { user: UserRecord; accessToken: string; refreshToken: string; isNew?: boolean; phoneLinked?: boolean }, ip: string, via: string, action = 'auth.login', extra: Record<string, unknown> = {}) {
    this.setCookies(res, r.accessToken, r.refreshToken);
    // isNew: bu kirish hisobni ochdi (ro'yxatdan o'tish); phoneLinked: kirgan telefonsiz hisob raqamini bog'ladi
    await this.audit.log({ actorId: r.user.id, action, ip, meta: { via, isNew: r.isNew === true, ...(r.phoneLinked ? { phoneLinked: true } : {}), ...extra } });
    return { user: publicUser(r.user, await perms(this.admin, r.user.id)), accessToken: r.accessToken, refreshToken: r.refreshToken, needsPhone: r.user.phone === null };
  }

  private setCookies(res: FastifyReply, access: string, refresh: string) {
    res.setCookie(ACCESS_COOKIE, access, { ...cookieBase, maxAge: ACCESS_TTL_SEC });
    res.setCookie(REFRESH_COOKIE, refresh, { ...cookieBase, maxAge: REFRESH_TTL_SEC });
    // httpOnly emas: brauzer o'qiy oladi va mehmon uchun /auth/me va /auth/refresh so'rovlari umuman yuborilmaydi
    res.setCookie(SESSION_FLAG_COOKIE, '1', { ...cookieBase, httpOnly: false, maxAge: REFRESH_TTL_SEC });
  }
  private clearCookies(res: FastifyReply) {
    // Brauzer /api/v1/... ga so'rov yuboradi, shuning uchun refresh cookie ham path '/'; eski /v1/auth qoldig'i ham tozalanadi
    res.clearCookie(ACCESS_COOKIE, { path: '/' }); res.clearCookie(REFRESH_COOKIE, { path: '/' }); res.clearCookie(REFRESH_COOKIE, { path: '/v1/auth' });
    res.clearCookie(SESSION_FLAG_COOKIE, { path: '/' });
  }
}

/**
 * Ikki bayroq: admin panelga kirish va platformani o'zgartirish huquqi.
 *
 * Ikkinchisi UI uchun: operator komissiya sozlamasini yoki o'chirish tugmasini
 * ko'rmasligi kerak. Haqiqiy himoya baribir serverda, PlatformOwnerGuard da.
 */
export function publicUser(u: UserRecord, perms: { isPlatformAdmin: boolean; isPlatformOwner: boolean }) {
  return {
    id: u.id, phone: u.phone, email: u.email, avatarUrl: u.avatarUrl, fullName: u.fullName, locale: u.locale, personalRoles: u.personalRoles, audience: u.audience, bizKinds: u.bizKinds,
    telegramLinked: u.telegramChatId !== null, googleLinked: u.googleSub !== null, hasPassword: u.passwordHash !== null,
    isPlatformAdmin: perms.isPlatformAdmin, isPlatformOwner: perms.isPlatformOwner, createdAt: u.createdAt.toISOString(),
  };
}

/** Ikkala tekshiruv birga: chaqiruv joylari ko'p, har birida takrorlanmasin. */
export async function perms(admin: { isPlatformAdmin(id: string): Promise<boolean>; isPlatformOwner(id: string): Promise<boolean> }, userId: string) {
  const [isPlatformAdmin, isPlatformOwner] = await Promise.all([admin.isPlatformAdmin(userId), admin.isPlatformOwner(userId)]);
  return { isPlatformAdmin, isPlatformOwner };
}
