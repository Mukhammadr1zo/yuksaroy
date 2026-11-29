'use client';
/**
 * Temir yo'l so'rovi. Telegramdagi "Taklif yuborish" tugmasi (market.service notifyNew, RAIL) shu yerga olib keladi.
 *
 * Egasiga: takliflar, tanlash, bekor qilish; tanlangan ijrochining raqami (PhoneReveal offer).
 * Tasdiqlangan ijrochiga: taklif formasi va mijoz raqami (obuna bilan, PhoneReveal request).
 * Boshqalarga: taklifni kim berishi va tashkilotni ro'yxatdan o'tkazish yo'li.
 */
import { Suspense, useCallback, useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { ArrowRightIcon, SealCheckIcon } from '@phosphor-icons/react';
import { LISTING_LABELS, RAIL_NEED_KIND, type RailNeed, type WagonType } from '@yuksaroy/domain';
import { ApiError, api, post } from '@/lib/api';
import { som, tonne, uzDate, uzDateTime } from '@/lib/format';
import { openOut } from '@/lib/open-out';
import type { MarketRequest } from '@/lib/types-market';
import { Link } from '@/i18n/navigation';
import { DemoBadge, MarketStatusPill, OfferStatusPill } from '@/components/market/bits';
import { OfferForm } from '@/components/market/OfferForm';
import { PhoneReveal } from '@/components/catalog/PhoneReveal';
import { Notice } from '@/components/kabinet/bits';
import { confirmTg, haptic, useTg } from '@/components/tg/TgProvider';
import { BTN, BTN_GHOST, CARD, Err, LoadError, Missing, Row, Skeleton, useLang } from '@/components/tg/bits';

function SentLine() {
  const t = useTranslations('tg.rail.detail');
  const sp = useSearchParams();
  const s = sp.get('sent');
  if (s == null || !/^\d+$/.test(s)) return null;
  const n = Number(s);
  return <div className="mt-3"><Notice tone={n ? 'ok' : 'warn'}>{n ? t('sent', { count: n }) : t('sentNone')}</Notice></div>;
}

export default function TgRailRequest() {
  const { no } = useParams<{ no: string }>();
  const t = useTranslations('tg.rail.detail');
  const tr = useTranslations('tg.rail');
  const tc = useTranslations('tg.common');
  const td = useTranslations('services.detail');
  const locale = useLocale();
  const lang = useLang();
  const { tg } = useTg();
  const [r, setR] = useState<MarketRequest | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [kinds, setKinds] = useState<string[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(() => {
    setFailed(false);
    return api<MarketRequest>(`/market/requests/${encodeURIComponent(no)}`)
      .then((x) => setR(x.board === 'RAIL' ? x : null))
      .catch((e) => { if (!(e instanceof ApiError && e.status === 404)) setFailed(true); setR(null); });
  }, [no]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { api<{ kinds: string[] }>('/market/rail/me').then((x) => setKinds(x.kinds)).catch(() => setKinds([])); }, []);

  async function act(what: 'award' | 'cancel' | 'done', offerId?: string) {
    const ask = what === 'award' ? t('confirmAward') : what === 'cancel' ? t('confirmCancel') : null;
    if (ask && !(await confirmTg(tg, ask))) return;
    if (!r) return;
    setBusy(offerId ?? what); setErr(null);
    try { await post(`/market/requests/${r.id}/${what}`, offerId ? { offerId } : {}); haptic('medium'); await load(); }
    catch { setErr(tc('failed')); } finally { setBusy(null); }
  }

  if (r === undefined) return <main id="main" className="mx-auto max-w-md px-4 pt-4"><Skeleton /></main>;
  if (!r) return (
    <main id="main" className="mx-auto max-w-md px-4 py-10">
      {failed ? <LoadError onRetry={() => { setR(undefined); void load(); }} /> : <Missing text={t('notFound')} href="/tg/rail" label={t('all')} />}
    </main>
  );

  const own = !!r.offers;
  const offers = r.offers ?? [];
  const needs = (r.needs ?? []) as RailNeed[];
  const provider = !!kinds && needs.some((n) => kinds.includes(RAIL_NEED_KIND[n]));
  const wagons = [r.wagonsCount ? tr('wagonsN', { n: r.wagonsCount }) : '', r.wagonType ? LISTING_LABELS[lang].wagonType[r.wagonType as WagonType] : tr('anyType')].filter(Boolean).join(', ');

  return (
    <main id="main" className="mx-auto max-w-md px-4 pb-8 pt-4">
      <p className="font-mono text-xs uppercase tracking-wide text-teal-ink">{t('eyebrow')} · {r.no}</p>
      <div className="mt-1 flex flex-wrap items-center gap-2">
        <h1 className="font-display min-w-0 text-xl font-bold wrap-anywhere">{r.cargoName}</h1>
        <MarketStatusPill status={r.status} />
        {r.isDemo ? <DemoBadge /> : null}
      </div>
      {own && r.status === 'OPEN' ? <Suspense fallback={null}><SentLine /></Suspense> : null}
      {err ? <div className="mt-3"><Err>{err}</Err></div> : null}

      <dl className={`${CARD} mt-3 divide-y divide-line px-3`}>
        {r.direction ? <Row k={t('direction')} v={tr(`dir.${r.direction}`)} /> : null}
        <Row k={t('route')} v={<span className="inline-flex flex-wrap items-center justify-end gap-1">{r.fromText}<ArrowRightIcon size={14} className="text-teal" aria-hidden="true" />{r.toText}</span>} />
        <Row k={t('wagons')} v={wagons} />
        {r.weightT != null ? <Row k={t('weight')} v={tonne(r.weightT, locale)} mono /> : null}
        {r.loadDate ? <Row k={t('date')} v={uzDate(r.loadDate, locale)} mono /> : null}
        <Row k={t('needs')} v={needs.map((n) => tr(`need.${n}`)).join(', ')} />
      </dl>
      {r.description.trim() ? <p className="mt-3 whitespace-pre-line text-sm wrap-anywhere">{r.description}</p> : null}

      {own ? (
        <section className="mt-5">
          <h2 className="text-sm font-bold">{t('offers')} <span className="font-mono text-muted">{offers.length}</span></h2>
          {r.status === 'AWARDED' ? <div className="mt-2"><Notice tone="ok">{t('awardedNote')}</Notice></div> : null}
          {offers.length === 0 ? <p className="mt-2 rounded-card border border-dashed border-line p-4 text-sm text-muted">{t('noOffers')}</p> : null}
          <ul className="mt-2 space-y-2">
            {offers.map((o) => (
              <li key={o.id} className={`${CARD} p-3 ${o.status === 'AWARDED' ? 'border-teal' : ''}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{o.providerName ?? '-'}</span>
                  {o.providerOrg?.kyc === 'VERIFIED' ? <span className="inline-flex items-center gap-1 text-xs font-semibold text-teal-ink"><SealCheckIcon size={14} weight="fill" aria-hidden="true" />{t('verified')}</span> : null}
                  <OfferStatusPill status={o.status} />
                  <span className="ml-auto font-mono text-xs text-muted">{uzDateTime(o.createdAt, locale)}</span>
                </div>
                <p className="mt-1 font-mono text-sm text-navy tabular-nums">{o.priceTiyin != null ? som(o.priceTiyin, locale) : '-'}</p>
                {o.message ? <p className="mt-1 whitespace-pre-line text-sm">{o.message}</p> : null}
                {r.status === 'OPEN' && o.status === 'SENT' ? <button type="button" onClick={() => act('award', o.id)} disabled={busy !== null} className={`${BTN} mt-2`}>{busy === o.id ? t('awarding') : t('award')}</button> : null}
                {o.status === 'AWARDED' ? <div className="mt-2"><PhoneReveal kind="offer" targetId={o.id} next={`/tg/rail/${r.no}`} /></div> : null}
              </li>
            ))}
          </ul>
          {r.status === 'OPEN' ? <button type="button" onClick={() => act('cancel')} disabled={busy !== null} className={`${BTN_GHOST} mt-5`}>{t('cancel')}</button> : null}
          {r.status === 'AWARDED' ? <button type="button" onClick={() => act('done')} disabled={busy !== null} className={`${BTN_GHOST} mt-5`}>{t('done')}</button> : null}
        </section>
      ) : (
        <section className="mt-5 rounded-card border border-teal/40 bg-sand p-4">
          <h2 className="font-display text-lg font-bold text-navy">{t('offerTitle')}</h2>
          <div className="mt-3 space-y-3">
            {r.isDemo ? <Notice tone="warn">{td('demoNote')}</Notice>
              : provider || r.myOffer ? (
                <>
                  <OfferForm request={r} next={`/tg/rail/${r.no}`} me={r} source="tg" />
                  {r.status === 'OPEN' && provider ? <div className="text-sm"><span className="mr-2 text-xs font-semibold text-muted">{t('clientPhone')}</span><PhoneReveal kind="request" targetId={r.id} next={`/tg/rail/${r.no}`} /></div> : null}
                </>
              ) : kinds === null ? null : (
                <>
                  <p className="text-sm">{t('notProvider')}</p>
                  <Link href="/dashboard/organization" onClick={openOut(locale, '/dashboard/organization')} className={BTN}>{t('notProviderCta')}</Link>
                </>
              )}
          </div>
        </section>
      )}
    </main>
  );
}
