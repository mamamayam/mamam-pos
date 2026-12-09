import { describe, it, expect } from 'vitest';
import { weekRange, thisWeekRange, lastWeekRange } from './weeklySlip';

describe('weekRange', () => {
  it('7 hari ke belakang dari tanggal gajian (tanggal gajian sendiri tidak ikut)', () => {
    expect(weekRange('2026-12-09')).toEqual({ start: '2026-12-02', end: '2026-12-08' });
  });
  it('melewati pergantian bulan dan tahun', () => {
    expect(weekRange('2027-01-03')).toEqual({ start: '2026-12-27', end: '2027-01-02' });
  });
});

describe('thisWeekRange / lastWeekRange', () => {
  it('minggu ini = Senin s/d hari ini (Rabu 9 Des 2026)', () => {
    expect(thisWeekRange('2026-12-09')).toEqual({ start: '2026-12-07', end: '2026-12-09' });
  });
  it('hari Senin: minggu ini hanya hari itu; hari Minggu: Senin sampai Minggu itu', () => {
    expect(thisWeekRange('2026-12-07')).toEqual({ start: '2026-12-07', end: '2026-12-07' });
    expect(thisWeekRange('2026-12-13')).toEqual({ start: '2026-12-07', end: '2026-12-13' });
  });
  it('minggu lalu = Senin s/d Minggu sebelum minggu ini', () => {
    expect(lastWeekRange('2026-12-09')).toEqual({ start: '2026-11-30', end: '2026-12-06' });
  });
});
