'use client';
/**
 * Ommaviy oferta va shaxsga doir ma'lumotlarga rozilik (egasi 2026-12-05): katakcha va bazada jurnal.
 *
 * useConsent: GET /consent/me. Joriy versiyaga rozilik bo'lmasa ekran (Mini App) yoki oyna (kabinet) chiqadi,
 * "Qabul qilaman" POST /consent ga yoziladi (kim, qachon, versiya, kanal, IP). So'rov yiqilsa yoki API eski
 * bo'lsa foydalanuvchi to'silmaydi: rozilik keyingi kirishda so'raladi.
 */
import { useCallback, useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { ScalesIcon } from '@phosphor-icons/react';
import { LEGAL_VERSION } from '@yuksaroy/domain';
import { Link } from '@/i18n/navigation';
import { ApiError, api } from '@/lib/api';

type Me = { version: string; accepted: boolean };

export function useConsent(active: boolean) {
  const [state, setState] = useState<'wait' | 'ask' | 'ok'>('wait');
  useEffect(() => {
    if (!active || state !== 'wait') return;
    api<Me>('/consent/me')
      .then((m) => setState(m.accepted ? 'ok' : 'ask'))
      .catch(() => setState('ok'));
  }, [active, state]);
  return { state, pass: () => setState('ok') };
}

/** Hujjat havolasi: Telegram ichida tashqi brauzerda ochiladi (web view almashmasin). */
function DocLink({ path, children }: { path: string; children: React.ReactNode }) {
  const locale = useLocale();
  const onClick = (e: React.MouseEvent) => {
    const w = window.Telegram?.WebApp;
    if (!w?.initData) return;
    e.preventDefault();
    w.openLink(`${window.location.origin}${locale === 'uz' ? '' : `/${locale}`}${path}`);
  };
  return <Link href={path} onClick={onClick} target="_blank" className="font-semibold text-teal-ink underline underline-offset-2">{children}</Link>;
}

/** Rozilik formasi: Mini App to'liq ekran va kabinet oynasi uchun bitta. */
export function ConsentForm({ channel, onDone }: { channel: 'miniapp' | 'web'; onDone: () => void }) {
  const t = useTranslations('nav2.legalGate');
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(false);
  const accept = useCallback(async () => {
    setBusy(true); setErr(false);
    try {
      await api('/consent', { method: 'POST', body: JSON.stringify({ version: LEGAL_VERSION, channel }) });
      onDone();
    } catch (e) {
      // Eski sahifa: yangi tahrirni ko'rsatish uchun qayta yuklanadi
      if (e instanceof ApiError && e.body?.code === 'LEGAL_VERSION_STALE') { window.location.reload(); return; }
      setErr(true);
    } finally { setBusy(false); }
  }, [channel, onDone]);

  return (
    <div>
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-navy text-white"><ScalesIcon size={26} weight="duotone" aria-hidden="true" /></span>
      <h1 className="font-display mt-5 text-2xl font-bold leading-tight">{t('title')}</h1>
      <p className="mt-2 text-sm text-muted">{t('body')}</p>
      <label className="mt-5 flex cursor-pointer gap-3 rounded-2xl border border-line bg-white p-4 text-sm leading-relaxed">
        <input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0" />
        <span>{t.rich('check', {
          offer: (c) => <DocLink path="/oferta">{c}</DocLink>,
          privacy: (c) => <DocLink path="/privacy">{c}</DocLink>,
        })}</span>
      </label>
      {err ? <p role="alert" className="mt-3 text-sm text-red-700">{t('failed')}</p> : null}
      <button type="button" disabled={!on || busy} onClick={() => void accept()}
        className="mt-5 flex min-h-12 w-full items-center justify-center rounded-full bg-teal text-base font-semibold text-white active:scale-[0.98] disabled:bg-line disabled:text-muted">
        {busy ? t('saving') : t('accept')}
      </button>
    </div>
  );
}

/** Kabinet: kirgan foydalanuvchi joriy versiyaga rozi bo'lmagan bo'lsa ustiga chiqadigan oyna. */
export function ConsentModal() {
  const c = useConsent(true);
  if (c.state !== 'ask') return null;
  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-[100] flex items-end justify-center bg-ink/50 p-4 sm:items-center">
      <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl">
        <ConsentForm channel="web" onDone={c.pass} />
      </div>
    </div>
  );
}
