'use client';
// Obuna: holat, buyurtma berish, to'lov ko'rsatmasi. Premium (e'lon uchun) bilan bir xil
// qo'lda to'lov yo'li: buyurtma PENDING, admin tasdiqlaydi, obuna ACTIVE bo'ladi.
// Kabinet (/dashboard/subscription) va Telegram Mini App (/tg/subscription) shu bitta kartani ko'rsatadi:
// api() ikkalasida ham o'z sessiyasini biladi (cookie yoki Bearer).
//
// Narx va tarkib faqat tarifdan (admin paneldagi "Tariflar"): ilgari karta sozlamadagi umumiy
// narxni ham bilardi va ikkisi zid ketardi. Tarif yo'q bo'lsa forma chizilmaydi: narxsiz
// buyurtma bo'lmaydi, odam keyinroq qaytadi.
import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { CheckCircleIcon, LockSimpleOpenIcon } from '@phosphor-icons/react';
import { SUBSCRIPTION_FALLBACK } from '@yuksaroy/domain';
import { api, post } from '@/lib/api';
import { som, uzDate, uzDateTime } from '@/lib/format';
import type { PlanCard } from '@/lib/subscription-price';
import { BTN_GHOST, BTN_PRIMARY, INPUT, Notice } from '@/components/kabinet/bits';
import { ConsentLine } from '@/components/site/ConsentLine';

/** Ulangan online to'lov tizimlari: bo'sh obyekt = faqat qo'lda to'lov. */
type PayLinks = { payme?: string; click?: string; uzum?: { serviceId: string; account: string; url: string } };
type Pending = { id: string; no: string; months: number; amountTiyin: number; createdAt: string; payInstructions: { method: string; details: string }; payLinks?: PayLinks };
type Grant = 'PHONE' | 'WAGON' | 'TERMINAL';
/** pricePerMonthSom null: shu ruxsatni beradigan tarif hozir sotuvda yo'q. */
type Plan = { grant: Grant; active: boolean; endsAt: string | null; pricePerMonthSom: number | null };
type Me = { active: boolean; endsAt: string | null; expired: { endsAt: string; reveals: number } | null; pricePerMonthSom: number; phoneRevealDaily: number; wagonSearchFree: number; wagonSearchDaily?: number; plans: Plan[]; catalog?: PlanCard[]; pending: Pending | null;
  /** Bir martalik bepul sinov: faqat online to'lov ulanmaguncha (server hal qiladi). */
  trial?: { days: number; available: boolean } };
type Created = { order: { id: string; no: string; months: number; amountTiyin: number }; payInstructions: { details: string } };

const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

/**
 * grant: shu ruxsatli tarif oldindan tanlanadi (Mini App terminal devoridagi "Obuna bo'lish" ->
 * ?plan=terminal). Kod emas, ruxsat bo'yicha: admin tarif kodini o'zgartirsa ham havola ishlayveradi.
 */
export function SubscriptionCard({ grant }: { grant?: Grant } = {}) {
  const t = useTranslations('subscription');
  const locale = useLocale();
  const [me, setMe] = useState<Me | null>(null);
  const [failed, setFailed] = useState(false);
  const [months, setMonths] = useState(1);
  /** Tanlangan tarifning kodi. */
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(false);
  const [created, setCreated] = useState<Created | null>(null);

  // again: "Qayta urinish" bosilganda so'rov takrorlanadi (xato sahifasi boshi berk bo'lmasin)
  const [again, setAgain] = useState(0);

  useEffect(() => {
    api<Me>('/subscription/me').then((m) => {
      setMe(m);
      // Birinchi tarif oldindan tanlangan: forma hech qachon narxsiz turmaydi
      if (m.catalog?.length) setCode((grant && m.catalog.find((c) => c.grants.length === 1 && c.grants[0] === grant)?.code) || m.catalog[0]!.code);
    }).catch(() => setFailed(true));
    // grant faqat birinchi ochilishda: keyin odam tanlovini o'zi o'zgartiradi
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [again]);

  async function cancelOrder(id: string) {
    setBusy(true); setErr(false);
    try { setMe(await post<Me>(`/subscription/orders/${id}/cancel`, {})); setCreated(null); }
    catch {
      setErr(true);
      // Admin ayni damda tasdiqlagan bo'lishi mumkin: shunda kutilayotgan buyurtma yo'qoladi
      // va karta forma blokiga o'tadi, u yerdagi xato matni esa boshqa gap
      api<Me>('/subscription/me').then((m) => { setMe(m); setErr(!!m.pending); }).catch(() => {});
    } finally { setBusy(false); }
  }

  const catalog = me?.catalog ?? [];
  // Tanlangani topilmasa birinchisi: null faqat tarif umuman yo'q bo'lganda
  const chosen = catalog.find((c) => c.code === code) ?? catalog[0] ?? null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!chosen) return;
    setBusy(true); setErr(false);
    try {
      setCreated(await post<Created>('/subscription/orders', { months, planCode: chosen.code }));
      // To'lov tugmalari (Payme, Click) /subscription/me dagi kutilayotgan buyurtma bilan keladi
      api<Me>('/subscription/me').then(setMe).catch(() => {});
    }
    catch { setErr(true); } finally { setBusy(false); }
  }

  async function startTrial() {
    setBusy(true); setErr(false);
    try { setMe(await post<Me>('/subscription/trial', {})); }
    catch { setErr(true); api<Me>('/subscription/me').then(setMe).catch(() => {}); }
    finally { setBusy(false); }
  }

  /** To'lov sahifasi: Mini App ichida Telegram brauzerida, saytda yangi varaqda. */
  const openPay = (url: string) => (e: React.MouseEvent) => {
    const w = window.Telegram?.WebApp;
    if (!w?.initData) return;
    e.preventDefault();
    w.openLink(url);
  };

  if (failed) return (
    <div role="alert" className="flex items-center justify-between gap-3 rounded-card border border-red-200 bg-red-50 py-1.5 pl-4 pr-1.5 text-sm text-red-700">
      <span>{t('loadFailed')}</span>
      <button type="button" onClick={() => { setFailed(false); setAgain((n) => n + 1); }} className="inline-flex min-h-11 shrink-0 items-center rounded-full px-3 font-semibold active:scale-[0.97]">{t('retry')}</button>
    </div>
  );
  if (!me) return <p className="text-sm text-muted">{t('title')}</p>;

  // Kutilayotgan buyurtma: hozir yaratilgani yoki oldingi safar yaratilib to'lanmagani
  const pending = created
    ? { id: created.order.id, no: created.order.no, months: created.order.months, amountTiyin: created.order.amountTiyin, details: created.payInstructions.details }
    : me.pending ? { id: me.pending.id, no: me.pending.no, months: me.pending.months, amountTiyin: me.pending.amountTiyin, details: me.pending.payInstructions.details } : null;

  const links: PayLinks = (pending && me.pending?.id === pending.id ? me.pending.payLinks : undefined) ?? {};

  // Ruxsatlar bir xil bo'lsa ro'yxat chizilmaydi: bugungi obunachilarga u hech narsa bermaydi
  const mixed = (me.plans ?? []).some((p) => p.active !== me.plans[0]!.active || p.endsAt !== me.plans[0]!.endsAt);

  return (
    <>
      <h1 className="font-display text-3xl font-bold">{t('title')}</h1>
      <p className="mt-1 max-w-2xl text-muted">{t('lead')}</p>
      {/* Uchta chegara: odam "to'laymanmi" degan qarorni aynan shu uch qator bilan qabul qiladi.
          Qamrov sanog'i (nechta terminal bor) bu yerda emas - u qarorga hech narsa bermaydi. */}
      <ul className="mt-3 max-w-md space-y-1.5 text-sm text-ink/85">
        <li className="flex gap-2"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-teal" aria-hidden="true" />{t('limits.phones', { n: me.phoneRevealDaily })}</li>
        <li className="flex gap-2"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-teal" aria-hidden="true" />{t('limits.wagon', { free: me.wagonSearchFree, daily: me.wagonSearchDaily ?? SUBSCRIPTION_FALLBACK.wagonSearchDaily })}</li>
        <li className="flex gap-2"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-teal" aria-hidden="true" />{t('limits.chat')}</li>
      </ul>

      <section className={`mt-6 flex items-center gap-3 rounded-card border p-5 ${me.active ? 'border-teal bg-teal-soft' : 'border-line bg-white'}`}>
        {me.active ? <CheckCircleIcon size={28} weight="fill" className="shrink-0 text-teal" aria-hidden="true" /> : <LockSimpleOpenIcon size={28} className="shrink-0 text-muted" aria-hidden="true" />}
        <div>
          <p className="font-semibold">{me.active ? t('active') : me.expired ? t('expiredTitle') : t('inactive')}</p>
          {me.active && me.endsAt ? <p className="font-mono text-sm text-muted">{t('activeUntil', { until: uzDateTime(me.endsAt, locale) })}</p> : null}
          {!me.active && me.expired ? (
            <p className="font-mono text-sm text-muted">
              {t('expiredOn', { date: uzDate(me.expired.endsAt, locale) })}
              {me.expired.reveals ? ` · ${t('expiredReveals', { count: me.expired.reveals })}` : ''}
            </p>
          ) : null}
        </div>
      </section>

      {mixed ? (
        <ul className="mt-3 max-w-md space-y-1 text-sm">
          {me.plans.map((p) => (
            <li key={p.grant} className="flex flex-wrap justify-between gap-2">
              <span className="text-muted">{t(`grant.${p.grant}`)}</span>
              <span className={`font-mono ${p.active ? 'font-semibold text-navy' : 'text-muted'}`}>
                {p.active && p.endsAt ? t('grantUntil', { until: uzDate(p.endsAt, locale) }) : t('grantOff')}
              </span>
            </li>
          ))}
        </ul>
      ) : null}

      {/* Bepul sinov: obuna yo'q, kutilayotgan buyurtma yo'q va server taklif qilsa */}
      {me.trial?.available && !pending ? (
        <section className="mt-6 max-w-md rounded-card border border-teal bg-teal-soft p-5">
          <p className="font-display text-lg font-bold text-navy">{t('trial.title', { days: me.trial.days })}</p>
          <p className="mt-1 text-sm text-ink/80">{t('trial.lead', { days: me.trial.days })}</p>
          {err ? <div className="mt-2"><Notice tone="err">{t('failed')}</Notice></div> : null}
          <button type="button" disabled={busy} onClick={startTrial} className={`${BTN_PRIMARY} mt-3`}>{busy ? t('sending') : t('trial.cta')}</button>
          <p className="mt-2 text-xs text-muted">{t('trial.note')}</p>
        </section>
      ) : null}

      {pending ? (
        <section className="mt-6 max-w-md rounded-card border border-line bg-white p-5 text-sm">
          <Notice tone="ok">{t('pending')}</Notice>
          <dl className="mt-3 space-y-1">
            <div className="flex justify-between gap-4"><dt className="text-muted">{t('orderNo')}</dt><dd className="font-mono">{pending.no}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-muted">{t('months')}</dt><dd className="font-mono">{t('month', { n: pending.months })}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-muted">{t('amount')}</dt><dd className="font-mono font-semibold tabular-nums">{som(pending.amountTiyin, locale)}</dd></div>
          </dl>
          {/* Online to'lov: tizim tasdiqlashi bilan obuna o'zi yoqiladi, admin kutilmaydi */}
          {links.payme || links.click || links.uzum ? (
            <>
              <p className="mt-3 text-xs font-semibold text-muted">{t('online.title')}</p>
              <div className="mt-2 grid gap-2">
                {links.payme ? <a href={links.payme} target="_blank" rel="noopener noreferrer" onClick={openPay(links.payme)} className={`${BTN_PRIMARY} text-center`}>{t('online.payme')}</a> : null}
                {links.click ? <a href={links.click} target="_blank" rel="noopener noreferrer" onClick={openPay(links.click)} className={`${BTN_PRIMARY} text-center`}>{t('online.click')}</a> : null}
                {links.uzum ? (
                  <>
                    <a href={links.uzum.url} target="_blank" rel="noopener noreferrer" onClick={openPay(links.uzum.url)} className={`${BTN_PRIMARY} text-center`}>{t('online.uzumCta')}</a>
                    <p className="text-xs text-muted">{t('online.uzum', { account: links.uzum.account })}</p>
                  </>
                ) : null}
              </div>
              <p className="mt-2 text-xs text-muted">{t('online.after')}</p>
              <p className="mt-4 text-xs font-semibold text-muted">{t('online.manual')}</p>
            </>
          ) : <p className="mt-3 text-xs font-semibold text-muted">{t('pay')}</p>}
          <p className="mt-1 whitespace-pre-line rounded-xl bg-sand p-3">{pending.details}</p>
          <p className="mt-2 text-xs text-muted">{t('afterPay')}</p>
          {/* Muddatni o'zgartirishning yagona yo'li: ochiq buyurtma turganda forma chizilmaydi */}
          <p className="mt-3 text-xs text-muted">{t('cancelHint')}</p>
          {err ? <Notice tone="err">{t('cancelFailed')}</Notice> : null}
          <button type="button" disabled={busy} onClick={() => cancelOrder(pending.id)} className={`${BTN_GHOST} mt-2`}>
            {busy ? t('cancelling') : t('cancelOrder')}
          </button>
        </section>
      ) : !chosen ? (
        <div className="mt-6 max-w-md"><Notice tone="warn">{t('noPlans')}</Notice></div>
      ) : (
        <form onSubmit={submit} className="mt-6 max-w-md space-y-4 rounded-card border border-line bg-white p-5">
          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold">{t('plan.label')}</legend>
            {catalog.map((c) => (
              <label key={c.code} className={`flex cursor-pointer gap-3 rounded-xl border p-3 ${chosen.code === c.code ? 'border-teal bg-teal-soft' : 'border-line'}`}>
                <input
                  type="radio" name="plan" value={c.code} checked={chosen.code === c.code}
                  onChange={() => { setCode(c.code); if (months > c.maxMonths) setMonths(c.maxMonths); }} className="mt-1"
                />
                <span className="min-w-0">
                  <span className="block font-semibold text-navy">{c.name?.[locale] ?? c.name?.uz ?? c.code}</span>
                  {/* Tavsif admin yozgan matn: shu sababli tarjima kaliti emas */}
                  <span className="mt-1 block space-y-0.5 text-xs text-muted">
                    {(c.features?.[locale] ?? c.features?.uz ?? []).map((f) => <span key={f} className="block">{f}</span>)}
                  </span>
                  <span className="mt-1 block font-mono text-sm tabular-nums text-navy">{t('perMonth', { price: som(c.priceMonthSom * 100, locale) })}</span>
                </span>
              </label>
            ))}
          </fieldset>
          <label className="block text-sm font-semibold">{t('months')}
            <select value={months} onChange={(e) => setMonths(Number(e.target.value))} className={`${INPUT} mt-1 font-mono`}>
              {MONTHS.filter((n) => n <= chosen.maxMonths).map((n) => <option key={n} value={n}>{t('month', { n })}</option>)}
            </select>
          </label>
          <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-xl bg-sand px-4 py-3">
            <span className="font-mono text-sm text-muted tabular-nums">{t('perMonth', { price: som(chosen.priceMonthSom * 100, locale) })}</span>
            <span className="font-mono text-lg font-bold text-navy tabular-nums">{t('total')}: {som(months * chosen.priceMonthSom * 100, locale)}</span>
          </div>
          {err ? <Notice tone="err">{t('failed')}</Notice> : null}
          <button type="submit" disabled={busy} className={BTN_PRIMARY}>{busy ? t('sending') : me.active || me.expired ? t('extend') : t('submit')}</button>
          <ConsentLine />
        </form>
      )}
    </>
  );
}
