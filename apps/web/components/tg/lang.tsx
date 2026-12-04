'use client';
/**
 * Mini App tili. Chet ellik foydalanuvchilar ham kiradi (egasi 2026-12-05): birinchi kirishda til so'raladi.
 * Ekran til noma'lum paytda chiqadi, shuning uchun uch tilda bir vaqtda yoziladi (tarjima faylidan emas).
 * Tanlov ikki joyda saqlanadi: profil (PATCH /auth/me, boshqa qurilmada ham) va shu qurilma (localStorage),
 * keyingi kirishda ekran qayta chiqmaydi.
 */
import { useState } from 'react';
import { useLocale } from 'next-intl';
import { CheckIcon, GlobeHemisphereEastIcon } from '@phosphor-icons/react';
import { routing } from '@/i18n/routing';
import { usePathname, useRouter } from '@/i18n/navigation';
import { api } from '@/lib/api';
import type { Me } from '@/lib/types-auth';
import { haptic } from './TgProvider';

export type Lang = (typeof routing.locales)[number];
export const LANGS: { code: Lang; name: string; hello: string }[] = [
  { code: 'uz', name: "O'zbekcha", hello: 'Davom etish' },
  { code: 'ru', name: 'Русский', hello: 'Продолжить' },
  { code: 'en', name: 'English', hello: 'Continue' },
];
const KEY = 'ys-tg-lang';

/** Shu qurilmada til tanlanganmi. localStorage yopiq bo'lsa (ba'zi WebView) "tanlangan" deb olinadi: ekran har safar chiqmasin. */
export function langChosen(): boolean {
  try { return !!localStorage.getItem(KEY); } catch { return true; }
}
/** Shu qurilmada tanlangan til (bo'lsa). Profildagi tildan ustun: profilni saqlash o'tmasa ham tanlov qaytib ketmaydi. */
export function storedLang(): Lang | null {
  try { const v = localStorage.getItem(KEY); return v && (routing.locales as readonly string[]).includes(v) ? (v as Lang) : null; } catch { return null; }
}
/** Telegram tili bizning uch tilimizdan biri bo'lsa o'sha, aks holda chet ellik uchun inglizcha. */
export function guessLang(code: string | undefined | null): Lang {
  const c = (code ?? '').toLowerCase().slice(0, 2);
  if (c === 'uz') return 'uz';
  if (c === 'ru' || c === 'kk' || c === 'ky' || c === 'tg' || c === 'be' || c === 'uk') return 'ru';
  return c ? 'en' : 'uz';
}

/** Tilni o'rnatadi: profil, qurilma va URL. setMe bo'lsa javobdagi profil yangilanadi. to: shu tilda ochiladigan yo'l (bo'lmasa joriy sahifa). */
export function useSetLang(setMe?: (m: Me) => void) {
  const router = useRouter();
  const pathname = usePathname();
  const locale = useLocale();
  return async (l: Lang, to?: string) => {
    try { localStorage.setItem(KEY, l); } catch { /* yopiq saqlash */ }
    haptic('medium');
    try { const m = await api<Me>('/auth/me', { method: 'PATCH', body: JSON.stringify({ locale: l }) }); setMe?.(m); } catch { /* til URL da baribir o'zgaradi */ }
    if (l !== locale || to) router.replace(to ?? `${pathname}${window.location.search}`, { locale: l });
  };
}

/** Birinchi kirish ekrani: uch til, Telegram tili oldindan belgilangan. */
export function LangGate({ suggested, onDone }: { suggested: Lang; onDone: (l: Lang) => void }) {
  const [pick, setPick] = useState<Lang>(suggested);
  const cur = LANGS.find((x) => x.code === pick)!;
  return (
    <main id="main" className="mx-auto flex min-h-[var(--tg-vh,100dvh)] max-w-md flex-col px-5 pb-8 pt-10">
      <div className="flex items-center gap-2 text-navy">
        <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-navy text-white"><GlobeHemisphereEastIcon size={22} weight="duotone" aria-hidden="true" /></span>
        <span className="font-display text-lg font-bold tracking-tight">YukSaroy</span>
      </div>
      <h1 className="font-display mt-8 text-2xl font-bold leading-tight">Tilni tanlang</h1>
      <p className="mt-1 text-base text-muted">Выберите язык · Choose language</p>
      <div role="radiogroup" aria-label="Til / Язык / Language" className="mt-6 grid gap-2">
        {LANGS.map((l) => {
          const on = l.code === pick;
          return (
            <button
              key={l.code} type="button" role="radio" aria-checked={on} lang={l.code}
              onClick={() => { haptic(); setPick(l.code); }}
              className={`flex min-h-14 items-center gap-3 rounded-2xl border px-4 text-left transition active:scale-[0.99] ${on ? 'border-teal bg-teal-soft/60' : 'border-line bg-white'}`}
            >
              <span className="w-8 font-mono text-xs font-bold uppercase text-muted">{l.code}</span>
              <span className="text-base font-semibold">{l.name}</span>
              <span className={`ml-auto flex h-6 w-6 items-center justify-center rounded-full ${on ? 'bg-teal text-white' : 'border border-line'}`}>{on ? <CheckIcon size={14} weight="bold" aria-hidden="true" /> : null}</span>
            </button>
          );
        })}
      </div>
      <button type="button" lang={pick} onClick={() => onDone(pick)} className="mt-auto flex min-h-12 w-full items-center justify-center rounded-full bg-teal text-base font-semibold text-white active:scale-[0.98]">{cur.hello}</button>
    </main>
  );
}

/** Bosh sahifa sarlavhasidagi kichik til tugmasi: bosilganda uch til ro'yxati ochiladi. */
export function LangSwitch({ setMe }: { setMe?: (m: Me) => void }) {
  const locale = useLocale() as Lang;
  const set = useSetLang(setMe);
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button type="button" aria-haspopup="listbox" aria-expanded={open} onClick={() => { haptic(); setOpen((v) => !v); }}
        className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-line bg-white px-3 text-xs font-bold uppercase active:scale-[0.97]">
        <GlobeHemisphereEastIcon size={16} aria-hidden="true" />{locale}
      </button>
      {open ? (
        <>
          <button type="button" aria-hidden="true" tabIndex={-1} className="fixed inset-0 z-30 cursor-default" onClick={() => setOpen(false)} />
          <ul role="listbox" className="absolute right-0 z-40 mt-2 w-44 overflow-hidden rounded-2xl border border-line bg-white py-1 shadow-lg">
            {LANGS.map((l) => (
              <li key={l.code} role="option" aria-selected={l.code === locale}>
                <button type="button" lang={l.code} onClick={() => { setOpen(false); void set(l.code); }}
                  className={`flex min-h-11 w-full items-center gap-2 px-3 text-left text-sm ${l.code === locale ? 'font-semibold text-teal-ink' : ''} active:bg-sand`}>
                  {l.name}{l.code === locale ? <CheckIcon size={14} weight="bold" className="ml-auto" aria-hidden="true" /> : null}
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}
