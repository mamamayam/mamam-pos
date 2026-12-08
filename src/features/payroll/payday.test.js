import { describe, it, expect } from 'vitest';
import { weekPeriodForDate, weekPeriodForPayday } from './payrollEngine';
import {
  DEFAULT_PAYDAY, normalizePayday, paydayOf, shiftIsoDays, payDateOf, groupsForAnchor, referencePayday, clipPeriod, closedUntilByEmployee, paydayHelp, periodAtOffset, paydayTabs, weekOffsetLabel,
} from './payday';

// 7 Des 2026 = Senin.
describe('weekPeriodForPayday', () => {
  it('Jumat = sama persis dengan minggu gajian lama (Jumat–Kamis)', () => {
    for (const d of ['2026-12-04', '2026-12-07', '2026-12-10', '2026-12-11', '2026-12-31', '2027-01-01']) {
      expect(weekPeriodForPayday(d, 5)).toEqual(weekPeriodForDate(d));
    }
    expect(weekPeriodForDate('2026-12-07')).toMatchObject({ start: '2026-12-04', end: '2026-12-10' });
  });
  it('gajian Rabu = Rabu–Selasa; Sabtu = Sabtu–Jumat; Senin = Senin–Minggu', () => {
    expect(weekPeriodForPayday('2026-12-07', 3)).toMatchObject({ start: '2026-12-02', end: '2026-12-08' });
    expect(weekPeriodForPayday('2026-12-07', 6)).toMatchObject({ start: '2026-12-05', end: '2026-12-11' });
    expect(weekPeriodForPayday('2026-12-07', 1)).toMatchObject({ start: '2026-12-07', end: '2026-12-13' });
    expect(weekPeriodForPayday('2026-12-13', 1)).toMatchObject({ start: '2026-12-07', end: '2026-12-13' });
  });
  it('tanggal pada hari gajian itu sendiri membuka periode baru; sehari sebelumnya masih periode lama', () => {
    expect(weekPeriodForPayday('2026-12-09', 3).start).toBe('2026-12-09');
    expect(weekPeriodForPayday('2026-12-08', 3).start).toBe('2026-12-02');
  });
  it('melewati batas bulan/tahun', () => {
    expect(weekPeriodForPayday('2026-12-31', 1)).toMatchObject({ start: '2026-12-28', end: '2027-01-03' });
  });
});

describe('normalizePayday / paydayOf', () => {
  it('kosong atau tidak valid = Jumat', () => {
    for (const v of [null, undefined, '', 7, -1, 2.5, 'abc']) expect(normalizePayday(v)).toBe(DEFAULT_PAYDAY);
    expect(paydayOf({})).toBe(5);
    expect(paydayOf(null)).toBe(5);
  });
  it('0 (Minggu) valid dan angka teks diterima', () => {
    expect(normalizePayday(0)).toBe(0);
    expect(normalizePayday('3')).toBe(3);
    expect(paydayOf({ payday: 6 })).toBe(6);
  });
});

describe('shiftIsoDays / payDateOf', () => {
  it('geser hari lintas bulan', () => {
    expect(shiftIsoDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftIsoDays('2026-12-04', -7)).toBe('2026-11-27');
  });
  it('dibayar sehari setelah periode berakhir (gajian Rabu: Rabu depan)', () => {
    expect(payDateOf(weekPeriodForPayday('2026-12-07', 3))).toBe('2026-12-09');
  });
});

describe('groupsForAnchor / referencePayday', () => {
  it('satu kelompok per hari gajian, urut dari periode yang mulai paling awal', () => {
    const g = groupsForAnchor('2026-12-07', [5, 3, 5, 6]);
    expect(g.map(x => [x.payday, x.period.start, x.period.end])).toEqual([
      [3, '2026-12-02', '2026-12-08'], [5, '2026-12-04', '2026-12-10'], [6, '2026-12-05', '2026-12-11'],
    ]);
  });
  it('tanpa karyawan = satu kelompok Jumat', () => {
    expect(groupsForAnchor('2026-12-07', []).map(x => x.payday)).toEqual([5]);
    expect(groupsForAnchor('2026-12-07', undefined).map(x => x.payday)).toEqual([5]);
  });
  it('hari gajian kosong dianggap Jumat (digabung dengan Jumat)', () => {
    expect(groupsForAnchor('2026-12-07', [null, 5, undefined]).map(x => x.payday)).toEqual([5]);
  });
  it('acuan = yang terbanyak; seri memilih Jumat; kosong = Jumat', () => {
    expect(referencePayday([3, 3, 5])).toBe(3);
    expect(referencePayday([3, 5])).toBe(5);
    expect(referencePayday([3, 6])).toBe(3);
    expect(referencePayday([])).toBe(5);
  });
});

describe('clipPeriod (minggu peralihan)', () => {
  const p = weekPeriodForPayday('2026-12-09', 3);   // Rab 9 – Sel 15 Des
  it('tanpa penutupan beririsan = periode penuh', () => {
    expect(clipPeriod(p, undefined)).toBe(p);
    expect(clipPeriod(p, '2026-12-08')).toBe(p);   // tutup berakhir tepat sehari sebelum periode: menyambung, tanpa potongan
  });
  it('sebagian sudah ditutup (Jumat–Kamis berakhir 10 Des): dihitung mulai 11 Des, tanpa hari ganda', () => {
    expect(clipPeriod(p, '2026-12-10')).toMatchObject({ start: '2026-12-11', end: '2026-12-15', isMonth: false });
  });
  it('seluruhnya sudah tertutup = tidak ada yang dihitung', () => {
    expect(clipPeriod(p, '2026-12-15')).toBeNull();
    expect(clipPeriod(p, '2026-12-20')).toBeNull();
  });
  it('peralihan tanpa celah: Jumat–Kamis ditutup sampai 10 Des, lalu gajian Sabtu', () => {
    // periode Sabtu 5–11 Des beririsan dengan tutupan sampai 10 Des -> tinggal 11 Des (satu hari); berikutnya 12–18 Des penuh.
    const sat = weekPeriodForPayday('2026-12-07', 6);
    expect(clipPeriod(sat, '2026-12-10')).toMatchObject({ start: '2026-12-11', end: '2026-12-11' });
    expect(clipPeriod(weekPeriodForPayday('2026-12-14', 6), '2026-12-10')).toMatchObject({ start: '2026-12-12', end: '2026-12-18' });
  });
});

describe('closedUntilByEmployee', () => {
  const closings = [{ id: 'c1', period_start: '2026-11-27', period_end: '2026-12-03' }, { id: 'c2', period_start: '2026-12-04', period_end: '2026-12-10' }];
  const lines = [{ closing_id: 'c1', employee_id: 'a' }, { closing_id: 'c2', employee_id: 'a' }, { closing_id: 'c1', employee_id: 'b' }, { closing_id: 'c2', employee_id: null }, { closing_id: 'x', employee_id: 'z' }];
  it('akhir periode tertutup TERBESAR per karyawan; baris tanpa karyawan/penutupan diabaikan', () => {
    expect(closedUntilByEmployee(closings, lines)).toEqual({ a: '2026-12-10', b: '2026-12-03' });
  });
  it('kosong = kosong', () => {
    expect(closedUntilByEmployee([], [])).toEqual({});
    expect(closedUntilByEmployee(undefined, undefined)).toEqual({});
  });
  it('tanggal bertipe timestamp dipotong ke YYYY-MM-DD', () => {
    expect(closedUntilByEmployee([{ id: 'c', period_start: '2026-12-04', period_end: '2026-12-10T00:00:00+00:00' }], [{ closing_id: 'c', employee_id: 'a' }])).toEqual({ a: '2026-12-10' });
  });
});

describe('paydayHelp', () => {
  it('menyebut periode dan hari bayar', () => {
    expect(paydayHelp(3)).toBe('Periode gaji: Rabu sampai Selasa. Dibayar tiap Rabu.');
    expect(paydayHelp(5)).toBe('Periode gaji: Jumat sampai Kamis. Dibayar tiap Jumat.');
    expect(paydayHelp(0)).toBe('Periode gaji: Minggu sampai Sabtu. Dibayar tiap Minggu.');
    expect(paydayHelp(undefined)).toBe('Periode gaji: Jumat sampai Kamis. Dibayar tiap Jumat.');
  });
});

// Penggajian mingguan per tab (8 Des 2026 = Selasa).
describe('periodAtOffset', () => {
  it('offset 0 = minggu ini, negatif = lalu, positif = depan; hari dibayar = hari gajian', () => {
    expect(periodAtOffset('2026-12-08', 3, 0)).toMatchObject({ start: '2026-12-02', end: '2026-12-08' });
    expect(periodAtOffset('2026-12-08', 3, 1)).toMatchObject({ start: '2026-12-09', end: '2026-12-15' });
    expect(periodAtOffset('2026-12-08', 5, -1)).toMatchObject({ start: '2026-11-27', end: '2026-12-03' });
    expect(payDateOf(periodAtOffset('2026-12-08', 5, 0))).toBe('2026-12-11');
  });
});

describe('paydayTabs', () => {
  it('urut dari yang paling dekat dibayar; hari gajian kembar jadi satu tab', () => {
    expect(paydayTabs('2026-12-08', [5, 5, 3])).toEqual([3, 5]);   // Rabu 9 Des sebelum Jumat 11 Des
    expect(paydayTabs('2026-12-08', [1, 6, 2])).toEqual([6, 1, 2]);   // Sabtu 12 Des, Senin 14 Des, Selasa 15 Des
  });
  it('kosong = Jumat saja', () => {
    expect(paydayTabs('2026-12-08', [])).toEqual([5]);
    expect(paydayTabs('2026-12-08', undefined)).toEqual([5]);
  });
});

describe('weekOffsetLabel', () => {
  it('menyebut jarak dari minggu ini', () => {
    expect(weekOffsetLabel(0)).toBe('minggu ini');
    expect(weekOffsetLabel(2)).toBe('2 minggu ke depan');
    expect(weekOffsetLabel(-1)).toBe('1 minggu lalu');
  });
});
