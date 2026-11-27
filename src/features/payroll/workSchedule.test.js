import { describe, it, expect } from 'vitest';
import {
  defaultSchedule, scheduleToForm, scheduleFromForm, normalizeSchedule, isDefaultSchedule, scheduleToDb, shiftFor, effectiveShift, autoPulangText, validateSchedule, daysLabel, summarizeSchedule, shiftNote, WEEKEND, ALL_DAYS,
} from './workSchedule';

// Freelancer: Full Time Sabtu-Minggu 09.00-19.00, Part Time Senin-Jumat 17.00-21.00.
const FREELANCER = { ft: { start: '09:00', end: '19:00' }, pt: { start: '17:00', end: '21:00' }, ftDays: WEEKEND };
// 2026-11-27 = Jumat, 28 = Sabtu, 29 = Minggu, 30 = Senin.

describe('jadwal bawaan', () => {
  it('kosong / tidak valid = semua hari Full Time 09:00-19:00', () => {
    for (const raw of [null, undefined, {}, 'x', { ft: { start: '25:00', end: '19:00' } }, { ft: { start: '10:00', end: '09:00' } }]) {
      expect(isDefaultSchedule(raw)).toBe(true);
      expect(normalizeSchedule(raw)).toEqual(defaultSchedule());
    }
    expect(scheduleToDb(defaultSchedule())).toBeNull();
    expect(shiftFor(null, '2026-11-27')).toMatchObject({ kind: 'ft', start: 540, end: 1140 });
  });
  it('jadwal custom tidak dianggap bawaan dan disimpan apa adanya', () => {
    expect(isDefaultSchedule(FREELANCER)).toBe(false);
    expect(scheduleToDb(FREELANCER)).toEqual({ ft: { start: '09:00', end: '19:00' }, pt: { start: '17:00', end: '21:00' }, ftDays: [0, 6] });
    expect(isDefaultSchedule({ ft: { start: '10:00', end: '20:00' } })).toBe(false);
  });
  it('hari tidak valid dibuang dan diurutkan', () => {
    expect(normalizeSchedule({ ft: { start: '09:00', end: '19:00' }, ftDays: [6, 6, 9, -1, 'x', 0] }).ftDays).toEqual([0, 6]);
  });
});

describe('shiftFor', () => {
  it('weekend = Full Time, hari kerja = Part Time', () => {
    expect(shiftFor(FREELANCER, '2026-11-28')).toMatchObject({ kind: 'ft', startText: '09:00', endText: '19:00' });
    expect(shiftFor(FREELANCER, '2026-11-29')).toMatchObject({ kind: 'ft' });
    expect(shiftFor(FREELANCER, '2026-11-27')).toMatchObject({ kind: 'pt', start: 1020, end: 1260, startText: '17:00', endText: '21:00' });
    expect(shiftFor(FREELANCER, '2026-11-30')).toMatchObject({ kind: 'pt' });
  });
  it('hari Part Time tanpa jam Part Time (data janggal) memakai jam Full Time', () => {
    expect(shiftFor({ ft: { start: '09:00', end: '19:00' }, pt: null, ftDays: [0, 6] }, '2026-11-27')).toMatchObject({ kind: 'ft', startText: '09:00' });
  });
});

describe('effectiveShift dan autoPulangText', () => {
  it('hari Part Time yang menutup jam Full Time dihitung Full Time', () => {
    expect(effectiveShift(FREELANCER, '2026-11-27', 9 * 60, 19 * 60).kind).toBe('ft');
    expect(effectiveShift(FREELANCER, '2026-11-27', 8 * 60, 21 * 60).kind).toBe('ft');
    expect(effectiveShift(FREELANCER, '2026-11-27', 9 * 60 + 1, 19 * 60).kind).toBe('pt');
    expect(effectiveShift(FREELANCER, '2026-11-27', 17 * 60, 21 * 60).kind).toBe('pt');
  });
  it('hari Full Time tetap Full Time apa pun jam absennya', () => {
    expect(effectiveShift(FREELANCER, '2026-11-28', 17 * 60, 21 * 60).kind).toBe('ft');
  });
  it('pulang otomatis: Part Time = jam selesai Part Time, kecuali masuknya sudah jam Full Time', () => {
    expect(autoPulangText(FREELANCER, '2026-11-27', '17:00')).toBe('21:00');
    expect(autoPulangText(FREELANCER, '2026-11-27', '09:00')).toBe('19:00');
    expect(autoPulangText(FREELANCER, '2026-11-28', '09:00')).toBe('19:00');
    expect(autoPulangText(null, '2026-11-27', '09:00')).toBe('19:00');
  });
});

describe('validateSchedule', () => {
  it('jadwal benar lolos', () => {
    expect(validateSchedule(FREELANCER)).toBeNull();
    expect(validateSchedule(defaultSchedule())).toBeNull();
  });
  it('jam selesai harus setelah mulai dan maksimal 21.00', () => {
    expect(validateSchedule({ ...FREELANCER, ft: { start: '19:00', end: '09:00' } })).toContain('setelah jam mulai');
    expect(validateSchedule({ ...FREELANCER, pt: { start: '17:00', end: '22:00' } })).toContain('maksimal 21.00');
    expect(validateSchedule({ ...FREELANCER, ft: { start: '', end: '19:00' } })).toContain('Full Time');
  });
  it('ada hari Part Time wajib punya jam Part Time', () => {
    expect(validateSchedule({ ft: { start: '09:00', end: '19:00' }, pt: null, ftDays: WEEKEND })).toContain('Part Time');
    expect(validateSchedule({ ft: { start: '09:00', end: '19:00' }, pt: null, ftDays: ALL_DAYS })).toBeNull();
  });
});

describe('teks ringkasan', () => {
  it('daysLabel meringkas runtutan, Senin dulu dan Minggu terakhir', () => {
    expect(daysLabel(ALL_DAYS)).toBe('Setiap hari');
    expect(daysLabel([6, 0])).toBe('Sab, Min');
    expect(daysLabel([1, 2, 3, 4, 5])).toBe('Sen–Jum');
    expect(daysLabel([5, 6, 0])).toBe('Jum–Min');
    expect(daysLabel([1, 3, 5])).toBe('Sen, Rab, Jum');
  });
  it('summarizeSchedule: kosong untuk bawaan, dua baris untuk freelancer', () => {
    expect(summarizeSchedule(null)).toEqual([]);
    expect(summarizeSchedule(FREELANCER)).toEqual([
      { kind: 'ft', days: 'Sab, Min', hours: '09.00–19.00' },
      { kind: 'pt', days: 'Sen–Jum', hours: '17.00–21.00' },
    ]);
  });
  it('shiftNote hanya muncul kalau beda dari Full Time 09.00-19.00', () => {
    expect(shiftNote(shiftFor(null, '2026-11-27'))).toBeNull();
    expect(shiftNote(shiftFor(FREELANCER, '2026-11-28'))).toBeNull();
    expect(shiftNote(shiftFor(FREELANCER, '2026-11-27'))).toBe('Part Time 17.00–21.00');
  });
});

describe('bentuk form', () => {
  it('jadwal bawaan di form: jam Part Time kosong (bukan tebakan) dan kembali menjadi bawaan', () => {
    const f = scheduleToForm(null);
    expect(f.pt).toEqual({ start: '', end: '' });
    expect(isDefaultSchedule(scheduleFromForm(f))).toBe(true);
    expect(validateSchedule(scheduleFromForm(f))).toBeNull();
  });
  it('freelancer pulang-pergi form -> database', () => {
    const f = scheduleToForm(FREELANCER);
    expect(scheduleToDb(scheduleFromForm(f))).toEqual(scheduleToDb(FREELANCER));
  });
  it('ada hari Part Time tapi jam Part Time masih kosong = galat', () => {
    const f = { ...scheduleToForm(null), ftDays: WEEKEND };
    expect(validateSchedule(scheduleFromForm(f))).toContain('Part Time');
  });
});
