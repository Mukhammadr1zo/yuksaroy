'use client';
/**
 * Mini App'ga kirishda majburiy obuna (egasi 2026-12-05): Telegram kanal va Instagram.
 *
 * Telegram kanal server orqali tekshiriladi (GET /channel/check, bot getChatMember). Instagram obunasini
 * tekshirib bo'lmaydi (ochiq API yo'q): sahifaga o'tish tugmasi bosilgani shu qurilmada eslab qolinadi.
 * Server tekshira olmasa (unverified) yoki so'rov yiqilsa kirish to'silmaydi.
 */
import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { CheckCircleIcon, CheckIcon, InstagramLogoIcon, TelegramLogoIcon } from '@phosphor-icons/react';
import { api } from '@/lib/api';
import { haptic, type TgWebApp } from './TgProvider';

export const INSTAGRAM_URL = 'https://www.instagram.com/yuksaroy';
const IG_KEY = 'ys-ig-follow';
type Check = { required: boolean; ok: boolean; unverified?: boolean; url?: string | null };

const igDone = () => { try { return !!localStorage.getItem(IG_KEY); } catch { return true; } };

/** Obuna holati: 'wait' tekshirilmoqda, 'ask' ekran kerak, 'ok' o'tdi. */
export function useChannelGate(active: boolean) {
  const [state, setState] = useState<'wait' | 'ask' | 'ok'>('wait');
  const [check, setCheck] = useState<Check | null>(null);
  const run = useCallback(async () => {
    try {
      const c = await api<Check>('/channel/check');
      setCheck(c);
      setState(!c.required || (c.ok && igDone()) ? 'ok' : 'ask');
      return c;
    } catch { setState('ok'); return null; } // tarmoq yoki server xatosi mijozni ilovadan chiqarmasin
  }, []);
  useEffect(() => { if (active && state === 'wait') void run(); }, [active, state, run]);
  return { state, check, recheck: run, pass: () => setState('ok') };
}

export function ChannelGate({ tg, check, recheck, onPass }: { tg: TgWebApp | null; check: Check | null; recheck: () => Promise<Check | null>; onPass: () => void }) {
  const t = useTranslations('tg.gate');
  const [ig, setIg] = useState(igDone());
  const [tgOk, setTgOk] = useState(!!check?.ok && !check.unverified);
  const [busy, setBusy] = useState(false);
  const [miss, setMiss] = useState(false);
  const chanUrl = check?.url ?? 'https://t.me/yuksaroy_uzbekistan';

  const openTg = () => { haptic(); if (tg) tg.openTelegramLink(chanUrl); else window.open(chanUrl, '_blank'); };
  const openIg = () => {
    haptic();
    try { localStorage.setItem(IG_KEY, '1'); } catch { /* yopiq saqlash */ }
    setIg(true);
    if (tg) tg.openLink(INSTAGRAM_URL); else window.open(INSTAGRAM_URL, '_blank');
  };
  async function verify() {
    setBusy(true); setMiss(false);
    const c = await recheck();
    const ok = !c || c.ok;
    setTgOk(ok);
    setBusy(false);
    if (ok && igDone()) { haptic('medium'); onPass(); } else { setMiss(!ok); }
  }

  const Row = ({ done, icon, title, hint, cta, onClick }: { done: boolean; icon: React.ReactNode; title: string; hint: string; cta: string; onClick: () => void }) => (
    <div className={`flex items-center gap-3 rounded-2xl border p-3 ${done ? 'border-teal bg-teal-soft/50' : 'border-line bg-white'}`}>
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl">{icon}</span>
      <span className="min-w-0 flex-1"><span className="block text-sm font-bold">{title}</span><span className="block text-xs text-muted">{hint}</span></span>
      {done ? <CheckCircleIcon size={26} weight="fill" className="shrink-0 text-teal" aria-label={t('done')} />
        : <button type="button" onClick={onClick} className="min-h-10 shrink-0 rounded-full bg-navy px-4 text-xs font-semibold text-white active:scale-[0.97]">{cta}</button>}
    </div>
  );

  return (
    <main id="main" className="mx-auto flex min-h-[var(--tg-vh,100dvh)] max-w-md flex-col px-5 pb-8 pt-10">
      <p className="font-display text-lg font-bold tracking-tight text-navy">YukSaroy</p>
      <h1 className="font-display mt-6 text-2xl font-bold leading-tight">{t('title')}</h1>
      <p className="mt-2 text-sm text-muted">{t('lead')}</p>
      <div className="mt-6 grid gap-2">
        <Row done={tgOk} icon={<span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#229ED9] text-white"><TelegramLogoIcon size={24} weight="fill" aria-hidden="true" /></span>}
          title={t('telegram')} hint={t('tgHint')} cta={t('subscribe')} onClick={openTg} />
        <Row done={ig} icon={<span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-tr from-[#F58529] via-[#DD2A7B] to-[#8134AF] text-white"><InstagramLogoIcon size={24} weight="bold" aria-hidden="true" /></span>}
          title={t('instagram')} hint={t('igHint')} cta={t('follow')} onClick={openIg} />
      </div>
      {/* Nima olasiz: obuna buyruq emas, foyda sifatida (egasi 2026-12-05) */}
      <ul className="mt-5 grid gap-2">
        {(t.raw('perks') as string[]).map((p) => (
          <li key={p} className="flex gap-2 text-sm"><CheckIcon size={18} weight="bold" className="mt-0.5 shrink-0 text-teal" aria-hidden="true" />{p}</li>
        ))}
      </ul>
      {miss ? <p role="alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{t('notYet')}</p> : null}
      {!ig ? <p className="mt-3 text-xs text-muted">{t('igFirst')}</p> : null}
      <button type="button" disabled={busy || !ig} onClick={() => void verify()}
        className="mt-auto flex min-h-12 w-full items-center justify-center rounded-full bg-teal text-base font-semibold text-white active:scale-[0.98] disabled:bg-line disabled:text-muted">
        {busy ? t('checking') : t('check')}
      </button>
    </main>
  );
}
