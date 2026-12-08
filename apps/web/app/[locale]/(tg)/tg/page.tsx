'use client';
/**
 * Mini App bosh sahifasi: mijoz vazifasidan boshlanadi (egasi so'rovi 2026-11-28/29, qayta dizayn 2026-12-05).
 *
 * Tartib: sarlavha va til tugmasi (chet elliklar ham kiradi); 1) vagon qayerda: to'q rangli asosiy blok,
 * raqam shu yerning o'zida; 2) temir yo'l yuki: import, eksport, ichki (uch ustunli plitka); 3) operatorga
 * «Mening vagonlarim»; 4) obunasizga 10 kunlik sinov; 5) shoshilinch yordam; 6) faol buyurtmalar va bo'sh joyli
 * terminallar. "Xizmat kerak" plitkalari olib tashlandi (2026-12-05): terminal egasi o'zi kiritadi, admin tasdiqlaydi.
 * Har tugma ishlaydigan sahifaga olib boradi; backend kerak bo'lgan g'oyalar bu yerda yo'q.
 *
 * Qayta dizayn 2026-12-07 (egasi: "UI/UX bo'yicha kuchli qilib qayta qil"): bitta asosiy blok, qolgani bitta karta
 * oilasida. Ulangan operatorga asosiy blok = park holati (xulosa, KPI, ustuvor 3 muammo), vagon qidiruvi ixcham qator.
 * Mijozga va parki ulanmagan biznesga asosiy blok = vagon qidiruvi. Sinov va shoshilinch yordam endi banner emas, qator.
 */
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  ChatCircleTextIcon, HandshakeIcon, GiftIcon, LightningIcon, MagnifyingGlassIcon, TrainRegionalIcon, TrayArrowDownIcon,
} from '@phosphor-icons/react';
import { parseWagonNos, WAGON } from '@yuksaroy/domain';
import { Link, useRouter } from '@/i18n/navigation';
import { ApiError, api } from '@/lib/api';
import { som } from '@/lib/format';
import type { OrderCard, Page, TerminalCard } from '@/lib/types';
import { StatusPill } from '@/components/order/bits';
import { BOT, haptic, useTg } from '@/components/tg/TgProvider';
import { CARD, LoadError, PhoneCard, TerminalRow, useLang } from '@/components/tg/bits';
import { BusinessSteps, ProfileCheck, bizActions, useOpenSite } from '@/components/tg/audience';
import { Group, ParkHero, ParkSkeleton, Row, SearchRow, type HomePark } from '@/components/tg/home-park';
import { LangSwitch } from '@/components/tg/lang';
import { RailTiles } from '@/components/tg/rail';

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
  const ta = useTranslations('tg.audience');
  const { me, setMe } = useTg();
  const lang = useLang();
  const router = useRouter();
  const [no, setNo] = useState('');
  // Maydondan chiqilgan yoki 'Topish' bosilgan: shundan keyin qisqa raqam ham xato deb ko'rsatiladi
  const [checked, setChecked] = useState(false);
  // Operator parki: undefined yuklanmoqda, null ulanmagan (403/FLEET_LINK: jim), 'err' tashqi xizmat xatosi
  const [park, setPark] = useState<HomePark | null | 'err' | undefined>(undefined);
  const [matchN, setMatchN] = useState<number | null>(null);
  const [tryN, setTryN] = useState(0);
  const [trialDays, setTrialDays] = useState<number | null>(null);
  const [bookable, setBookable] = useState<TerminalCard[] | null>(null);
  const [orders, setOrders] = useState<OrderCard[] | null>(null);
  // Biznes profili to'liq: karta o'rniga salomlashish yonida galochka; bosilsa qadamlar ochiladi
  const [profileOk, setProfileOk] = useState(false);
  const [stepsOpen, setStepsOpen] = useState(false);

  useEffect(() => {
    // Ikkalasi ham jim: operator bo'lmasa 403, obuna yuklanmasa karta shunchaki chiqmaydi
    api<SubMe>('/subscription/me').then((s) => setTrialDays(!s.active && s.trial?.available ? s.trial.days : null)).catch(() => {});
    // 2026-11-02: namunaga joy band qilinmaydi, "bo'sh joyli" qatorida ham chiqmaydi
    api<Page<TerminalCard>>('/terminals?bookable=1&limit=6').then((r) => setBookable(r.items.filter((x) => !x.isDemo))).catch(() => setBookable([]));
    api<Page<OrderCard>>('/orders?scope=client&status=PENDING,CONFIRMED,IN_PROGRESS&limit=3').then((r) => setOrders(r.items)).catch(() => setOrders([]));
  }, []);

  useEffect(() => {
    api<HomePark>('/fleet/me')
      .then((r) => {
        setPark(r);
        api<{ requests: unknown[] }>('/fleet/matches').then((m) => setMatchN(m.requests.length)).catch(() => setMatchN(null));
      })
      .catch((e) => {
        const code = e instanceof ApiError ? e.body?.code : null;
        // Ulanmagan yoki operator emas: mijoz ko'rinishi; tashqi xizmat yiqilsa qayta urinish
        setPark(e instanceof ApiError && (e.status === 403 || e.status === 404 || code === 'FLEET_LINK' || code === 'FLEET_NONE') ? null : 'err');
      });
  }, [tryN]);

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
    const url = `https://t.me/${BOT}?start=${start}`;
    if (tg) tg.openTelegramLink(url); else window.open(url, '_blank');
  };

  const biz = me?.audience === 'BUSINESS';
  const kinds = me?.bizKinds ?? [];
  // Park bloki kutiladimi: biznes va (turlar tanlanmagan yoki vagon egasi)
  const maybeOp = biz && (!kinds.length || kinds.includes('ASSET_OWNER'));
  const linked = !!park && park !== 'err';
  const openSite = useOpenSite();
  const wrongMsg = wrong ? t('wagonWrong', { no: wrong.slice(0, 14), len: wrong.replace(/\D/g, '').length }) : null;

  /** Shoshilinch yordam va sinov: ikkala ko'rinishda guruh oxirida, banner emas */
  const tail = (
    <>
      <Row icon={LightningIcon} iconWeight="fill" chip="bg-amber-soft text-amber-ink" title={t('urgent')} hint={t('urgentHint')} href="/tg/urgent" strong />
      {trialDays ? <Row icon={GiftIcon} title={t('trial', { days: trialDays })} hint={t('park.trialRow')} href="/tg/subscription" /> : null}
    </>
  );

  return (
    <main id="main" className="mx-auto max-w-md px-4 pb-8 pt-3">
      {/* Sarlavha: salomlashish (profil to'liq bo'lsa galochka), operatorda tashkilot nomi, til */}
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex min-w-0 items-center gap-1 text-sm text-muted"><span className="truncate">{name ? t('hello', { name }) : t('helloNoName')}</span>{profileOk ? <ProfileCheck open={stepsOpen} onToggle={() => setStepsOpen((v) => !v)} /> : null}</p>
          <h1 className="truncate font-display text-[20px] font-bold leading-tight">{linked ? park.org.name : t('lead')}</h1>
        </div>
        <LangSwitch setMe={setMe} />
      </header>

      <div className="mt-3 empty:hidden"><PhoneCard /></div>

      {/* Biznes profili: to'liq bo'lmasa asosiy blokdan oldin keyingi qadam (bitta tugma), tekshiruvda bo'lsa ingichka qator,
          to'liq bo'lsa karta yo'q, sarlavhada galochka (bosilsa ro'yxat shu yerda ochiladi) */}
      {biz && me ? <div className="mt-3 empty:hidden"><BusinessSteps me={me} open={stepsOpen} onComplete={setProfileOk} /></div> : null}

      {/* Asosiy blok: operatorga park holati, boshqalarga vagon qidiruvi (ikkalasi birga hech qachon) */}
      {maybeOp && park === undefined ? <ParkSkeleton /> : linked ? <ParkHero data={park} /> : (
        <>
          {park === 'err' && maybeOp ? <div className="mt-4"><LoadError onRetry={() => { setPark(undefined); setTryN((n) => n + 1); }} /></div> : null}
          <form onSubmit={findWagon} className="tg-hero relative mt-4 overflow-hidden rounded-[22px] bg-navy p-4 text-white shadow-[0_12px_28px_rgb(0_35_82/0.22)]">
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
            {wrongMsg ? (
              <p id="home-wagon-hint" role="alert" className="relative mt-2 rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-semibold text-white">{wrongMsg}</p>
            ) : <p id="home-wagon-hint" className="relative mt-2 text-xs text-white/75">{t('wagonHint8', { n: WAGON.batchMax })}</p>}
          </form>
        </>
      )}

      {linked ? (
        <SearchRow value={no} onChange={setNo} onBlur={() => { if (no.trim()) setChecked(true); }} onSubmit={findWagon}
          wrong={!!wrong} placeholder={t('park.otherWagon')} label={t('wagonFind')} hint={t('wagonHint8', { n: WAGON.batchMax })} error={wrongMsg} />
      ) : null}

      {biz && me ? (
        // Biznes: ish qatorlari, keyin shoshilinch yordam va sinov
        park === undefined && maybeOp ? null : (
          <Group>
            {linked ? <Row icon={TrayArrowDownIcon} title={t('park.match')} hint={matchN ? undefined : t('park.matchEmpty')} value={matchN || undefined} href="/tg/fleet?tab=match" /> : null}
            {bizActions(me, linked).map((a) => (
              <Row key={a.key} icon={a.Icon} title={ta(`act.${a.key}`)} hint={ta(`actHint.${a.key}`)} href={a.href} onClick={a.site ? openSite(a.href) : undefined} />
            ))}
            {tail}
          </Group>
        )
      ) : (
        <>
          {/* Mijoz: temir yo'l yuki, keyin Hamroh, maslahat, shoshilinch yordam va sinov bitta guruhda */}
          <Head title={t('rail')} href="/tg/rail" link={t('railAll')} />
          <RailTiles />
          <Group>
            <Row icon={HandshakeIcon} title={t('hamroh')} hint={t('hamrohHint')} onClick={() => openBot('hamroh')} strong />
            <Row icon={ChatCircleTextIcon} title={t('consult')} hint={t('consultHint')} onClick={() => openBot('konsult')} />
            {tail}
          </Group>
        </>
      )}

      {/* Faol buyurtmalar va bugun bo'sh joyli terminallar (bo'lsa) */}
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
