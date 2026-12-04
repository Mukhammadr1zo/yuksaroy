import { notFound } from 'next/navigation';
import { PhotoStrip } from '@/components/market/PhotoStrip';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { AGENT_COUNTRY_LABELS, CARGO_GROUP_LABELS, LISTING_LABELS, SEARCH_LABELS, SERVICE_TYPE_LABELS, type AgentCountry, type CargoGroup, type KycStatus, type RegionCode, type SearchLang, type WagonType } from '@yuksaroy/domain';
import { Link } from '@/i18n/navigation';
import { sapiOrNull } from '@/lib/server-api';
import { som, uzDate } from '@/lib/format';
import { ProfileReviews } from '@/components/market/ProfileReviews';
import { pageMeta } from '@/lib/seo';
import type { ServiceProfileCard } from '@/lib/types-market';
import { KycBadge } from '@/components/catalog/KycBadge';
import { MarketPhone } from '@/components/market/bits';
import { ReportButton } from '@/components/site/ReportButton';

type Params = { params: Promise<{ locale: string; id: string }> };
const load = (id: string) => sapiOrNull<ServiceProfileCard>(`/services/profiles/${encodeURIComponent(id)}`, 120);

export async function generateMetadata({ params }: Params) {
  const { locale, id } = await params;
  const [p, t] = await Promise.all([load(id), getTranslations({ locale, namespace: 'services.detail' })]);
  if (!p) return { title: t('notFound') };
  return pageMeta(locale, `/services/${id}`, { title: `${p.title} · YukSaroy`, description: p.description.slice(0, 160) || p.title, images: p.photos[0] ? [p.photos[0]] : undefined, noindex: p.isDemo });
}

/** Xizmat profili: nima qiladi, qayerda, tajriba, narx; telefon obunachiga; "So'rov qoldirish" shu tur bilan. */
export default async function ServiceProfilePage({ params }: Params) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const p = await load(id);
  if (!p) notFound();
  const [t, tg, tsv, ta, tp] = await Promise.all([getTranslations('services.detail'), getTranslations('services.grid'), getTranslations('services'), getTranslations('a11y'), getTranslations('services.profile')]);
  const d = p.details ?? {};
  const prices = p.prices ?? [];
  // Tafsilot qatorlari: bo'sh bo'lsa chiqmaydi
  const extra: [string, string][] = [
    [tp('countries'), (d.countries ?? []).map((c) => AGENT_COUNTRY_LABELS[lang][c as AgentCountry] ?? c).join(', ')],
    [tp('cargo'), (d.cargo ?? []).map((c) => CARGO_GROUP_LABELS[lang][c as CargoGroup] ?? c).join(', ')],
    [tp('wagons'), (d.wagonTypes ?? []).map((w) => LISTING_LABELS[lang].wagonType[w as WagonType] ?? w).join(', ') + (d.wagonSource ? ` (${tp(`src.${d.wagonSource}`)})` : '')],
  ].filter(([, v]) => v.trim()) as [string, string][];
  const lang = (['uz', 'ru', 'en'].includes(locale) ? locale : 'uz') as SearchLang;
  const regions = p.regions.length ? p.regions.map((r) => SEARCH_LABELS[lang].region[r as RegionCode] ?? r).join(', ') : tg('regionsAll');
  const facts: [string, string][] = [
    [t('regions'), regions],
    [t('experience'), p.experienceYears != null ? tg('years', { n: p.experienceYears }) : '-'],
    [t('price'), p.priceNote ?? tg('noPrice')],
    [t('since'), uzDate(p.createdAt, lang)],
  ];
  return (
    <div className="mx-auto max-w-4xl px-6 py-10">
      <Link href="/services" className="text-sm font-semibold text-teal-ink hover:text-navy">{t('back')}</Link>
      <p className="mt-4 font-mono text-xs uppercase tracking-wide text-teal-ink">{SERVICE_TYPE_LABELS[lang][p.serviceType]}</p>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="font-display min-w-0 text-3xl font-bold text-navy wrap-anywhere">{p.title}</h1>
        {p.isDemo ? <span className="rounded-full border border-amber/40 bg-amber-soft px-2.5 py-0.5 text-[11px] font-semibold text-amber-ink">{tsv('demo')}</span> : null}
      </div>
      {/* 0-100 ball: baholar, to'liqlik, javob tezligi, tasdiq (domain businessScore) */}
      {p.score != null && !p.isDemo ? (
        <p className="mt-2 inline-flex items-center gap-2 rounded-full bg-teal-soft px-3 py-1 text-sm font-semibold text-teal-ink" title={tp('scoreHint')}>
          {tp('score')}: <span className="font-mono tabular-nums">{p.score}/100</span>
          {p.ratingCount ? <span className="font-mono text-xs tabular-nums">★ {(p.ratingAvg ?? 0).toFixed(1)} · {p.ratingCount}</span> : null}
        </p>
      ) : null}
      {p.owner ? <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">{p.owner}{p.ownerOrg ? <KycBadge kyc={p.ownerOrg.kyc as KycStatus} /> : null}</p> : null}
      {/* Faqat noldan katta bo'lsa. Jadvalga (facts) qo'yilmaydi: bo'sh qiymatli qator "-" bo'lib turardi */}
      {p.doneCount ? <p className="mt-2 font-mono text-sm font-semibold tabular-nums text-teal-ink">{tg('done', { count: p.doneCount })}</p> : null}
      {p.isDemo ? <p className="mt-4 rounded-card border border-amber/30 bg-amber-soft px-4 py-3 text-sm text-amber-ink">{t('demoNote')}</p> : null}

      <dl className="mt-6 grid gap-3 sm:grid-cols-2">
        {facts.map(([k, v]) => (
          <div key={k} className="min-w-0 rounded-card border border-line bg-white px-4 py-3">
            <dt className="text-xs text-muted">{k}</dt>
            <dd className="mt-1 font-semibold wrap-anywhere">{v}</dd>
          </div>
        ))}
      </dl>
      <section className="mt-4 rounded-card border border-line bg-white p-4">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">{t('about')}</h2>
        <p className="mt-2 whitespace-pre-line text-sm wrap-anywhere">{p.description}</p>
      </section>
      {extra.length ? (
        <dl className="mt-4 grid gap-3 sm:grid-cols-2">
          {extra.map(([k, v]) => <div key={k} className="min-w-0 rounded-card border border-line bg-white px-4 py-3"><dt className="text-xs text-muted">{k}</dt><dd className="mt-1 font-semibold wrap-anywhere">{v}</dd></div>)}
        </dl>
      ) : null}
      {d.routes?.length ? (
        <section className="mt-4 rounded-card border border-line bg-white p-4">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">{tp('routes')}</h2>
          <ul className="mt-2 divide-y divide-line text-sm">
            {d.routes.map((r, i) => <li key={i} className="flex justify-between gap-3 py-2"><span className="wrap-anywhere">{r.from} → {r.to}</span>{r.days ? <span className="shrink-0 font-mono text-muted tabular-nums">{tp('days', { n: r.days })}</span> : null}</li>)}
          </ul>
        </section>
      ) : null}
      {prices.length ? (
        <section className="mt-4 rounded-card border border-line bg-white p-4">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">{tp('prices')}</h2>
          <ul className="mt-2 divide-y divide-line">
            {prices.map((x, i) => (
              <li key={i} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <span className="min-w-0 text-sm font-semibold wrap-anywhere">{x.name}</span>
                <span className="flex items-center gap-3">
                  <span className="font-mono text-sm tabular-nums">{som(x.priceTiyin, locale)} / {tp(`unit.${x.unit}`)}</span>
                  <Link href={`/services/request?type=${p.serviceType}&title=${encodeURIComponent(x.name)}`} className="rounded-full bg-teal px-4 py-1.5 text-xs font-semibold text-white hover:bg-teal-ink">{tp('order')}</Link>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <PhotoStrip photos={p.photos} alt={ta('photoOf', { name: p.title })} />
      {p.hasPhone && !p.isDemo ? (
        <section className="mt-4 rounded-card border border-line bg-white p-4">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">{t('phone')}</h2>
          <div className="mt-2"><MarketPhone kind="service" targetId={p.id} next={`/services/${p.id}`} /></div>
        </section>
      ) : null}

      <section className="mt-8 rounded-card border border-teal/40 bg-sand p-5">
        <h2 className="font-display text-xl font-bold text-navy">{t('askTitle')}</h2>
        <p className="mt-1 max-w-[62ch] text-sm text-muted">{t('askBody')}</p>
        <Link href={`/services/request?type=${p.serviceType}`} className="mt-4 inline-block rounded-full bg-teal px-6 py-2.5 font-semibold text-white transition hover:bg-teal-ink active:scale-[0.98]">{t('askCta')}</Link>
      </section>
      {p.isDemo ? null : <ProfileReviews id={p.id} avg={p.ratingAvg ?? null} count={p.ratingCount ?? 0} />}
      {p.isDemo ? null : <div className="mt-8"><ReportButton kind="service" targetId={p.id} /></div>}
    </div>
  );
}
