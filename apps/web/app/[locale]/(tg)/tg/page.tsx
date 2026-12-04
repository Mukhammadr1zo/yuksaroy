'use client';
/**
 * Mini App bosh sahifasi: mijoz vazifasidan boshlanadi (egasi so'rovi 2026-11-28/29, qayta dizayn 2026-12-05).
 *
 * Tartib: sarlavha va til tugmasi (chet elliklar ham kiradi); 1) vagon qayerda: to'q rangli asosiy blok,
 * raqam shu yerning o'zida; 2) temir yo'l yuki: import, eksport, ichki (uch ustunli plitka); 3) operatorga
 * «Mening vagonlarim»; 4) obunasizga 10 kunlik sinov; 5) xizmat kerak: tushirish, yuklash, saqlash, bojxona
 * ombori, avto, teplovoz (uch ustunli ixcham plitka); 6) deklarant va shoshilinch yordam yonma-yon;
 * 7) faol buyurtmalar va bo'sh joyli terminallar.
 * Har tugma ishlaydigan sahifaga olib boradi; backend kerak bo'lgan g'oyalar bu yerda yo'q.
 */
import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import {
  ArrowRightIcon, ArrowsDownUpIcon, ChatCircleTextIcon, HandshakeIcon, GiftIcon, LightningIcon, MagnifyingGlassIcon, PackageIcon, SealCheckIcon,
  StampIcon, StorefrontIcon, TrainIcon, TrainRegionalIcon, TruckIcon, WarehouseIcon,
} from '@phosphor-icons/react';
import { parseWagonNos, WAGON } from '@yuksaroy/domain';
import { Link, useRouter } from '@/i18n/navigation';
import { api } from '@/lib/api';
import { som } from '@/lib/format';
import { openOut } from '@/lib/open-out';
import type { OrderCard, Page, TerminalCard } from '@/lib/types';
import { StatusPill } from '@/components/order/bits';
import { BOT, haptic, useTg } from '@/components/tg/TgProvider';
import { CARD, PhoneCard, TerminalRow, useLang } from '@/components/tg/bits';
import { LangSwitch } from '@/components/tg/lang';
import { RailTiles } from '@/components/tg/rail';

/** Xizmat plitkalari: har biri qidiruvning mavjud filtri (xizmat kodi yoki toifa). */
const NEEDS = [
  { key: 'unload', href: '/tg/search?cat=terminal&service=UNLOAD', Icon: ArrowsDownUpIcon },
  { key: 'load', href: '/tg/search?cat=terminal&service=LOAD', Icon: PackageIcon },
  { key: 'storage', href: '/tg/search?cat=terminal&service=STORAGE', Icon: WarehouseIcon },
  { key: 'svx', href: '/tg/search?cat=terminal&service=SVX', Icon: SealCheckIcon },
  { key: 'truck', href: '/tg/search?cat=truck', Icon: TruckIcon },
  { key: 'equipment', href: '/tg/search?cat=equipment', Icon: TrainIcon },
] as const;

type FleetMe = { park: { count: number } };
type SubMe = { active: boolean; trial?: { days: number; available: boolean } };

/** Bo'lim sarlavhasi: chapda nom, o'ngda ixtiyoriy havola. Bir xil o'lcham va oraliq hamma bo'limda. */
function Head({ title, href, link }: { title: string; href?: string; link?: string }) {
  return (
    <div className="mb-2 mt-6 flex min-h-8 items-center justify-between">
      <h2 className="text-[13px] font-bold uppercase tracking-wide text-muted">{title}</h2>
      {href && link ? <Link href={href} onClick={() => haptic()} className="-mr-2 inline-flex min-h-11 items-center px-2 text-xs font-semibold text-teal-ink">{link}</Link> : null}
    </div>
  );
}

export default function TgHome() {
  const t = useTranslations('tg.home');
  const { me, setMe } = useTg();
  const lang = useLang();
  const locale = useLocale();
  const router = useRouter();
  const [no, setNo] = useState('');
  // Maydondan chiqilgan yoki 'Topish' bosilgan: shundan keyin qisqa raqam ham xato deb ko'rsatiladi
  const [checked, setChecked] = useState(false);
  const [fleet, setFleet] = useState<number | null>(null);
  const [trialDays, setTrialDays] = useState<number | null>(null);
  const [bookable, setBookable] = useState<TerminalCard[] | null>(null);
  const [orders, setOrders] = useState<OrderCard[] | null>(null);

  useEffect(() => {
    // Ikkalasi ham jim: operator bo'lmasa 403, obuna yuklanmasa karta shunchaki chiqmaydi
    api<FleetMe>('/fleet/me').then((r) => setFleet(r.park.count)).catch(() => setFleet(null));
    api<SubMe>('/subscription/me').then((s) => setTrialDays(!s.active && s.trial?.available ? s.trial.days : null)).catch(() => {});
    // 2026-11-02: namunaga joy band qilinmaydi, "bo'sh joyli" qatorida ham chiqmaydi
    // 2026-11-29: obunasizga kartalar qulflangan keladi, bu blokda ular chiqmaydi (terminallar obunachiga)
    api<Page<TerminalCard>>('/terminals?bookable=1&limit=6').then((r) => setBookable(r.items.filter((x) => !x.isDemo && !x.locked))).catch(() => setBookable([]));
    api<Page<OrderCard>>('/orders?scope=client&status=PENDING,CONFIRMED,IN_PROGRESS&limit=3').then((r) => setOrders(r.items)).catch(() => setOrders([]));
  }, []);

  /**
   * Vagon raqami aniq 8 xonali (egasi 2026-12-05). Ko'p xonali yoki harfli raqam darhol xato; qisqasi esa
   * tugagach (probel, maydondan chiqish yoki 'Topish'), aks holda yozish boshlanishi bilan qizil chiqardi.
   */
  const parts = no.split(/[\s,;]+/);
  const wrong = parts.find((p, i) => p && (/\D/.test(p) || p.length > 8 || (p.length < 8 && (checked || i < parts.length - 1))));

  /** Raqam(lar) vagon sahifasiga ?no= bilan: u yerda ro'yxatga olinadi va qidiruv bir marta ishlaydi. */
  function findWagon(e: React.FormEvent) {
    e.preventDefault();
    setChecked(true);
    const all = parts.filter(Boolean);
    const nos = parseWagonNos(all.filter((p) => /^\d{8}$/.test(p)).join(' ')).ok.slice(0, WAGON.batchMax);
    if (!nos.length || all.some((p) => !/^\d{8}$/.test(p))) { haptic('medium'); return; }
    haptic();
    (document.activeElement as HTMLElement | null)?.blur();
    router.push(`/tg/wagon?no=${encodeURIComponent(nos.join(','))}`);
  }

  const name = me?.fullName?.split(/\s+/)[0];

  const { tg } = useTg();
  /** Konsultatsiya va Hamroh bot orqali (egasi 2026-12-05): bot shu bo'lim bilan ochiladi va mijozdan hammasini so'raydi */
  const openBot = (start: 'hamroh' | 'konsult') => {
    haptic('medium');
    const url = `https://t.me/${BOT}?start=${start}`;
    if (tg) tg.openTelegramLink(url); else window.open(url, '_blank');
  };

  return (
    <main id="main" className="mx-auto max-w-md px-4 pb-8 pt-3">
      {/* Sarlavha: salomlashish va til (chet ellik ham bir bosishda o'z tiliga o'tadi) */}
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm text-muted">{name ? t('hello', { name }) : t('helloNoName')}</p>
          <h1 className="font-display text-[22px] font-bold leading-tight">{t('lead')}</h1>
        </div>
        <LangSwitch setMe={setMe} />
      </header>

      {/* 1. Vagon qayerda: asosiy harakat, to'q blok ichida */}
      <form onSubmit={findWagon} className="relative mt-4 overflow-hidden rounded-[22px] bg-navy p-4 text-white shadow-[0_12px_28px_rgb(0_35_82/0.22)]">
        {/* Bezak: rels chiziqlari, ma'no tashimaydi */}
        <svg aria-hidden="true" className="pointer-events-none absolute -right-6 -top-6 h-36 w-36 text-white/10" viewBox="0 0 100 100" fill="none" stroke="currentColor" strokeWidth="3">
          <path d="M20 100 L55 0 M45 100 L80 0" /><path d="M28 80 H62 M34 60 H66 M40 40 H71 M46 20 H75" />
        </svg>
        <label htmlFor="home-wagon" className="relative flex items-center gap-2 text-base font-bold">
          <TrainRegionalIcon size={22} weight="duotone" className="text-teal-lit" aria-hidden="true" />{t('wagonTitle')}
        </label>
        <div className="relative mt-3 flex gap-2">
          <input
            id="home-wagon" value={no} onChange={(e) => setNo(e.target.value)} onBlur={() => { if (no.trim()) setChecked(true); }}
            aria-invalid={!!wrong} aria-describedby="home-wagon-hint"
            inputMode="numeric" enterKeyHint="search" autoComplete="off" placeholder={t('wagonPh')}
            className={`min-h-12 min-w-0 flex-1 rounded-2xl bg-white px-4 font-mono text-lg tabular-nums tracking-wider text-ink outline-none placeholder:text-ink/40 focus:ring-2 ${wrong ? 'border-2 border-red-500 ring-red-400/40' : 'border-0 ring-teal-lit/60'}`}
          />
          <button type="submit" aria-label={t('wagonFind')} className="inline-flex min-h-12 shrink-0 items-center gap-1.5 rounded-2xl bg-teal px-4 text-sm font-semibold text-white active:scale-[0.97]">
            <MagnifyingGlassIcon size={18} weight="bold" aria-hidden="true" /><span>{t('wagonFind')}</span>
          </button>
        </div>
        {wrong ? (
          <p id="home-wagon-hint" role="alert" className="relative mt-2 rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-semibold text-white">{t('wagonWrong', { no: wrong.slice(0, 14), len: wrong.replace(/\D/g, '').length })}</p>
        ) : <p id="home-wagon-hint" className="relative mt-2 text-xs text-white/75">{t('wagonHint8', { n: WAGON.batchMax })}</p>}
      </form>

      <div className="mt-3"><PhoneCard /></div>

      {/* 2. Temir yo'l yuki */}
      <Head title={t('rail')} href="/tg/rail" link={t('railAll')} />
      <RailTiles />

      {/* 2a. Hamroh: yukni boshidan oxirigacha biz olib boramiz; yonida mutaxassis maslahati */}
      <button type="button" onClick={() => openBot('hamroh')} className="mt-3 flex w-full items-center gap-3 rounded-card bg-gradient-to-r from-teal to-teal-ink p-4 text-left text-white active:opacity-90">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/15"><HandshakeIcon size={24} weight="duotone" aria-hidden="true" /></span>
        <span className="min-w-0">
          <span className="block font-bold">{t('hamroh')}</span>
          <span className="block text-xs text-white/85">{t('hamrohHint')}</span>
        </span>
        <ArrowRightIcon size={18} className="ml-auto shrink-0" aria-hidden="true" />
      </button>
      <button type="button" onClick={() => openBot('konsult')} className={`${CARD} mt-2 flex w-full items-center gap-3 p-3 text-left active:bg-sand`}>
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-soft text-teal-ink"><ChatCircleTextIcon size={20} weight="duotone" aria-hidden="true" /></span>
        <span className="min-w-0"><span className="block text-sm font-bold">{t('consult')}</span><span className="block text-xs text-muted">{t('consultHint')}</span></span>
        <ArrowRightIcon size={18} className="ml-auto shrink-0 text-muted" aria-hidden="true" />
      </button>

      {/* 3. Operatorga o'z parki (faqat ulangan va tasdiqlangan operator) */}
      {fleet !== null ? (
        <Link href="/tg/fleet" onClick={() => haptic()} className={`${CARD} mt-3 flex items-center gap-3 border-teal/40 p-4 active:bg-sand`}>
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-teal text-white"><TrainIcon size={22} weight="duotone" aria-hidden="true" /></span>
          <span className="min-w-0"><span className="block font-bold">{t('fleet')}</span><span className="block text-xs text-muted">{t('fleetHint', { n: fleet })}</span></span>
          <ArrowRightIcon size={18} className="ml-auto shrink-0 text-muted" aria-hidden="true" />
        </Link>
      ) : null}

      {/* Terminal egasiga: o'z terminalini qo'shadi, admin tasdiqlagach sayt va Mini App da chiqadi (2026-12-05, OLX modeli) */}
      <Link href="/tg/terminals/new" onClick={() => haptic()} className={`${CARD} mt-3 flex items-center gap-3 p-4 active:bg-sand`}>
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-teal-soft text-teal-ink"><StorefrontIcon size={22} weight="duotone" aria-hidden="true" /></span>
        <span className="min-w-0"><span className="block font-bold">{t('addTerminal')}</span><span className="block text-xs text-muted">{t('addTerminalHint')}</span></span>
        <ArrowRightIcon size={18} className="ml-auto shrink-0 text-muted" aria-hidden="true" />
      </Link>

      {/* 4. Obunasizga sinov (faqat server taklif qilsa: online to'lov ulanmaguncha) */}
      {trialDays ? (
        <Link href="/tg/subscription" onClick={() => haptic()} className="mt-3 flex items-center gap-3 rounded-card bg-gradient-to-r from-teal to-teal-ink p-4 text-white active:opacity-90">
          <GiftIcon size={24} weight="duotone" className="shrink-0" aria-hidden="true" />
          <span className="min-w-0"><span className="block font-bold">{t('trial', { days: trialDays })}</span><span className="block text-xs text-white/85">{t('trialHint')}</span></span>
          <ArrowRightIcon size={18} className="ml-auto shrink-0" aria-hidden="true" />
        </Link>
      ) : null}

      {/* 5. Xizmat kerak: uch ustunli ixcham plitka, maslahat matni ekran o'quvchiga */}
      <Head title={t('needs')} />
      <div className="grid grid-cols-3 gap-2">
        {NEEDS.map(({ key, href, Icon }) => (
          <Link key={key} href={href} onClick={() => haptic()} aria-label={`${t(`need.${key}`)}: ${t(`need.${key}Hint`)}`}
            className={`${CARD} flex min-h-[92px] flex-col items-start justify-between p-3 transition active:scale-[0.97] active:bg-sand`}>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sand text-teal-ink"><Icon size={20} weight="duotone" aria-hidden="true" /></span>
            <span className="text-[13px] font-semibold leading-tight">{t(`need.${key}`)}</span>
          </Link>
        ))}
      </div>

      {/* 6. Deklarant/ekspeditor (sayt xizmatlar markazi) va shoshilinch yordam yonma-yon */}
      <div className="mt-2 grid grid-cols-2 gap-2">
        <Link href="/services" onClick={(e) => { haptic(); openOut(locale, '/services')(e); }} className={`${CARD} flex min-h-[92px] flex-col justify-between p-3 active:bg-sand`}>
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-soft text-teal-ink"><StampIcon size={20} weight="duotone" aria-hidden="true" /></span>
          <span><span className="block text-[13px] font-semibold leading-tight">{t('docs')}</span><span className="mt-0.5 block text-[11px] leading-tight text-muted">{t('docsHint')}</span></span>
        </Link>
        <Link href="/tg/urgent" onClick={() => haptic('medium')} className="flex min-h-[92px] flex-col justify-between rounded-card border border-amber/40 bg-amber-soft p-3 active:opacity-90">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber text-ink"><LightningIcon size={20} weight="fill" aria-hidden="true" /></span>
          <span><span className="block text-[13px] font-semibold leading-tight text-amber-ink">{t('urgent')}</span><span className="mt-0.5 block text-[11px] leading-tight text-amber-ink/80">{t('urgentHint')}</span></span>
        </Link>
      </div>

      {/* 7. Faol buyurtmalar va bugun bo'sh joyli terminallar (bo'lsa) */}
      {orders && orders.length ? (
        <section>
          <Head title={t('orders')} href="/tg/orders" link={t('ordersAll')} />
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
        <section>
          <Head title={t('bookable')} />
          <div className="tg-strip -mx-4 px-4">
            {bookable.map((x) => <div key={x.id} className="w-[272px]"><TerminalRow t={x} lang={lang} /></div>)}
          </div>
        </section>
      ) : null}
    </main>
  );
}
