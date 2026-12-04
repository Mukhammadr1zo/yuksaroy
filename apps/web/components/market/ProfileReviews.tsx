'use client';
// Xizmat profili baholari (2026-12-05): baho faqat shu ijrochini o'z so'roviga tanlagan mijozdan (server tekshiradi).
import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { api, hasSession, post } from '@/lib/api';
import { uzDate } from '@/lib/format';
import { Stars } from '@/components/reviews/Stars';

type Item = { id: string; rating: number; text: string | null; reply: string | null; createdAt: string; author: string | null };
type Mine = { canReview: boolean; already: { id: string; rating: number; text: string | null } | null };

export function ProfileReviews({ id, avg, count }: { id: string; avg: number | null; count: number }) {
  const t = useTranslations('services.profile');
  const locale = useLocale();
  const [items, setItems] = useState<Item[] | null>(null);
  const [mine, setMine] = useState<Mine | null>(null);
  const [rating, setRating] = useState(0);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sum, setSum] = useState({ avg, count });

  useEffect(() => {
    api<{ items: Item[] }>(`/services/profiles/${id}/reviews`).then((r) => setItems(r.items)).catch(() => setItems([]));
    if (hasSession()) api<Mine>(`/services/profiles/${id}/reviews/mine`).then(setMine).catch(() => setMine(null));
  }, [id]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!rating || busy) return;
    setBusy(true); setErr(null);
    try {
      const r = await post<{ ratingAvg: number | null; ratingCount: number }>(`/services/profiles/${id}/reviews`, { rating, text: text.trim() || undefined });
      setSum({ avg: r.ratingAvg, count: r.ratingCount });
      setMine({ canReview: false, already: { id: 'new', rating, text: text.trim() || null } });
      setText('');
      setItems((await api<{ items: Item[] }>(`/services/profiles/${id}/reviews`)).items);
    } catch { setErr(t('failed')); } finally { setBusy(false); }
  }

  return (
    <section className="mt-8">
      <div className="flex flex-wrap items-baseline gap-3">
        <h2 className="text-lg font-bold">{t('reviews')}</h2>
        {sum.count ? <span className="font-mono text-sm text-navy tabular-nums">{t('summary', { avg: `★ ${(sum.avg ?? 0).toFixed(1)}`, count: sum.count })}</span> : <span className="font-mono text-sm text-muted">{t('none')}</span>}
      </div>
      {items && items.length ? (
        <ul className="mt-3 space-y-3">
          {items.map((x) => (
            <li key={x.id} className="rounded-card border border-line bg-white p-4">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                <Stars n={x.rating} />
                <span className="font-semibold">{x.author ?? t('anonymous')}</span>
                <span className="font-mono text-xs text-muted">{uzDate(x.createdAt, locale)}</span>
              </div>
              {x.text ? <p className="mt-2 whitespace-pre-line text-sm text-ink/85">{x.text}</p> : null}
              {x.reply ? <p className="mt-3 rounded-xl bg-sand px-3 py-2 text-sm whitespace-pre-line">{x.reply}</p> : null}
            </li>
          ))}
        </ul>
      ) : <p className="mt-2 text-sm text-muted">{t('emptyBody')}</p>}

      {mine?.already ? <p className="mt-3 rounded-xl bg-teal-soft px-4 py-3 text-sm text-teal-ink">{t('thanks')}</p> : null}
      {mine?.canReview ? (
        <form onSubmit={send} className="mt-4 rounded-card border border-line bg-white p-4">
          <p className="font-semibold">{t('formTitle')}</p>
          <p className="mt-0.5 text-xs text-muted">{t('formHint')}</p>
          <div className="mt-3 flex gap-1" role="radiogroup" aria-label={t('formTitle')}>
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={String(n)} onClick={() => setRating(n)}
                className={`flex h-10 w-10 items-center justify-center rounded-full border text-lg transition-colors duration-150 ${rating >= n ? 'border-amber bg-amber-soft text-amber-ink' : 'border-line text-muted hover:border-teal'}`}>
                {'★'}
              </button>
            ))}
          </div>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={1000} placeholder={t('placeholder')}
            className="mt-3 w-full rounded-xl border border-field px-4 py-2.5 text-base outline-none transition focus:border-teal focus:ring-2 focus:ring-teal/25" />
          <button disabled={!rating || busy} className="mt-2 rounded-full bg-teal px-6 py-2.5 font-semibold text-white transition hover:bg-teal-ink disabled:opacity-60">
            {busy ? t('sending') : t('send')}
          </button>
          {err ? <p role="alert" className="mt-2 text-sm text-red-700">{err}</p> : null}
        </form>
      ) : null}
    </section>
  );
}
