/** Davlat bayrog'i oddiy chiziqlar bilan: emoji bayroq Windows'da ikki harf bo'lib chiqadi. */
export const FLAG: Record<string, { bg: string; title: string }> = {
  UZ: { bg: 'linear-gradient(#1eb5e6 0 33%,#fff 33% 38%,#c00 38% 40%,#fff 40% 60%,#c00 60% 62%,#fff 62% 67%,#1eb53a 67%)', title: "O'zbekiston" },
  KZ: { bg: '#00afca', title: "Qozog'iston" },
  RU: { bg: 'linear-gradient(#fff 0 33%,#0039a6 33% 66%,#d52b1e 66%)', title: 'Rossiya' },
  TJ: { bg: 'linear-gradient(#cc0000 0 30%,#fff 30% 70%,#006600 70%)', title: 'Tojikiston' },
  KG: { bg: '#e8112d', title: "Qirg'iziston" },
  TM: { bg: '#00843d', title: 'Turkmaniston' },
  AF: { bg: 'linear-gradient(90deg,#000 0 33%,#d32011 33% 66%,#007a36 66%)', title: "Afg'oniston" },
};
export function Flag({ c }: { c: string }) {
  const f = FLAG[c];
  return <span title={f?.title ?? '-'} aria-label={f?.title ?? '-'} className="inline-block h-3 w-[18px] shrink-0 rounded-[2px] border border-line" style={{ background: f?.bg ?? 'var(--color-line, #ddd)' }} />;
}
