/**
 * Tes patokan (golden) mesin payroll — port dari
 * mamam-kasir/test/hrd_payroll_engine_test.dart. Angka harapan SAMA persis
 * dengan tes B (yang berasal dari mockup aslinya), jadi tes ini membuktikan
 * hasil C == hasil B, bukan sekadar "terlihat masuk akal".
 * Fixture bulanan dihasilkan otomatis dari hrd_seed_data.dart milik B.
 */
import { describe, it, expect } from 'vitest';
import {
  weekPeriodForDate, shiftWeek, monthPeriod, computeDayResult, computePayroll,
  findStuckBolong, roundedWage, computeAttendance, isOnShiftNow, todayStatus, rangePeriod,
} from './payrollEngine.js';
import {
  seedEmployees, seedAttendance, seedAdditions, seedDeductions, seedOpeningBalances, PLACEHOLDER_TODAY,
} from './__fixtures__/hrdSeed.js';

const employeeById = (id) => seedEmployees.find((e) => e.id === id);
const log = (type, time, date = '2026-09-04') => ({ id: 't', employeeId: 'EMP-1001', date, type, time });
const E = employeeById('EMP-1001');          // upah 15000/jam, lembur 5000/30mnt, bonus 25000
const day = (logs, date = '2026-09-04', today = '2026-09-11') => computeDayResult(logs, E, date, today);

describe('weekPeriodForDate (berpatok Jumat)', () => {
  const cases = {
    '2026-09-04': ['2026-09-04', '2026-09-10'],   // Jumat memulai minggunya sendiri
    '2026-09-10': ['2026-09-04', '2026-09-10'],   // Kamis -> minggu yang sama
    '2026-09-11': ['2026-09-11', '2026-09-17'],
    '2026-09-12': ['2026-09-11', '2026-09-17'],
    '2026-09-16': ['2026-09-11', '2026-09-17'],
    '2026-09-17': ['2026-09-11', '2026-09-17'],
    '2026-09-18': ['2026-09-18', '2026-09-24'],
    '2026-08-31': ['2026-08-28', '2026-09-03'],   // melewati batas bulan
  };
  for (const [date, [start, end]] of Object.entries(cases)) {
    it(`${date} -> minggu ${start}..${end}`, () => {
      const w = weekPeriodForDate(date);
      expect(w.start).toBe(start); expect(w.end).toBe(end);
    });
  }
  it('shiftWeek maju/mundur 7 hari', () => {
    const w = weekPeriodForDate('2026-09-11');
    expect(shiftWeek(w, 7)).toMatchObject({ start: '2026-09-18', end: '2026-09-24' });
    expect(shiftWeek(w, -7)).toMatchObject({ start: '2026-09-04', end: '2026-09-10' });
  });
  it('monthPeriod: akhir bulan benar (termasuk Februari kabisat)', () => {
    expect(monthPeriod('2026-09')).toMatchObject({ start: '2026-09-01', end: '2026-09-30', monthKey: '2026-09' });
    expect(monthPeriod('2028-02').end).toBe('2028-02-29');
    expect(monthPeriod('2026-02').end).toBe('2026-02-28');
  });
});

describe('computeDayResult — skenario harian (EMP-1001)', () => {
  it('s01 normal 09:00-19:00', () => {
    const r = day([log('masuk', '09:00'), log('pulang', '19:00')]);
    expect(r).toMatchObject({ status: 'hadir', workedMinutes: 600, overtimeMinutes: 0, bolongMinutes: 0, fullTimeBonus: true, effectiveFromBolong: false });
  });
  it('s02 lembur pagi + sore (08:25-20:15)', () => {
    const r = day([log('masuk', '08:25'), log('pulang', '20:15')]);
    expect(r).toMatchObject({ workedMinutes: 600, overtimeMinutes: 110, fullTimeBonus: true });
  });
  it('s03 telat masuk / pulang awal — tanpa lembur & bonus (09:10-18:30)', () => {
    const r = day([log('masuk', '09:10'), log('pulang', '18:30')]);
    expect(r).toMatchObject({ workedMinutes: 560, overtimeMinutes: 0, fullTimeBonus: false });
  });
  it('s04 pasangan bolong di jam normal mengurangi jam kerja', () => {
    const r = day([log('masuk', '08:55'), log('bolong', '13:00'), log('masuk_lagi', '14:30'), log('pulang', '19:00')]);
    expect(r).toMatchObject({ workedMinutes: 510, bolongMinutes: 90, fullTimeBonus: true });
  });
  it('s05 bolong nyangkut, hari sudah lewat -> dianggap pulang', () => {
    const r = day([log('masuk', '08:55'), log('bolong', '13:00')]);
    expect(r).toMatchObject({ status: 'hadir', workedMinutes: 240, overtimeMinutes: 0, fullTimeBonus: false, effectiveFromBolong: true });
  });
  it('s06 bolong nyangkut di hari yang sama -> perlu klarifikasi, belum dibayar', () => {
    const d = '2026-09-11';
    const r = day([log('masuk', '08:55', d), log('bolong', '13:00', d)], d, d);
    expect(r).toMatchObject({ status: 'perluKlarifikasi', workedMinutes: 0, stuckBolongTime: '13:00' });
  });
  it('s07 bolong nyangkut tapi ada pulang (janggal) -> tetap perlu klarifikasi', () => {
    expect(day([log('masuk', '08:55'), log('bolong', '13:00'), log('pulang', '19:00')]).status).toBe('perluKlarifikasi');
  });
  it('s08 bolong nyangkut, hari lewat, masuk pagi -> lembur pagi tetap, tanpa lembur sore/bonus', () => {
    const r = day([log('masuk', '08:00'), log('bolong', '13:00')]);
    expect(r).toMatchObject({ workedMinutes: 240, overtimeMinutes: 60, fullTimeBonus: false, effectiveFromBolong: true });
  });
  it('s09 libur', () => { expect(day([log('libur', null)]).status).toBe('libur'); });
  it('s10 hanya masuk, belum pulang', () => { expect(day([log('masuk', '09:00')]).status).toBe('belumPulang'); });
  it('s11 lembur besar dua sisi (07:30-21:00)', () => {
    expect(day([log('masuk', '07:30'), log('pulang', '21:00')])).toMatchObject({ workedMinutes: 600, overtimeMinutes: 210, fullTimeBonus: true });
  });
  it('s12 bolong seluruhnya sebelum toko buka -> tidak mengurangi jam kerja', () => {
    const r = day([log('masuk', '08:00'), log('bolong', '08:10'), log('masuk_lagi', '08:20'), log('pulang', '19:00')]);
    expect(r).toMatchObject({ workedMinutes: 600, overtimeMinutes: 60, bolongMinutes: 0 });
  });
  it('s13 bolong melintasi jam buka -> hanya bagian di dalam yang dikurangi', () => {
    const r = day([log('masuk', '08:00'), log('bolong', '08:50'), log('masuk_lagi', '09:20'), log('pulang', '19:00')]);
    expect(r).toMatchObject({ workedMinutes: 580, overtimeMinutes: 60, bolongMinutes: 20 });
  });
  it('s14 ambang pas (masuk 08:30, pulang 19:30) sama-sama dihitung lembur', () => {
    expect(day([log('masuk', '08:30'), log('pulang', '19:30')])).toMatchObject({ workedMinutes: 600, overtimeMinutes: 60, fullTimeBonus: true });
  });
  it('s15 tepat di dalam ambang (08:31 / 19:29) -> tanpa lembur', () => {
    expect(day([log('masuk', '08:31'), log('pulang', '19:29')])).toMatchObject({ workedMinutes: 600, overtimeMinutes: 0, fullTimeBonus: true });
  });
  it('s17 hanya ada bolong tanpa masuk -> belum absen (bukan "nyangkut")', () => {
    expect(day([log('bolong', '13:00')]).status).toBe('belumAbsen');
  });
});

describe('computePayroll — bulanan, 6 karyawan seed (2026-09)', () => {
  const expected = {
    'EMP-1001': { hadir: 9, wage: 1324250, ot: 20000, ft: 175000, net: 1469250 },
    'EMP-1002': { hadir: 8, wage: 1116033, ot: 5000, ft: 120000, net: 1291033 },
    'EMP-1003': { hadir: 6, wage: 1200000, ot: 6000, ft: 180000, net: 1236000 },
    'EMP-1004': { hadir: 2, wage: 208000, ot: 0, ft: 0, net: 208000 },
    'EMP-1005': { hadir: 0, wage: 0, ot: 0, ft: 0, net: 0 },
    'EMP-1006': { hadir: 0, wage: 0, ot: 0, ft: 0, net: 0 },
  };
  const run = (e) => computePayroll({
    employee: e, logs: seedAttendance, additions: seedAdditions, deductions: seedDeductions,
    openingBalances: seedOpeningBalances, period: monthPeriod('2026-09'), today: PLACEHOLDER_TODAY,
  });

  for (const [id, exp] of Object.entries(expected)) {
    it(id, () => {
      const r = run(employeeById(id));
      expect(r.attendance.hadirDays, 'hadirDays').toBe(exp.hadir);
      expect(r.attendance.wagePay, 'wagePay').toBe(exp.wage);
      expect(r.attendance.overtimePay, 'overtimePay').toBe(exp.ot);
      expect(r.attendance.fullTimeBonusPay, 'fullTimeBonusPay').toBe(exp.ft);
      expect(r.netPay, 'netPay').toBe(exp.net);
    });
  }

  it('EMP-1003: saldo awal mengurangi gaji bersih', () => {
    const r = run(employeeById('EMP-1003'));
    expect(r.openingBalance).toBe(-50000);
    expect(r.totalPenghasilan).toBe(1386000);
    expect(r.netPay).toBe(1236000);
  });

  it('total Owner Overview seluruh karyawan', () => {
    let wage = 0, bonus = 0, overtime = 0, deductions = 0;
    for (const e of seedEmployees) {
      const p = run(e);
      wage += p.attendance.wagePay;
      bonus += p.attendance.fullTimeBonusPay + p.additionsTotal;
      overtime += p.attendance.overtimePay;
      deductions += p.deductionsTotal;
    }
    expect(wage).toBe(3848283);
    expect(bonus).toBe(625000);
    expect(overtime).toBe(31000);
    expect(deductions).toBe(350000);
    expect(wage + bonus + overtime).toBe(4504283);
  });
});

describe('bolong nyangkut — transisi status', () => {
  it('pulang tidak boleh berdampingan dengan bolong yang belum selesai', () => {
    expect(findStuckBolong([log('masuk', '09:00'), log('bolong', '12:00')])).not.toBeNull();
  });
  it('masuk_lagi setelah bolong menyelesaikannya', () => {
    expect(findStuckBolong([log('masuk', '09:00'), log('bolong', '12:00'), log('masuk_lagi', '13:00')])).toBeNull();
  });
  it('bolong kedua setelah masuk_lagi bisa nyangkut sendiri', () => {
    const s = findStuckBolong([log('masuk', '09:00'), log('bolong', '12:00'), log('masuk_lagi', '13:00'), log('bolong', '16:00')]);
    expect(s.time).toBe('16:00');
  });
});

describe('roundedWage & tambahan', () => {
  it('pembulatan setengah naik dengan bilangan bulat', () => {
    expect(roundedWage(90, 15000)).toBe(22500);
    expect(roundedWage(1, 15000)).toBe(250);
    expect(roundedWage(599, 15000)).toBe(149750);
  });
  it('lembur ditutup PER HARI: sisa menit hari itu hangus, tidak dibawa ke hari lain', () => {
    // 3 hari masing-masing pulang 19:50 = 50 menit lembur: per hari 1 blok (sisa 20 menit hangus).
    // Total periode 150 menit TIDAK menjadi 5 blok; hasilnya 3 blok.
    const logs = ['2026-09-01', '2026-09-02', '2026-09-03'].flatMap((d) => [
      { id: d + 'a', employeeId: 'EMP-1001', date: d, type: 'masuk', time: '08:40' },      // masuk 08:40 -> tidak lembur pagi
      { id: d + 'b', employeeId: 'EMP-1001', date: d, type: 'pulang', time: '19:50' },     // pulang 19:50 -> 50 menit lembur
    ]);
    const a = computeAttendance(E, logs, monthPeriod('2026-09'), '2026-09-30');
    expect(a.totalOvertimeMinutes).toBe(150);
    expect(a.overtimeBlocks30Min).toBe(3);
    expect(a.dayRows.map((r) => r.overtimeBlocks)).toEqual([1, 1, 1]);
    expect(a.overtimePay).toBe(3 * 5000);
  });
  it('lembur 55 menit = 1 blok; hari lain yang belum genap 30 menit tidak digabung', () => {
    const logs = [
      { id: '1a', employeeId: 'EMP-1001', date: '2026-09-01', type: 'masuk', time: '08:05' },    // pagi 55 menit
      { id: '1b', employeeId: 'EMP-1001', date: '2026-09-01', type: 'pulang', time: '18:00' },
      { id: '2a', employeeId: 'EMP-1001', date: '2026-09-02', type: 'masuk', time: '09:00' },
      { id: '2b', employeeId: 'EMP-1001', date: '2026-09-02', type: 'pulang', time: '19:25' },   // 19:25 -> tidak lembur
    ];
    const a = computeAttendance(E, logs, monthPeriod('2026-09'), '2026-09-30');
    expect(a.dayRows.map((r) => [r.overtimeMinutes, r.overtimeBlocks])).toEqual([[55, 1], [0, 0]]);
    expect(a.overtimeBlocks30Min).toBe(1);
  });
  it('tarif lembur 0/kosong memakai bawaan 5.000', () => {
    const a = computeAttendance({ ...E, overtimeRatePer30Min: 0 }, [
      { id: 'x', employeeId: 'EMP-1001', date: '2026-09-01', type: 'masuk', time: '09:00' },
      { id: 'y', employeeId: 'EMP-1001', date: '2026-09-01', type: 'pulang', time: '20:00' },
    ], monthPeriod('2026-09'), '2026-09-30');
    expect(a.overtimeRate).toBe(5000);
    expect(a.overtimePay).toBe(2 * 5000);
  });
  it('saldo awal HANYA berlaku untuk periode bulanan, bukan mingguan', () => {
    const args = { employee: employeeById('EMP-1003'), logs: seedAttendance, additions: [], deductions: [], openingBalances: seedOpeningBalances, today: PLACEHOLDER_TODAY };
    expect(computePayroll({ ...args, period: monthPeriod('2026-09') }).openingBalance).toBe(-50000);
    expect(computePayroll({ ...args, period: weekPeriodForDate('2026-09-04') }).openingBalance).toBe(0);
  });
  it('log karyawan lain / di luar periode tidak ikut terhitung', () => {
    const a = computeAttendance(E, seedAttendance, weekPeriodForDate('2026-09-04'), PLACEHOLDER_TODAY);
    expect(a.dayRows.every((r) => r.date >= '2026-09-04' && r.date <= '2026-09-10')).toBe(true);
  });
  it('status hari ini & sedang jaga', () => {
    expect(isOnShiftNow([log('masuk', '09:00')])).toBe(true);
    expect(isOnShiftNow([log('masuk', '09:00'), log('bolong', '12:00')])).toBe(false);
    expect(isOnShiftNow([log('masuk', '09:00'), log('pulang', '19:00')])).toBe(false);
    expect(todayStatus([], E, '2026-09-11')).toBe('belumAbsen');
  });
});

// ── Jadwal kerja per karyawan (permintaan pemilik 27 Nov 2026; workSchedule.js) ──────────────
describe('jadwal kerja per karyawan', () => {
  // Freelancer: Full Time Sab-Min 09:00-19:00, Part Time Sen-Jum 17:00-21:00. 2026-11-27 Jumat, 28 Sabtu.
  const emp = { id: 'f1', wagePerHour: 15000, bonusFullTime: 25000, overtimeRatePer30Min: 5000, schedule: { ft: { start: '09:00', end: '19:00' }, pt: { start: '17:00', end: '21:00' }, ftDays: [0, 6] } };
  const L = (type, time, date) => ({ id: `${type}-${date}`, employeeId: 'f1', date, type, time });
  const run = (logs, date) => computeDayResult(logs, emp, date, '2026-12-31');
  const PT = '2026-11-27', FT = '2026-11-28';

  it('hari Part Time: upah hanya di dalam jam Part Time; menuntaskan jam Part Time = dapat bonus Full Time', () => {
    const r = run([L('masuk', '17:00', PT), L('pulang', '21:00', PT)], PT);
    expect(r).toMatchObject({ status: 'hadir', workedMinutes: 240, overtimeMinutes: 0, fullTimeBonus: true });
    expect(r.shift).toMatchObject({ kind: 'pt', start: 1020, end: 1260 });
  });
  it('hari Part Time: jam Full Time 09:00-19:00 TIDAK dipakai (masuk 17:00 bukan telat, pulang 19:00 bukan pulang awal)', () => {
    expect(run([L('masuk', '17:00', PT), L('pulang', '19:00', PT)], PT)).toMatchObject({ workedMinutes: 120, overtimeMinutes: 0 });
  });
  it('hari Part Time 09:00-14:00: tuntas = bonus saja, upah tetap hanya 5 jam', () => {
    const e2 = { ...emp, schedule: { ft: { start: '09:00', end: '19:00' }, pt: { start: '09:00', end: '14:00' }, ftDays: [0, 6] } };
    const r = computeDayResult([L('masuk', '09:00', PT), L('pulang', '14:00', PT)], e2, PT, '2026-12-31');
    expect(r).toMatchObject({ workedMinutes: 300, overtimeMinutes: 0, fullTimeBonus: true });
    expect(r.shift.kind).toBe('pt');
  });
  it('hari Part Time: telat sedikit atau pulang awal = tanpa bonus', () => {
    expect(run([L('masuk', '17:05', PT), L('pulang', '21:00', PT)], PT).fullTimeBonus).toBe(false);
    expect(run([L('masuk', '17:00', PT), L('pulang', '20:55', PT)], PT).fullTimeBonus).toBe(false);
  });
  it('hari Part Time: lembur pagi kalau masuk 30 menit sebelum mulai, lembur sore kalau pulang 30 menit sesudah selesai', () => {
    expect(run([L('masuk', '16:30', PT), L('pulang', '21:00', PT)], PT)).toMatchObject({ workedMinutes: 240, overtimeMinutes: 30 });
    expect(run([L('masuk', '17:00', PT), L('pulang', '21:30', PT)], PT)).toMatchObject({ workedMinutes: 240, overtimeMinutes: 30 });
    expect(run([L('masuk', '16:31', PT), L('pulang', '21:29', PT)], PT)).toMatchObject({ overtimeMinutes: 0 });
  });
  it('hari Full Time (weekend): aturan lama 09:00-19:00 dan bonus Full Time', () => {
    const r = run([L('masuk', '09:00', FT), L('pulang', '19:00', FT)], FT);
    expect(r).toMatchObject({ workedMinutes: 600, overtimeMinutes: 0, fullTimeBonus: true });
    expect(r.shift.kind).toBe('ft');
  });
  it('hari Full Time: masuk 17:00 (jam Part Time) di hari weekend = telat, tanpa bonus', () => {
    expect(run([L('masuk', '17:00', FT), L('pulang', '21:00', FT)], FT)).toMatchObject({ workedMinutes: 120, overtimeMinutes: 120, fullTimeBonus: false });
  });
  it('periode campuran: weekend full time + weekdays part time dijumlah dengan benar', () => {
    const logs = [L('masuk', '17:00', PT), L('pulang', '21:00', PT), L('masuk', '09:00', FT), L('pulang', '19:00', FT)];
    const a = computeAttendance(emp, logs, rangePeriod('2026-11-27', '2026-11-29'), '2026-12-31');
    expect(a).toMatchObject({ hadirDays: 2, fullTimeDays: 2, totalWorkedMinutes: 840, wagePay: 210000, fullTimeBonusPay: 50000 });
    expect(a.dayRows.map((d) => d.shift.kind)).toEqual(['pt', 'ft']);
  });
  it('hari Part Time tapi dikerjakan Full Time penuh (09:00-19:00): jadi hari Full Time, dapat bonus', () => {
    const r = run([L('masuk', '09:00', PT), L('pulang', '19:00', PT)], PT);
    expect(r).toMatchObject({ workedMinutes: 600, overtimeMinutes: 0, fullTimeBonus: true });
    expect(r.shift.kind).toBe('ft');
  });
  it('hari Part Time dikerjakan 09:00-21:00: jam Full Time + lembur sore 2 jam, tetap dapat bonus', () => {
    expect(run([L('masuk', '09:00', PT), L('pulang', '21:00', PT)], PT)).toMatchObject({ workedMinutes: 600, overtimeMinutes: 120, fullTimeBonus: true });
  });
  it('hari Part Time: belum menutup jam Full Time (09:10-19:00 atau 09:00-18:50) tetap Part Time, tanpa bonus', () => {
    expect(run([L('masuk', '09:10', PT), L('pulang', '19:00', PT)], PT)).toMatchObject({ fullTimeBonus: false });
    expect(run([L('masuk', '09:00', PT), L('pulang', '18:50', PT)], PT).shift.kind).toBe('pt');
  });
  it('hari Part Time: bolong nyangkut dipakai sebagai jam pulang tidak menaikkan jadi Full Time', () => {
    const r = run([L('masuk', '09:00', PT), L('bolong', '19:30', PT)], PT);
    expect(r).toMatchObject({ effectiveFromBolong: true, fullTimeBonus: false });
    expect(r.shift.kind).toBe('pt');
  });
  it('karyawan tanpa jadwal = aturan lama di semua hari', () => {
    const plain = { id: 'f1', wagePerHour: 15000, bonusFullTime: 25000, overtimeRatePer30Min: 5000 };
    expect(computeDayResult([L('masuk', '09:00', PT), L('pulang', '19:00', PT)], plain, PT, '2026-12-31')).toMatchObject({ workedMinutes: 600, fullTimeBonus: true });
  });
});
