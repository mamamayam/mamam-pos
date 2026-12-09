import { shiftIsoDays } from './payday';

/**
 * weeklySlip — gajian mingguan per karyawan + snapshot (permintaan pemilik 9 Des 2026, migrasi 027). FUNGSI MURNI (dites).
 *
 * Gaji mingguan hanyalah SUDUT PANDANG: layar utama Penggajian = Bulanan. Dari detail karyawan, "Gajian minggu ini" menghitung 7 hari ke
 * belakang dari tanggal gajian (periode = paidOn−7 s/d paidOn−1), dan "Catat dibayar" menyimpan snapshot angka itu (`payroll_snapshots`).
 * Snapshot TIDAK mengunci apa pun; kalau data berubah, hasil hitung hari ini dibandingkan dengan snapshot (`snapshotDiff`).
 *
 * Riwayat satu karyawan = daftar entri `{ kind: 'snapshot' | 'closing', id, paidOn, start, end, net, createdAt }`:
 *  - snapshot = baris `payroll_snapshots`;
 *  - closing  = Tutup Periode mingguan lama (paidOn = sehari setelah tanggal akhir), hanya sebagai penanda "sudah dibayar sampai".
 */

export const WEEK_DAYS = 7;
const d10 = (v) => String(v).slice(0, 10);

/** Riwayat per karyawan { employeeId: [entri] } dari baris snapshot dan penutupan mingguan lama (+ barisnya). Terbaru di atas. */
export function buildHistory(snapshots, closings, closingLines) {
  const out = {};
  const push = (id, e) => { if (id) (out[id] ||= []).push(e); };
  for (const s of snapshots || []) {
    push(s.employee_id, { kind: 'snapshot', id: s.id, paidOn: d10(s.paid_on), start: d10(s.period_start), end: d10(s.period_end), net: Number(s.net_pay), createdAt: s.created_at || '' });
  }
  const byId = new Map((closings || []).map((c) => [c.id, c]));
  for (const l of closingLines || []) {
    const c = byId.get(l.closing_id);
    if (!c) continue;
    const end = d10(c.period_end);
    push(l.employee_id, { kind: 'closing', id: `c-${l.closing_id}`, paidOn: shiftIsoDays(end, 1), start: d10(c.period_start), end, net: Number(l.net_pay), createdAt: c.closed_at || '' });
  }
  for (const k of Object.keys(out)) out[k] = sortHistory(out[k]);
  return out;
}

/** Terbaru dulu: tanggal gajian, lalu waktu dicatat. */
export const sortHistory = (list) => [...list].sort((a, b) => b.paidOn.localeCompare(a.paidOn) || String(b.createdAt).localeCompare(String(a.createdAt)));

/**
 * Daftar yang ditampilkan: satu entri per tanggal gajian (revisi terbaru yang berlaku; `revisions` = jumlah catatan di tanggal itu).
 * Entri Tutup Periode lama tetap tampil apa adanya.
 */
export function displayHistory(list) {
  const seen = new Map();
  const out = [];
  for (const e of sortHistory(list || [])) {
    if (e.kind === 'snapshot') {
      const prev = seen.get(e.paidOn);
      if (prev) { prev.revisions += 1; continue; }
      const row = { ...e, revisions: 1 };
      seen.set(e.paidOn, row);
      out.push(row);
    } else out.push({ ...e, revisions: 1 });
  }
  return out;
}

/** Snapshot yang berlaku (terbaru) untuk tanggal gajian itu, atau null. */
export const snapshotOn = (list, paidOn) => sortHistory((list || []).filter((e) => e.kind === 'snapshot' && e.paidOn === paidOn))[0] || null;

/**
 * Periode gajian untuk `paidOn` (tanggal gajian):
 *  - sudah ada snapshot di tanggal itu -> periode snapshot itu (supaya yang dibandingkan sama), `existing` terisi;
 *  - selain itu: akhir = paidOn−1; awal = sehari setelah periode terakhir yang SUDAH dibayar sebelum tanggal itu (snapshot paidOn lebih awal,
 *    atau Tutup Periode lama yang berakhir sampai paidOn−1), kalau tidak ada = 7 hari ke belakang. Awal lebih dulu dari 7 hari = hari tertinggal
 *    ikut dihitung; awal lebih lambat = bagian yang sudah dibayar dilewati. Keduanya diberi `note` ({ type: 'catchup' | 'skip' | 'covered', ... }).
 * `empty` = tidak ada hari tersisa (semua sudah tercatat dibayar).
 */
export function planWeeklySlip({ paidOn, history }) {
  const existing = snapshotOn(history, paidOn);
  if (existing) return { paidOn, start: existing.start, end: existing.end, existing, note: null, empty: false };
  const end = shiftIsoDays(paidOn, -1);
  const std = shiftIsoDays(paidOn, -WEEK_DAYS);
  const prior = (history || [])
    .filter((e) => (e.kind === 'closing' ? e.paidOn <= paidOn : e.paidOn < paidOn))
    .reduce((m, e) => (!m || e.end > m ? e.end : m), null);
  let start = std;
  let note = null;
  if (prior) {
    start = shiftIsoDays(prior, 1);
    if (start > end) return { paidOn, start: std, end, existing: null, note: { type: 'covered', until: prior }, empty: true };
    const gap = Math.round((Date.parse(std) - Date.parse(start)) / 86400000);
    if (gap > 0) note = { type: 'catchup', days: gap, start };
    else if (start > std) note = { type: 'skip', start, until: prior };
  }
  return { paidOn, start, end, existing: null, note, empty: false };
}

/** Selisih hasil hitung hari ini terhadap snapshot (positif = sekarang lebih besar). 0 = sama. */
export const snapshotDiff = (snapshot, currentNet) => Number(currentNet) - Number(snapshot?.net ?? 0);
