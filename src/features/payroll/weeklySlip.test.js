import { describe, it, expect } from 'vitest';
import { buildHistory, displayHistory, planWeeklySlip, snapshotOn, snapshotDiff } from './weeklySlip';

const snap = (over) => ({ id: 's1', employee_id: 'e1', paid_on: '2026-12-02', period_start: '2026-11-25', period_end: '2026-12-01', net_pay: 1000000, created_at: '2026-12-02T10:00:00Z', ...over });

describe('buildHistory', () => {
  it('menggabungkan snapshot dan Tutup Periode mingguan lama per karyawan, terbaru dulu', () => {
    const h = buildHistory(
      [snap(), snap({ id: 's2', paid_on: '2026-12-09', period_start: '2026-12-02', period_end: '2026-12-08', net_pay: 900000 })],
      [{ id: 'c1', period_start: '2026-11-18', period_end: '2026-11-24', closed_at: '2026-11-25T00:00:00Z' }],
      [{ closing_id: 'c1', employee_id: 'e1', net_pay: 800000 }, { closing_id: 'c1', employee_id: null, net_pay: 1 }],
    );
    expect(Object.keys(h)).toEqual(['e1']);
    expect(h.e1.map((e) => [e.kind, e.paidOn, e.net])).toEqual([['snapshot', '2026-12-09', 900000], ['snapshot', '2026-12-02', 1000000], ['closing', '2026-11-25', 800000]]);
  });
});

describe('planWeeklySlip', () => {
  it('tanpa riwayat: 7 hari ke belakang dari tanggal gajian', () => {
    const p = planWeeklySlip({ paidOn: '2026-12-09', history: [] });
    expect([p.start, p.end, p.note, p.empty, p.existing]).toEqual(['2026-12-02', '2026-12-08', null, false, null]);
  });
  it('periode lintas bulan dan tahun', () => {
    const p = planWeeklySlip({ paidOn: '2027-01-03', history: [] });
    expect([p.start, p.end]).toEqual(['2026-12-27', '2027-01-02']);
  });
  it('sudah ada snapshot di tanggal itu: memakai periode snapshot (revisi terbaru)', () => {
    const history = buildHistory([snap(), snap({ id: 's9', period_start: '2026-11-26', created_at: '2026-12-03T00:00:00Z', net_pay: 5 })], [], []).e1;
    const p = planWeeklySlip({ paidOn: '2026-12-02', history });
    expect(p.existing.id).toBe('s9');
    expect([p.start, p.end]).toEqual(['2026-11-26', '2026-12-01']);
  });
  it('rentang tetap 7 hari kalau periode sebelumnya menyambung', () => {
    const history = buildHistory([snap()], [], []).e1;   // dibayar sampai 1 Des
    const p = planWeeklySlip({ paidOn: '2026-12-09', history });
    expect([p.start, p.end, p.note]).toEqual(['2026-12-02', '2026-12-08', null]);
  });
  it('hari bolong tidak ikut otomatis: rentang tetap 7 hari + catatan gap; includeGap menggabungkannya', () => {
    const history = buildHistory([snap()], [], []).e1;   // dibayar sampai 1 Des, tanggal gajian 12 Des -> 5 Des s/d 11 Des
    const p = planWeeklySlip({ paidOn: '2026-12-12', history });
    expect([p.start, p.end]).toEqual(['2026-12-05', '2026-12-11']);
    expect(p.note).toEqual({ type: 'gap', days: 3, start: '2026-12-02', until: '2026-12-04' });
    const inc = planWeeklySlip({ paidOn: '2026-12-12', history, includeGap: true });
    expect([inc.start, inc.end]).toEqual(['2026-12-02', '2026-12-11']);
    expect(inc.note).toEqual({ type: 'catchup', days: 3, start: '2026-12-02' });
  });
  it('bagian yang sudah dibayar dilewati', () => {
    const history = buildHistory([snap({ paid_on: '2026-12-05', period_end: '2026-12-04' })], [], []).e1;
    const p = planWeeklySlip({ paidOn: '2026-12-09', history });
    expect([p.start, p.end]).toEqual(['2026-12-05', '2026-12-08']);
    expect(p.note).toEqual({ type: 'skip', start: '2026-12-05', until: '2026-12-04' });
  });
  it('Tutup Periode lama dihitung sebagai sudah dibayar; yang berakhir tepat sebelum tanggal ini = kosong', () => {
    const history = buildHistory([], [{ id: 'c1', period_start: '2026-12-02', period_end: '2026-12-08' }], [{ closing_id: 'c1', employee_id: 'e1', net_pay: 1 }]).e1;
    expect(planWeeklySlip({ paidOn: '2026-12-09', history }).empty).toBe(true);
    expect(planWeeklySlip({ paidOn: '2026-12-16', history }).start).toBe('2026-12-09');
  });
  it('snapshot di tanggal yang sama tidak menggeser awal (itu revisi, bukan periode sebelumnya)', () => {
    const history = buildHistory([snap({ paid_on: '2026-12-09', period_start: '2026-12-02', period_end: '2026-12-08' })], [], []).e1;
    expect(planWeeklySlip({ paidOn: '2026-12-09', history }).existing).not.toBeNull();
  });
});

describe('snapshotOn / snapshotDiff / displayHistory', () => {
  it('snapshotOn memilih catatan terbaru di tanggal itu', () => {
    const h = buildHistory([snap(), snap({ id: 'new', created_at: '2026-12-03T00:00:00Z' })], [], []).e1;
    expect(snapshotOn(h, '2026-12-02').id).toBe('new');
    expect(snapshotOn(h, '2026-12-03')).toBeNull();
  });
  it('snapshotDiff: positif kalau hitungan sekarang lebih besar', () => {
    expect(snapshotDiff({ net: 1000000 }, 1080000)).toBe(80000);
    expect(snapshotDiff({ net: 1000000 }, 950000)).toBe(-50000);
    expect(snapshotDiff({ net: 1000000 }, 1000000)).toBe(0);
  });
  it('displayHistory: satu baris per tanggal gajian dengan jumlah revisi', () => {
    const h = buildHistory([snap(), snap({ id: 'rev', created_at: '2026-12-03T00:00:00Z', net_pay: 1100000 })], [], []).e1;
    const d = displayHistory(h);
    expect(d).toHaveLength(1);
    expect([d[0].id, d[0].net, d[0].revisions]).toEqual(['rev', 1100000, 2]);
  });
});
