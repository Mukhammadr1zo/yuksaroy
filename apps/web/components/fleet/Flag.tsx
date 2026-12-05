/**
 * Davlat bayrog'i SVG da, asosiy belgilari bilan (egasi 2026-12-05: "bayroq elementlari birga bir bo'lsin"):
 * O'zbekiston oy va 12 yulduz, Tojikiston toj va 7 yulduz, Qirg'iziston quyosh va tunduk, Qozog'iston quyosh,
 * burgut va naqsh, Turkmaniston gilam yo'li, oy va 5 yulduz, Afg'oniston gerbi. Har biri o'z nisbatida
 * (h balandlik bo'yicha), ro'yxatlarda tekis turishi uchun bir xil enli joyga markazlanadi.
 * Emoji ishlatilmaydi: Windows'da bayroq emojisi ikki harf bo'lib chiqadi.
 */
import type { ReactNode } from 'react';

/** Besh qirrali yulduz uchlari (markaz, tashqi radius). */
function star(cx: number, cy: number, r: number, rot = -90): string {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const a = ((rot + i * 36) * Math.PI) / 180;
    const rr = i % 2 ? r * 0.4 : r;
    pts.push(`${(cx + rr * Math.cos(a)).toFixed(1)},${(cy + rr * Math.sin(a)).toFixed(1)}`);
  }
  return pts.join(' ');
}
/** Quyosh nurlari: n ta uchli yulduzsimon ko'pburchak. */
function rays(cx: number, cy: number, ro: number, ri: number, n: number): string {
  const pts: string[] = [];
  for (let i = 0; i < n * 2; i++) {
    const a = (i * Math.PI) / n;
    const r = i % 2 ? ri : ro;
    pts.push(`${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`);
  }
  return pts.join(' ');
}

const GOLD = '#FFD200';
type Def = { title: string; w: number; h: number; body: ReactNode };

const UZ_STARS: [number, number][] = [
  [150, 22], [175, 22], [200, 22],
  [125, 47], [150, 47], [175, 47], [200, 47],
  [100, 72], [125, 72], [150, 72], [175, 72], [200, 72],
];
const TJ_STARS = Array.from({ length: 7 }, (_, i) => {
  const a = ((-160 + i * (140 / 6)) * Math.PI) / 180;
  return [350 + 78 * Math.cos(a), 190 + 78 * Math.sin(a)] as [number, number];
});

export const FLAG: Record<string, Def> = {
  UZ: {
    title: "O'zbekiston", w: 500, h: 250,
    body: (
      <>
        <rect width="500" height="250" fill="#fff" />
        <rect width="500" height="80" fill="#0099B5" />
        <rect y="170" width="500" height="80" fill="#1EB53A" />
        <rect y="80" width="500" height="6" fill="#CE1126" />
        <rect y="164" width="500" height="6" fill="#CE1126" />
        <circle cx="60" cy="40" r="28" fill="#fff" />
        <circle cx="72" cy="40" r="26" fill="#0099B5" />
        {UZ_STARS.map(([x, y]) => <polygon key={`${x}-${y}`} points={star(x, y, 9)} fill="#fff" />)}
      </>
    ),
  },
  TJ: {
    title: 'Tojikiston', w: 700, h: 350,
    body: (
      <>
        <rect width="700" height="350" fill="#fff" />
        <rect width="700" height="100" fill="#CC0000" />
        <rect y="250" width="700" height="100" fill="#006600" />
        {/* Toj */}
        <path d="M312 222 L312 196 Q322 206 331 196 Q340 184 350 178 Q360 184 369 196 Q378 206 388 196 L388 222 Z" fill="#F8C300" />
        <rect x="306" y="224" width="88" height="10" rx="2" fill="#F8C300" />
        {TJ_STARS.map(([x, y]) => <polygon key={`${x.toFixed(0)}`} points={star(x, y, 11)} fill="#F8C300" />)}
      </>
    ),
  },
  KG: {
    title: "Qirg'iziston", w: 500, h: 300,
    body: (
      <>
        <rect width="500" height="300" fill="#E8112D" />
        <polygon points={rays(250, 150, 92, 58, 40)} fill={GOLD} />
        <circle cx="250" cy="150" r="56" fill={GOLD} />
        {/* Tunduk */}
        <circle cx="250" cy="150" r="42" fill="none" stroke="#E8112D" strokeWidth="9" />
        <path d="M212 132 Q250 160 288 132 M212 168 Q250 140 288 168 M226 115 Q250 150 226 186 M274 115 Q250 150 274 186" fill="none" stroke="#E8112D" strokeWidth="7" />
      </>
    ),
  },
  KZ: {
    title: "Qozog'iston", w: 600, h: 300,
    body: (
      <>
        <rect width="600" height="300" fill="#00AFCA" />
        {/* Naqsh (bayroq dastasi tomonida) */}
        <g fill="#FEC50C">
          {Array.from({ length: 6 }, (_, i) => <path key={i} d={`M30 ${22 + i * 46} l14 14 l-14 14 l-14 -14 Z`} />)}
          <rect x="22" y="0" width="4" height="300" />
          <rect x="34" y="0" width="4" height="300" />
        </g>
        <polygon points={rays(320, 115, 82, 60, 32)} fill="#FEC50C" />
        <circle cx="320" cy="115" r="52" fill="#FEC50C" />
        {/* Burgut */}
        <path d="M200 196 Q260 168 320 196 Q380 168 440 196 Q400 205 362 214 L340 232 L320 222 L300 232 L278 214 Q240 205 200 196 Z" fill="#FEC50C" />
      </>
    ),
  },
  TM: {
    title: 'Turkmaniston', w: 600, h: 400,
    body: (
      <>
        <rect width="600" height="400" fill="#00843D" />
        {/* Gilam yo'li va guller */}
        <rect x="75" width="100" height="400" fill="#D22630" />
        {[40, 115, 190, 265, 340].map((y) => (
          <g key={y}>
            <ellipse cx="125" cy={y + 20} rx="38" ry="28" fill="#F8C300" />
            <ellipse cx="125" cy={y + 20} rx="24" ry="16" fill="#00843D" />
            <ellipse cx="125" cy={y + 20} rx="10" ry="7" fill="#fff" />
          </g>
        ))}
        <circle cx="268" cy="95" r="50" fill="#fff" />
        <circle cx="290" cy="85" r="46" fill="#00843D" />
        {[[320, 50], [355, 62], [312, 92], [350, 102], [322, 132]].map(([x, y]) => <polygon key={`${x}-${y}`} points={star(x, y, 13)} fill="#fff" />)}
      </>
    ),
  },
  AF: {
    title: "Afg'oniston", w: 600, h: 400,
    body: (
      <>
        <rect width="200" height="400" fill="#000" />
        <rect x="200" width="200" height="400" fill="#D32011" />
        <rect x="400" width="200" height="400" fill="#007A36" />
        {/* Gerb: gulchambar va masjid */}
        <circle cx="300" cy="200" r="88" fill="none" stroke="#fff" strokeWidth="12" strokeDasharray="22 8" />
        <path d="M258 236 L258 196 Q300 150 342 196 L342 236 Z" fill="#fff" />
        <rect x="292" y="150" width="16" height="30" fill="#fff" />
      </>
    ),
  },
  RU: {
    title: 'Rossiya', w: 600, h: 400,
    body: (
      <>
        <rect width="600" height="400" fill="#fff" />
        <rect y="133" width="600" height="134" fill="#0039A6" />
        <rect y="267" width="600" height="133" fill="#D52B1E" />
      </>
    ),
  },
};

/** h: balandlik (px); kenglik bayroq nisbatida, joy esa bir xil (2:1) ro'yxatlar tekis turishi uchun. */
export function Flag({ c, h = 12 }: { c: string; h?: number }) {
  const f = FLAG[c];
  const slot = h * 2;
  if (!f) return <span aria-hidden="true" className="inline-block shrink-0" style={{ width: slot, height: h }} />;
  const w = Math.round((h * f.w) / f.h);
  return (
    <span title={f.title} className="inline-flex shrink-0 items-center justify-center" style={{ width: slot, height: h }}>
      <svg role="img" aria-label={f.title} width={w} height={h} viewBox={`0 0 ${f.w} ${f.h}`} className="rounded-[2px] shadow-[0_0_0_1px_rgba(11,35,64,0.15)]">
        {f.body}
      </svg>
    </span>
  );
}
