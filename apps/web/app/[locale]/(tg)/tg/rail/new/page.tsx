'use client';
/**
 * Temir yo'l so'rovi formasi. Yo'nalish ?dir= dan keladi va yordam turlari unga qarab oldindan
 * belgilanadi (import/eksport: vagon + ekspeditor + deklarant; ichki: faqat vagon). Maydonlar
 * validateRequest (domain) bilan tekshiriladi: server ham aynan shu qoidani ishlatadi.
 */
import { Suspense, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { CheckSquareIcon, ShieldCheckIcon, SquareIcon } from '@phosphor-icons/react';
import {
  LISTING_LABELS, RAIL_DEFAULT_NEEDS, RAIL_DIRECTIONS, RAIL_NEEDS, WAGON_TYPES, uzLocalDate, validateRequest, wagonLoadIssue,
  type RailDirection, type RailNeed, type WagonType,
} from '@yuksaroy/domain';
import { useRouter } from '@/i18n/navigation';
import { ApiError, post } from '@/lib/api';
import type { FieldErrors, MarketRequest } from '@/lib/types-market';
import { haptic, useClosingConfirmation, useTg } from '@/components/tg/TgProvider';
import { BTN, CHIP, CARD, Err, INPUT, useLang } from '@/components/tg/bits';
import { SuggestInput, cargoTypes, mainCargo, stations, wagonsFor } from '@/components/tg/suggest';

const isDir = (v: string | null): v is RailDirection => !!v && (RAIL_DIRECTIONS as readonly string[]).includes(v);
/** Server bilan bir xil qoida (domain validateRequest); sarlavha serverda yo'l va vagon sonidan tuziladi */
const check = (b: Record<string, unknown>) => validateRequest({ ...b, title: '', description: (b.description as string | undefined) ?? '' } as never, uzLocalDate(new Date())) as FieldErrors;

function Label({ text, opt, err, children }: { text: string; opt?: string; err?: string | null; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-xs font-semibold text-muted">{text}{opt ? <span className="font-normal"> ({opt})</span> : null}</span>
      <span className="mt-1 block">{children}</span>
      {err ? <span className="mt-1 block text-xs text-red-700">{err}</span> : null}
    </label>
  );
}

function RailForm() {
  const t = useTranslations('tg.rail');
  const tf = useTranslations('tg.rail.form');
  const te = useTranslations('market.err');
  const lang = useLang();
  const router = useRouter();
  const { me } = useTg();
  const sp = useSearchParams();
  const first = sp.get('dir');
  const [dir, setDir] = useState<RailDirection>(isDir(first) ? first : 'IMPORT');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [cargo, setCargo] = useState('');
  const [picked, setPicked] = useState<WagonType | '' | null>(null);
  // Yuk turiga qarab tavsiya: odam o'zi tanlamaguncha birinchi tavsiya tanlangan turadi, tanlagach uning tanlovi qoladi
  const rec = useMemo(() => wagonsFor(cargo), [cargo]);
  const wagonType: WagonType | '' = picked ?? rec[0] ?? '';
  const setWagonType = (w: WagonType | '') => { haptic(); setPicked(w); };
  const [wagons, setWagons] = useState('');
  const [weight, setWeight] = useState('');
  const [date, setDate] = useState('');
  const [needs, setNeeds] = useState<RailNeed[]>(RAIL_DEFAULT_NEEDS[isDir(first) ? first : 'IMPORT']);
  const [note, setNote] = useState('');
  // Hisob raqami oldindan qo'yiladi, lekin odam o'zi ko'rib yuboradi: u ijrochilarga ochiladi
  const [phone, setPhone] = useState(me?.phone ?? '');
  const [busy, setBusy] = useState(false);
  const [errs, setErrs] = useState<FieldErrors>({});
  const [tried, setTried] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const dirty = !!(from || to || cargo || wagons);
  // Takliflar manbalari: bir marta yaratiladi, aks holda har harfda qidiruv qayta boshlanardi
  const fromSrc = useMemo(() => stations(lang, dir === 'IMPORT'), [lang, dir]);
  const toSrc = useMemo(() => stations(lang, dir === 'EXPORT'), [lang, dir]);
  const cargoLocal = useMemo(() => mainCargo(lang), [lang]);
  useClosingConfirmation(dirty && !busy);

  const body = useMemo(() => ({
    board: 'RAIL', direction: dir, fromText: from.trim(), toText: to.trim(), cargoName: cargo.trim(),
    wagonType: wagonType || undefined, wagonsCount: wagons ? Number(wagons) : undefined,
    weightT: weight ? Number(weight) : undefined, loadDate: date || undefined, needs,
    description: note.trim() || undefined, contactPhone: phone.trim() || undefined,
  }), [dir, from, to, cargo, wagonType, wagons, weight, date, needs, note, phone]);

  function pickDir(d: RailDirection) {
    haptic(); setDir(d); setNeeds(RAIL_DEFAULT_NEEDS[d]);
  }
  function toggleNeed(n: RailNeed) {
    haptic();
    setNeeds((x) => (x.includes(n) ? x.filter((y) => y !== n) : RAIL_NEEDS.filter((y) => y === n || x.includes(y))));
  }
  // Birinchi yuborishdan keyin xatolar jonli: maydon to'g'rilanishi bilan uning xatosi yo'qoladi.
  // Server xatosi (errs) esa keyingi yuborishgacha turadi
  const live = useMemo(() => (tried ? check(body) : {}), [tried, body]);
  // Bir vagonga to'g'ri keladigan tonna va me'yor (vagon turi tanlanmasa umumiy oraliq)
  const wNum = weight ? Number(weight) : null;
  const cNum = wagons ? Number(wagons) : null;
  const perWagon = wNum && cNum ? Math.round((wNum / cNum) * 10) / 10 : null;
  const load = wagonLoadIssue(wNum, cNum, wagonType || null);
  const typeName = wagonType ? LISTING_LABELS[lang].wagonType[wagonType] : t('anyWagon');
  const err = (k: string) => {
    const c = errs[k] ?? live[k];
    return c ? (te.has(c) ? te(c) : te('INVALID')) : null;
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setFailed(null); setTried(true); setErrs({});
    if (Object.keys(check(body)).length) { setFailed(tf('fix')); return; }
    setBusy(true);
    try {
      const r = await post<MarketRequest & { sentReal?: number | null }>('/market/requests', body);
      haptic('medium');
      router.replace(`/tg/rail/${r.no}${r.sentReal != null ? `?sent=${r.sentReal}` : ''}`);
    } catch (x) {
      const b = x instanceof ApiError ? x.body : null;
      if (b?.errors) { setErrs(b.errors); setFailed(tf('fix')); }
      else setFailed(te(b?.code === 'RATE_LIMITED' ? 'RATE_LIMITED' : 'generic'));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div>
        <p className="text-xs font-semibold text-muted">{tf('direction')}</p>
        <div className="mt-1 grid grid-cols-3 gap-1 rounded-full bg-sand p-1 text-xs font-semibold">
          {RAIL_DIRECTIONS.map((d) => (
            <button key={d} type="button" aria-pressed={dir === d} onClick={() => pickDir(d)} className={`min-h-10 rounded-full px-1 ${dir === d ? 'bg-white shadow-sm' : 'text-muted'}`}>{t(`dirShort.${d}`)}</button>
          ))}
        </div>
        <p className="mt-1 text-xs text-muted">{t(`dir.${dir}`)}: {t(`dirHint.${dir}`)}</p>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <Label text={tf('from')} err={err('fromText')}><SuggestInput className={INPUT} value={from} maxLength={200} placeholder={tf(`fromPh.${dir}`)} onChange={setFrom} remote={fromSrc} /></Label>
        <Label text={tf('to')} err={err('toText')}><SuggestInput className={INPUT} value={to} maxLength={200} placeholder={tf(`toPh.${dir}`)} onChange={setTo} remote={toSrc} /></Label>
      </div>
      <Label text={tf('cargo')} err={err('cargoName')}><SuggestInput className={INPUT} value={cargo} maxLength={120} placeholder={tf('cargoPh')} onChange={setCargo} local={cargoLocal} remote={cargoTypes} min={3} /></Label>

      <div>
        <p className="text-xs font-semibold text-muted">{tf('wagonType')}</p>
        {rec.length ? <p className="mt-0.5 text-xs text-teal-ink">{tf('recommend', { types: rec.map((w) => LISTING_LABELS[lang].wagonType[w]).join(', ') })}</p> : null}
        <div className="mt-1 flex flex-wrap gap-1.5">
          <button type="button" aria-pressed={!wagonType} onClick={() => setWagonType('')} className={CHIP(!wagonType)}>{t('anyType')}</button>
          {WAGON_TYPES.map((w) => <button key={w} type="button" aria-pressed={wagonType === w} onClick={() => setWagonType(w)} className={`${CHIP(wagonType === w)} ${wagonType !== w && rec.includes(w) ? 'ring-2 ring-teal/40' : ''}`}>{LISTING_LABELS[lang].wagonType[w]}</button>)}
        </div>
      </div>

      <div className="grid grid-cols-3 items-end gap-2">
        <Label text={tf('wagons')} err={err('wagonsCount')}><input className={`${INPUT} font-mono`} value={wagons} inputMode="numeric" onChange={(e) => setWagons(e.target.value.replace(/\D/g, '').slice(0, 3))} /></Label>
        <Label text={tf('weight')} opt={tf('optional')} err={load ? null : err('weightT')}><input className={`${INPUT} font-mono`} value={weight} inputMode="decimal" onChange={(e) => setWeight(e.target.value.replace(/[^\d.]/g, ''))} /></Label>
        <Label text={tf('date')} opt={tf('optional')} err={err('loadDate')}><input className={`${INPUT} px-2`} type="date" value={date} min={uzLocalDate(new Date())} onChange={(e) => setDate(e.target.value)} /></Label>
      </div>
      {/* Logik nazorat: ikkala son yozilishi bilan jonli. Me'yordan chiqsa yuborish to'xtaydi (validateRequest ham shu qoida) */}
      {load ? (
        <p role="alert" className="-mt-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {tf(load.code === 'OVERLOAD' ? 'loadOver' : 'loadUnder', { per: load.perWagon, type: typeName, min: load.min, max: load.max })}
        </p>
      ) : perWagon != null ? <p className="-mt-2 text-xs text-muted">{tf('loadOk', { per: perWagon })}</p> : null}

      <div>
        <p className="text-xs font-semibold text-muted">{tf('needs')}</p>
        <div className="mt-1 grid gap-1.5">
          {RAIL_NEEDS.map((n) => {
            const on = needs.includes(n);
            return (
              <button key={n} type="button" role="checkbox" aria-checked={on} onClick={() => toggleNeed(n)} className={`${CARD} flex min-h-11 items-center gap-2 px-3 py-2 text-left ${on ? 'border-teal bg-teal-soft/40' : ''}`}>
                {on ? <CheckSquareIcon size={20} weight="fill" className="shrink-0 text-teal" aria-hidden="true" /> : <SquareIcon size={20} className="shrink-0 text-muted" aria-hidden="true" />}
                <span className="text-sm font-semibold">{t(`need.${n}`)}</span>
                <span className="text-xs text-muted">{t(`needHint.${n}`)}</span>
              </button>
            );
          })}
        </div>
        {err('needs') ? <p className="mt-1 text-xs text-red-700">{err('needs')}</p> : null}
      </div>

      <Label text={tf('note')} opt={tf('optional')} err={err('description')}><textarea className={`${INPUT} min-h-20`} value={note} maxLength={2000} placeholder={tf('notePh')} onChange={(e) => setNote(e.target.value)} /></Label>
      <Label text={tf('phone')} err={err('contactPhone')}>
        <input className={`${INPUT} font-mono`} value={phone} inputMode="tel" autoComplete="tel" onChange={(e) => setPhone(e.target.value)} />
        <span className="mt-1 block text-xs text-muted">{tf('phoneHint')}</span>
      </Label>

      <p className="flex gap-1.5 text-xs text-muted"><ShieldCheckIcon size={16} className="shrink-0 text-teal" aria-hidden="true" />{tf('privacy')}</p>
      {failed ? <Err>{failed}</Err> : null}
      <button type="submit" disabled={busy} className={BTN}>{busy ? tf('sending') : tf('send')}</button>
    </form>
  );
}

export default function TgRailNew() {
  const tf = useTranslations('tg.rail.form');
  return (
    <main id="main" className="mx-auto max-w-md px-4 pb-8 pt-4">
      <h1 className="mb-3 font-display text-xl font-bold">{tf('title')}</h1>
      {/* ?dir= ni o'qiydi: useSearchParams sahifani statik chizishni buzmasin uchun Suspense ichida */}
      <Suspense fallback={null}><RailForm /></Suspense>
    </main>
  );
}
