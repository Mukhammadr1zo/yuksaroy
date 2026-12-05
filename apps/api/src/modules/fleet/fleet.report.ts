/**
 * Vagon operatori uchun hisobotlar (egasi 2026-12-05): Excel park ro'yxati va kunlik Telegram xabari.
 * Ikkalasi ham bir xil nazorat qoidalaridan (domain fleetIssuesOf), Mini App dagi «Nazorat» bilan bir xil sonlar.
 */
import * as XLSX from 'xlsx';
import { FLEET_ISSUES, fleetIssueCounts, fleetIssuesOf, opDays, opLabelUz, wagonTypeByNo, type FleetIssue, type SearchLang } from '@yuksaroy/domain';
import type { FleetPark } from './fleet.service';

const ISSUE_TEXT: Record<SearchLang, Record<FleetIssue, string>> = {
  uz: { thrown: 'tashlab ketilgan poyezdda', siding: "mijoz yo'lida 2+ sutka", loadedIdle: 'yuklangan, 2+ sutka harakatsiz', emptyIdle: "bo'sh, 3+ sutka turibdi", longTrip: "yo'lda 12+ kun", faulty: 'nosoz yoki ta\'mirda' },
  ru: { thrown: 'в брошенном поезде', siding: 'на пути клиента 2+ сут.', loadedIdle: 'гружёные, без движения 2+ сут.', emptyIdle: 'порожние, стоят 3+ сут.', longTrip: 'в пути 12+ дней', faulty: 'неисправны или в ремонте' },
  en: { thrown: 'in an abandoned train', siding: "on a client's siding 2+ days", loadedIdle: 'loaded, not moving 2+ days', emptyIdle: 'empty, standing 3+ days', longTrip: 'in transit 12+ days', faulty: 'faulty or in repair' },
};
const T = {
  uz: { head: 'Vagon parkingiz', total: 'jami', loaded: 'yuklangan', empty: "bo'sh", attention: 'Diqqat:', ok: "Muammoli vagon yo'q.", matches: "Vagonlaringizga mos ochiq so'rovlar: {n}", btn: 'Mening vagonlarim' },
  ru: { head: 'Ваш вагонный парк', total: 'всего', loaded: 'гружёных', empty: 'порожних', attention: 'Внимание:', ok: 'Проблемных вагонов нет.', matches: 'Открытых заявок под ваши вагоны: {n}', btn: 'Мои вагоны' },
  en: { head: 'Your wagon fleet', total: 'total', loaded: 'loaded', empty: 'empty', attention: 'Attention:', ok: 'No problem wagons.', matches: 'Open requests matching your wagons: {n}', btn: 'My wagons' },
} as const;

/** Kunlik xabar matni (HTML). Sonlar bo'lmagan toifa yozilmaydi. */
export function digestText(org: string, park: FleetPark, matches: number, l: SearchLang): string {
  const t = T[l];
  const ws = park.wagons;
  const loaded = ws.filter((w) => w.loaded).length;
  const c = fleetIssueCounts(ws, park.ref || Date.now());
  const lines = FLEET_ISSUES.filter((k) => c[k] > 0).map((k) => `• ${c[k]} ${ISSUE_TEXT[l][k]}`);
  return [
    `<b>${t.head}: ${esc(org)}</b>`,
    `${ws.length} ${t.total} · ${loaded} ${t.loaded} · ${ws.length - loaded} ${t.empty}`,
    '',
    ...(lines.length ? [t.attention, ...lines] : [t.ok]),
    ...(matches ? ['', t.matches.replace('{n}', String(matches))] : []),
  ].join('\n');
}
export const digestButton = (l: SearchLang) => T[l].btn;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Park Excel'da: har vagon bitta qator, nazorat belgilari bilan. Birinchi varaq hammasi, ikkinchisi faqat muammolilar. */
export function parkXlsx(park: FleetPark): Buffer {
  const ref = park.ref || Date.now();
  const rows = park.wagons.map((w) => {
    const issues = fleetIssuesOf(w, ref);
    const d = opDays(w, ref);
    return {
      'Vagon': w.no,
      'Turi': wagonTypeByNo(w.no) ?? '',
      'Rod': w.rod ?? '',
      'Holati': w.loaded ? 'Yuklangan' : "Bo'sh",
      'Stansiya': w.station,
      'MTU': w.mtu,
      'Operatsiya': opLabelUz(w.op),
      'Operatsiya vaqti': w.opAt ? new Date(w.opAt + 5 * 3_600_000).toISOString().slice(0, 16).replace('T', ' ') : '',
      'Sutka': d == null ? '' : Math.floor(d),
      'Yuk': w.cargo,
      'Qayerdan': w.from,
      'Manzil': w.dest,
      'Yuklangan sana': w.loadDate,
      'Poyezd': w.train,
      'Nazorat': issues.map((k) => ISSUE_TEXT.uz[k]).join('; '),
    };
  });
  const wb = XLSX.utils.book_new();
  const sheet = (data: typeof rows) => {
    const ws = XLSX.utils.json_to_sheet(data);
    ws['!cols'] = [10, 12, 6, 10, 18, 10, 28, 16, 6, 28, 18, 18, 12, 16, 40].map((wch) => ({ wch }));
    ws['!autofilter'] = { ref: ws['!ref'] ?? 'A1' };
    return ws;
  };
  XLSX.utils.book_append_sheet(wb, sheet(rows), 'Park');
  XLSX.utils.book_append_sheet(wb, sheet(rows.filter((r) => r.Nazorat)), 'Nazorat');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}
