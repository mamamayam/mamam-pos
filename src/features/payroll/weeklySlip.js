import { shiftIsoDays } from './payday';

/**
 * weeklySlip — rentang gajian mingguan/custom per karyawan. FUNGSI MURNI (dites).
 *
 * Gaji mingguan hanyalah SUDUT PANDANG (permintaan pemilik 9–10 Des 2026): layar utama Penggajian = Bulanan; dari detail karyawan,
 * "Gajian minggu ini" / "Pilih hari gajian lain…" menghitung rentang tanggal hidup dari data. TIDAK ada status dibayar/belum dan tidak ada
 * snapshot: pembayaran dicatat manual di Pengeluaran. Rentang bawaan = 7 hari sebelum tanggal gajian; Custom = rentang bebas.
 */
export const WEEK_DAYS = 7;

/** 7 hari ke belakang dari tanggal gajian: paidOn−7 s/d paidOn−1. */
export const weekRange = (paidOn) => ({ start: shiftIsoDays(paidOn, -WEEK_DAYS), end: shiftIsoDays(paidOn, -1) });

const dow = (iso) => new Date(`${iso}T00:00:00Z`).getUTCDay();

/** Minggu ini: Senin s/d hari ini (hari ini belum selesai, jadi angkanya sementara). */
export const thisWeekRange = (today) => ({ start: shiftIsoDays(today, -((dow(today) + 6) % 7)), end: today });

/** Minggu lalu: Senin s/d Minggu sebelum minggu ini. */
export const lastWeekRange = (today) => {
  const monday = thisWeekRange(today).start;
  return { start: shiftIsoDays(monday, -7), end: shiftIsoDays(monday, -1) };
};
