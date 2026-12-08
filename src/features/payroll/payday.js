import { rangePeriod, parseIsoDate, formatIsoDate, weekPeriodForPayday } from './payrollEngine';

/**
 * payday — hari gajian per karyawan (permintaan pemilik 7 Des 2026, migrasi 026). FUNGSI MURNI (dites di payday.test.js).
 *
 * `employees.payday` = hari gajian mingguan (0 = Minggu ... 6 = Sabtu), kosong = Jumat (bawaan, sama dengan sebelumnya).
 * Periode gaji karyawan = 7 hari mulai hari gajian itu sampai sehari sebelum hari gajian berikutnya (gajian Rabu = Rabu–Selasa).
 * Layar Penggajian mengelompokkan karyawan per hari gajian; tiap kelompok punya periode, total, dan Tutup Periode sendiri.
 *
 * Ganti hari gajian di tengah jalan: minggu peralihan DIPENDEKKAN otomatis. Karyawan yang sudah masuk periode mingguan yang ditutup
 * hanya dihitung mulai sehari setelah periode terakhir yang ditutup itu (`clipPeriod`), jadi tidak ada hari yang terhitung dua kali
 * dan tidak ada hari yang terlewat (periode mingguan satu hari gajian saling menyambung tanpa celah).
 */
export const DEFAULT_PAYDAY = 5;
export const PAYDAY_ORDER = [1, 2, 3, 4, 5, 6, 0];   // Senin dulu, Minggu terakhir (sama dengan Jam Kerja)
export const DAY_NAME = { 0: 'Minggu', 1: 'Senin', 2: 'Selasa', 3: 'Rabu', 4: 'Kamis', 5: 'Jumat', 6: 'Sabtu' };
export const DAY_SHORT = { 0: 'Min', 1: 'Sen', 2: 'Sel', 3: 'Rab', 4: 'Kam', 5: 'Jum', 6: 'Sab' };

/** Hari gajian yang aman dipakai dari data mentah; kosong/tidak valid = Jumat. */
export function normalizePayday(v) {
  if (v === null || v === undefined || v === '') return DEFAULT_PAYDAY;
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n <= 6 ? n : DEFAULT_PAYDAY;
}
export const paydayOf = (employee) => normalizePayday(employee?.payday);

/** Geser tanggal ISO (YYYY-MM-DD) sejumlah hari (tanpa geseran zona waktu). */
export const shiftIsoDays = (iso, n) => formatIsoDate(new Date(parseIsoDate(iso).getTime() + n * 86400000));

/** Hari dibayar sebuah periode mingguan = sehari setelah tanggal akhirnya. */
export const payDateOf = (period) => shiftIsoDays(period.end, 1);

/**
 * Kelompok gajian untuk satu tanggal acuan: satu periode per hari gajian yang dipakai, urut dari periode yang mulai paling awal.
 * `paydays` = daftar hari gajian (boleh berulang).
 */
export function groupsForAnchor(anchorIso, paydays) {
  const list = [...new Set((paydays && paydays.length ? paydays : [DEFAULT_PAYDAY]).map(normalizePayday))];
  return list
    .map((payday) => ({ payday, period: weekPeriodForPayday(anchorIso, payday) }))
    .sort((a, b) => a.period.start.localeCompare(b.period.start) || PAYDAY_ORDER.indexOf(a.payday) - PAYDAY_ORDER.indexOf(b.payday));
}

/** Periode mingguan sebuah hari gajian, `offset` minggu dari tanggal acuan (0 = minggu yang memuat acuan, negatif = lalu). */
export const periodAtOffset = (todayIso, payday, offset = 0) => weekPeriodForPayday(shiftIsoDays(todayIso, 7 * offset), payday);

/**
 * Tab kelompok gajian (Penggajian mingguan): satu per hari gajian yang dipakai, diurutkan dari yang paling dekat dibayar (minggu ini),
 * seri: urutan hari. Urutan memakai periode minggu ini supaya tab tidak berpindah-pindah waktu panah periode ditekan.
 */
export function paydayTabs(todayIso, paydays) {
  const list = [...new Set((paydays && paydays.length ? paydays : [DEFAULT_PAYDAY]).map(normalizePayday))];
  return list
    .map((payday) => ({ payday, payDate: payDateOf(periodAtOffset(todayIso, payday, 0)) }))
    .sort((a, b) => a.payDate.localeCompare(b.payDate) || PAYDAY_ORDER.indexOf(a.payday) - PAYDAY_ORDER.indexOf(b.payday))
    .map((t) => t.payday);
}

/** Keterangan jarak periode dari minggu ini: "minggu ini", "1 minggu ke depan", "2 minggu lalu". */
export const weekOffsetLabel = (offset) => (offset === 0 ? 'minggu ini' : offset > 0 ? `${offset} minggu ke depan` : `${-offset} minggu lalu`);

/** Hari gajian acuan untuk navigasi/label minggu: yang paling banyak dipakai (seri: Jumat dulu, lalu urutan hari). Kosong = Jumat. */
export function referencePayday(paydays) {
  const count = new Map();
  for (const p of paydays || []) { const k = normalizePayday(p); count.set(k, (count.get(k) || 0) + 1); }
  if (count.size === 0) return DEFAULT_PAYDAY;
  const rank = (d) => (d === DEFAULT_PAYDAY ? -1 : PAYDAY_ORDER.indexOf(d));
  return [...count.entries()].sort((a, b) => b[1] - a[1] || rank(a[0]) - rank(b[0]))[0][0];
}

/**
 * Periode karyawan yang SEBENARNYA dihitung. `closedUntil` = tanggal akhir periode mingguan terakhir yang sudah ditutup dan memuat
 * karyawan itu (yang beririsan dengan periode ini). Tanpa irisan = periode penuh; sebagian = dipotong mulai sehari sesudahnya;
 * seluruhnya sudah tertutup = null (tidak ada yang dihitung).
 */
export function clipPeriod(period, closedUntil) {
  if (!closedUntil || closedUntil < period.start) return period;
  if (closedUntil >= period.end) return null;
  return rangePeriod(shiftIsoDays(closedUntil, 1), period.end);
}

/**
 * Peta { employeeId: tanggal akhir periode mingguan tertutup terbesar } dari penutupan yang beririsan dan barisnya.
 * `closings` = [{ id, period_start, period_end }], `lines` = [{ closing_id, employee_id }].
 */
export function closedUntilByEmployee(closings, lines) {
  const endOf = new Map((closings || []).map((c) => [c.id, String(c.period_end).slice(0, 10)]));
  const out = {};
  for (const l of lines || []) {
    const end = endOf.get(l.closing_id);
    if (!end || !l.employee_id) continue;
    if (!out[l.employee_id] || end > out[l.employee_id]) out[l.employee_id] = end;
  }
  return out;
}

/** Keterangan form: "Periode gaji: Rabu sampai Selasa. Dibayar tiap Rabu." */
export function paydayHelp(payday) {
  const p = normalizePayday(payday);
  return `Periode gaji: ${DAY_NAME[p]} sampai ${DAY_NAME[(p + 6) % 7]}. Dibayar tiap ${DAY_NAME[p]}.`;
}
