'use client';
/**
 * Mini App bosh sahifasi: mijoz vazifasidan boshlanadi (egasi so'rovi 2026-11-28/29).
 *
 * Tartib: 1) vagon qayerda (eng ko'p so'raladigan savol, raqam shu yerning o'zida),
 * 1a) temir yo'l yuki: import, eksport yoki ichki (bitta so'rov tasdiqlangan vagon egasi, ekspeditor
 * va deklarantlarga boradi, 2026-11-29), 2) operatorga «Mening vagonlarim» (faqat ulangan operatorga), 3) obunasizga 10 kunlik sinov,
 * 4) xizmat kerak: tushirish, yuklash, saqlash, bojxona ombori, avto, teplovoz (qidiruv filtrlari),
 * 5) deklarant va ekspeditor (sayt xizmatlar markazi), 6) shoshilinch yordam, 7) faol buyurtmalar.
 * Katalog matn qidiruvi va toifa plitkalari olib tashlandi: ular «Qidiruv» tabida turibdi.
 * Har tugma ishlaydigan sahifaga olib boradi; backend kerak bo'lgan g'oyalar (kuzatuv, "biz tashkil
 * qilamiz") bu yerda yo'q.
 */
import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import {
  ArrowRightIcon, ArrowsDownUpIcon, ArrowSquareOutIcon, GiftIcon, LightningIcon, LockSimpleIcon, PackageIcon, SealCheckIcon,
  StampIcon, TrainIcon, TrainRegionalIcon, TruckIcon, WarehouseIcon,
} from '@phosphor-icons/react';
import { parseWagonNos, WAGON } from '@yuksaroy/domain';
import { Link, useRouter } from '@/i18n/navigation';
import { api } from '@/lib/api';
import { som } from '@/lib/format';
import { openOut } from '@/lib/open-out';
import type { OrderCard, Page, TerminalCard } from '@/lib/types';
import { StatusPill } from '@/components/order/bits';
import { haptic, useTg } from '@/components/tg/TgProvider';
import { CARD, PhoneCard, TerminalRow, useLang } from '@/components/tg/bits';
import { terminalAccess, type TerminalAccess } from '@/components/tg/TerminalLock';
import { RailDirections } from '@/components/tg/rail';

/** Xizmat plitkalari: har biri qidiruvning mavjud filtri (xizmat kodi yoki toifa). */
const NEEDS = [
  // terminal: terminal obunasi bilan ochiladi (egasi qarori 2026-11-29); obunasiz bosilsa qidiruvda devor chiqadi
  { key: 'unload', href: '/tg/search?cat=terminal&service=UNLOAD', Icon: ArrowsDownUpIcon, terminal: true },
  { key: 'load', href: '/tg/search?cat=terminal&service=LOAD', Icon: PackageIcon, terminal: true },
  { key: 'storage', href: '/tg/search?cat=terminal&service=STORAGE', Icon: WarehouseIcon, terminal: true },
  { key: 'svx', href: '/tg/search?cat=terminal&service=SVX', Icon: SealCheckIcon, terminal: true },
  { key: 'truck', href: '/tg/search?cat=truck', Icon: TruckIcon, terminal: false },
  { key: 'equipment', href: '/tg/search?cat=equipment', Icon: TrainIcon, terminal: false },
] as const;

type FleetMe = { park: { count: number } };

export default function TgHome() {
  const t = useTranslations('tg.home');
  const tp = useTranslations('tg.paywall');
  const { me } = useTg();
  const lang = useLang();
  const locale = useLocale();
  const router = useRouter();
  const [no, setNo] = useState('');
  const [bad, setBad] = useState(false);
  const [fleet, setFleet] = useState<number | null>(null);
  const [trialDays, setTrialDays] = useState<number | null>(null);
  const [bookable, setBookable] = useState<TerminalCard[] | null>(null);
  const [access, setAccess] = useState<TerminalAccess | null>(null);
  const [orders, setOrders] = useState<OrderCard[] | null>(null);

  useEffect(() => {
    // Ikkalasi ham jim: operator bo'lmasa 403, obuna yuklanmasa karta shunchaki chiqmaydi
    api<FleetMe>('/fleet/me').then((r) => setFleet(r.park.count)).catch(() => setFleet(null));
    // Obuna bitta so'rov (terminalAccess): sinov kartasi va terminal qulfi shundan
    terminalAccess().then((a) => {
      setAccess(a);
      setTrialDays(a.trialDays);
      // 2026-11-02: namunaga joy band qilinmaydi, "bo'sh joyli" qatorida ham chiqmaydi.
      // 2026-11-29: terminallar faqat terminal obunachisiga (server /paid/terminals obunasizga 402)
      if (!a.on) { setBookable([]); return; }
      api<Page<TerminalCard>>('/paid/terminals?bookable=1&limit=6').then((r) => setBookable(r.items.filter((x) => !x.isDemo))).catch(() => setBookable([]));
    }).catch(() => { setAccess({ on: false, priceSom: null, trialDays: null }); setBookable([]); });
    api<Page<OrderCard>>('/orders?scope=client&status=PENDING,CONFIRMED,IN_PROGRESS&limit=3').then((r) => setOrders(r.items)).catch(() => setOrders([]));
  }, []);

  /** Raqam(lar) vagon sahifasiga ?no= bilan: u yerda ro'yxatga olinadi va qidiruv bir marta ishlaydi. */
  function findWagon(e: React.FormEvent) {
    e.preventDefault();
    const nos = parseWagonNos(no).ok.slice(0, WAGON.batchMax);
    if (!nos.length) { setBad(true); return; }
    haptic();
    (document.activeElement as HTMLElement | null)?.blur();
    router.push(`/tg/wagon?no=${encodeURIComponent(nos.join(','))}`);
  }

  const name = me?.fullName?.split(/\s+/)[0];

  return (
    <main id="main" className="mx-auto max-w-md px-4 pb-8 pt-4">
      <h1 className="font-display text-xl font-bold">{name ? t('hello', { name }) : t('helloNoName')}</h1>
      <p className="mt-0.5 text-sm text-muted">{t('lead')}</p>
      <div className="mt-3"><PhoneCard /></div>

      {/* 1. Vagon qayerda: raqam shu yerda kiritiladi */}
      <form onSubmit={findWagon} className={`${CARD} mt-4 p-4`}>
        <label htmlFor="home-wagon" className="flex items-center gap-2 font-bold">
          <TrainRegionalIcon size={22} weight="duotone" className="text-teal" aria-hidden="true" />{t('wagonTitle')}
        </label>
        <div className="mt-3 flex gap-2">
          <input
            id="home-wagon" value={no} onChange={(e) => { setNo(e.target.value); setBad(false); }}
            inputMode="numeric" enterKeyHint="search" autoComplete="off" placeholder={t('wagonPh')}
            className="min-h-12 min-w-0 flex-1 rounded-xl border border-field bg-white px-4 font-mono text-lg tabular-nums tracking-wider outline-none focus:border-teal focus:ring-2 focus:ring-teal/25"
          />
          <button type="submit" className="inline-flex min-h-12 shrink-0 items-center rounded-xl bg-teal px-4 text-sm font-semibold text-white active:scale-[0.97]">{t('wagonFind')}</button>
        </div>
        <p className={`mt-2 text-xs ${bad ? 'text-red-700' : 'text-muted'}`}>{bad ? t('wagonBad') : t('wagonHint2', { n: WAGON.batchMax })}</p>
      </form>

      {/* 1a. Temir yo'l yuki: mijoz yo'nalishni tanlaydi, forma shunga moslanadi */}
      <div className="mb-2 mt-6 flex items-center justify-between">
        <h2 className="text-sm font-bold">{t('rail')}</h2>
        <Link href="/tg/rail" onClick={() => haptic()} className="-mr-2 inline-flex min-h-11 items-center px-2 text-xs font-semibold text-teal-ink">{t('railAll')}</Link>
      </div>
      <RailDirections />

      {/* 2. Operatorga o'z parki (faqat ulangan va tasdiqlangan operator) */}
      {fleet !== null ? (
        <Link href="/tg/fleet" onClick={() => haptic()} className={`${CARD} mt-3 flex items-center gap-3 border-teal/40 p-4 active:bg-sand`}>
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-teal text-white"><TrainIcon size={22} weight="duotone" aria-hidden="true" /></span>
          <span className="min-w-0"><span className="block font-bold">{t('fleet')}</span><span className="block text-xs text-muted">{t('fleetHint', { n: fleet })}</span></span>
          <ArrowRightIcon size={18} className="ml-auto shrink-0 text-muted" aria-hidden="true" />
        </Link>
      ) : null}

      {/* 3. Obunasizga sinov (faqat server taklif qilsa: online to'lov ulanmaguncha) */}
      {trialDays ? (
        <Link href="/tg/subscription" onClick={() => haptic()} className="mt-3 flex items-center gap-3 rounded-card bg-navy p-4 text-white active:opacity-90">
          <GiftIcon size={24} weight="duotone" className="shrink-0" aria-hidden="true" />
          <span className="min-w-0"><span className="block font-bold">{t('trial', { days: trialDays })}</span><span className="block text-xs text-white/80">{t('trialHint')}</span></span>
          <ArrowRightIcon size={18} className="ml-auto shrink-0" aria-hidden="true" />
        </Link>
      ) : null}

      {/* 4. Xizmat kerak: mijoz vazifasi bo'yicha */}
      <h2 className="mb-2 mt-6 text-sm font-bold">{t('needs')}</h2>
      <div className="grid grid-cols-2 gap-2">
        {NEEDS.map(({ key, href, Icon, terminal }) => (
          <Link key={key} href={href} onClick={() => haptic()} className={`${CARD} flex min-h-[84px] flex-col justify-between p-3 active:bg-sand`}>
            <span className="flex items-start justify-between gap-2">
              <Icon size={22} weight="duotone" className="text-teal" aria-hidden="true" />
              {/* Qulf faqat obunasi yo'q odamga va tekshiruv tugagach: obunachiga ortiqcha belgi chizilmaydi */}
              {terminal && access && !access.on ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-sand px-2 py-0.5 text-[10px] font-semibold text-muted"><LockSimpleIcon size={11} weight="bold" aria-hidden="true" />{tp('locked')}</span>
              ) : null}
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-bold leading-tight">{t(`need.${key}`)}</span>
              <span className="block text-[11px] leading-tight text-muted">{t(`need.${key}Hint`)}</span>
            </span>
          </Link>
        ))}
      </div>

      {/* 5. Deklarant va ekspeditor: saytdagi xizmatlar markazi (Telegram brauzerida ochiladi) */}
      <Link href="/services" onClick={(e) => { haptic(); openOut(locale, '/services')(e); }} className={`${CARD} mt-2 flex items-center gap-3 p-4 active:bg-sand`}>
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-teal-soft text-teal-ink"><StampIcon size={22} weight="duotone" aria-hidden="true" /></span>
        <span className="min-w-0"><span className="block font-bold">{t('docs')}</span><span className="block text-xs text-muted">{t('docsHint')}</span></span>
        <ArrowSquareOutIcon size={18} className="ml-auto shrink-0 text-muted" aria-hidden="true" />
      </Link>

      {/* 6. Shoshilinch yordam */}
      <Link href="/tg/urgent" onClick={() => haptic('medium')} className={`${CARD} mt-2 flex items-center gap-3 border-amber/40 p-4 active:bg-sand`}>
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-amber-soft text-amber-ink"><LightningIcon size={22} weight="fill" aria-hidden="true" /></span>
        <span className="min-w-0"><span className="block font-bold">{t('urgent')}</span><span className="block text-xs text-muted">{t('urgentHint')}</span></span>
        <ArrowRightIcon size={18} className="ml-auto shrink-0 text-muted" aria-hidden="true" />
      </Link>

      {/* 7. Faol buyurtmalar va bugun bo'sh joyli terminallar (bo'lsa) */}
      {orders && orders.length ? (
        <section className="mt-6">
          <div className="mb-1 flex items-center justify-between"><h2 className="text-sm font-bold">{t('orders')}</h2><Link href="/tg/orders" onClick={() => haptic()} aria-label={`${t('ordersAll')}: ${t('orders')}`} className="-mr-2 inline-flex min-h-11 items-center px-2 text-xs font-semibold text-teal-ink">{t('ordersAll')}</Link></div>
          <ul className="space-y-2">
            {orders.map((o) => (
              <li key={o.no}>
                <Link href={`/tg/orders/${o.no}`} onClick={() => haptic()} className={`${CARD} block p-3 active:bg-sand`}>
                  <div className="flex items-center gap-2"><span className="font-mono text-sm font-bold">{o.no}</span><StatusPill status={o.status} /><span className="ml-auto font-mono text-sm font-semibold tabular-nums">{som(o.totalTiyin, lang)}</span></div>
                  <p className="mt-1 truncate text-sm">{o.terminal.name}</p>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {bookable && bookable.length ? (
        <section className="mt-6">
          <h2 className="mb-2 text-sm font-bold">{t('bookable')}</h2>
          <div className="tg-strip -mx-4 px-4">
            {bookable.map((x) => <div key={x.id} className="w-[272px]"><TerminalRow t={x} lang={lang} /></div>)}
          </div>
        </section>
      ) : null}
    </main>
  );
}
