import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import WorkScheduleFields from './WorkScheduleFields';
import { scheduleToForm, WEEKEND } from '../payroll/workSchedule';

const render = (value) => renderToString(<WorkScheduleFields value={value} onChange={() => {}} />).replace(/<!-- -->/g, '');

describe('WorkScheduleFields', () => {
  it('bawaan: semua hari Full Time, tanpa galat', () => {
    const html = render(scheduleToForm(null));
    expect(html).toContain('Semua hari Full Time');
    expect(html).not.toContain('jam-kerja-galat');
    expect((html.match(/aria-pressed="true"/g) || []).length).toBe(7);
  });
  it('freelancer: Sab-Min Full Time, Sen-Jum Part Time, 2 hari menyala', () => {
    const html = render({ ft: { start: '09:00', end: '19:00' }, pt: { start: '17:00', end: '21:00' }, ftDays: WEEKEND });
    expect(html).toContain('Full Time: Sab, Min · Part Time: Sen–Jum');
    expect((html.match(/aria-pressed="true"/g) || []).length).toBe(2);
    expect(html).not.toContain('jam-kerja-galat');
  });
  it('hari Part Time tanpa jam Part Time menampilkan galat', () => {
    const html = render({ ...scheduleToForm(null), ftDays: WEEKEND });
    expect(html).toContain('jam-kerja-galat');
    expect(html).toContain('Isi jam Part Time');
  });
  it('jam selesai lewat 21.00 menampilkan galat', () => {
    const html = render({ ft: { start: '09:00', end: '19:00' }, pt: { start: '17:00', end: '22:00' }, ftDays: WEEKEND });
    expect(html).toContain('maksimal 21.00');
  });
});
