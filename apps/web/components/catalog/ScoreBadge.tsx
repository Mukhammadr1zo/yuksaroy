// Biznes balli 0-100 (2026-12-05): baholar, to'liqlik, javob tezligi, tasdiq. E'lon va xizmat sahifalarida bir xil.
import { getTranslations } from 'next-intl/server';

export async function ScoreBadge({ score, className = '' }: { score: number | null | undefined; className?: string }) {
  if (score == null) return null;
  const t = await getTranslations('listing.detail');
  const tone = score >= 75 ? 'bg-teal-soft text-teal-ink' : score >= 50 ? 'bg-sand text-navy' : 'bg-amber-soft text-amber-ink';
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${tone} ${className}`} title={t('scoreHint')}>
      {t('score')} <span className="font-mono tabular-nums">{score}/100</span>
    </span>
  );
}
