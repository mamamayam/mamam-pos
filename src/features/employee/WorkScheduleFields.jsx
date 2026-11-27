import { Input } from '../../components/ui';
import {
  DAY_ORDER, DAY_SHORT, ALL_DAYS, WEEKEND, daysLabel, validateSchedule, scheduleFromForm,
} from '../payroll/workSchedule';

/**
 * WorkScheduleFields — isian "Jam Kerja" di form Karyawan (permintaan pemilik 27 Nov 2026, migrasi 025; aturan: payroll/workSchedule.js).
 * `value` = { ft: {start,end}, pt: {start,end}, ftDays: [0..6] } (jam Part Time boleh teks kosong); `onChange(next)`.
 * Hari Full Time dipilih lewat tombol Sen-Min; hari lain otomatis Part Time. Pesan galat tampil di sini dan juga menahan Simpan (useEmployeeData).
 */
const tag = {
  ft: 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  pt: 'bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-400',
};
const chip = 'min-h-9 px-3 rounded-full border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 active:scale-95 transition-all';

export default function WorkScheduleFields({ value, onChange }) {
  const set = (patch) => onChange({ ...value, ...patch });
  const setRange = (key, patch) => set({ [key]: { ...value[key], ...patch } });
  const days = value.ftDays || ALL_DAYS;
  const ptDays = ALL_DAYS.filter((d) => !days.includes(d));
  const toggle = (d) => set({ ftDays: days.includes(d) ? days.filter((x) => x !== d) : [...days, d].sort((a, b) => a - b) });
  const error = validateSchedule(scheduleFromForm(value));

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-700 p-4 space-y-4" data-testid="jam-kerja">
      <div>
        <p className="text-sm font-bold text-slate-700 dark:text-slate-200">Jam Kerja</p>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Upah, lembur, dan Bonus Full Time dihitung dari jam ini. Bonus didapat kalau seluruh jam kerja hari itu dituntaskan.
        </p>
      </div>

      <div className="space-y-2">
        <span className={`inline-block text-xs font-bold px-2.5 py-1 rounded-full ${tag.ft}`}>Full Time</span>
        <div className="grid grid-cols-2 gap-3">
          <Input type="time" label="Mulai" variant="muted" value={value.ft.start} onChange={(e) => setRange('ft', { start: e.target.value })} data-testid="ft-mulai" />
          <Input type="time" label="Selesai" variant="muted" value={value.ft.end} onChange={(e) => setRange('ft', { end: e.target.value })} data-testid="ft-selesai" />
        </div>
      </div>

      <div className="space-y-2">
        <span className={`inline-block text-xs font-bold px-2.5 py-1 rounded-full ${tag.pt}`}>Part Time</span>
        <div className="grid grid-cols-2 gap-3">
          <Input type="time" label="Mulai" variant="muted" value={value.pt.start} onChange={(e) => setRange('pt', { start: e.target.value })} data-testid="pt-mulai" />
          <Input type="time" label="Selesai" variant="muted" value={value.pt.end} onChange={(e) => setRange('pt', { end: e.target.value })} data-testid="pt-selesai" />
        </div>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-medium text-slate-600 dark:text-slate-300">Hari Full Time <span className="font-normal text-slate-400">(hari lain = Part Time)</span></p>
        <div className="grid grid-cols-7 gap-1.5">
          {DAY_ORDER.map((d) => {
            const on = days.includes(d);
            return (
              <button key={d} type="button" aria-pressed={on} onClick={() => toggle(d)} data-testid={`hari-${d}`}
                className={`min-h-11 rounded-xl text-[13px] font-bold leading-tight active:scale-95 transition-all border ${on ? `${tag.ft} border-emerald-500` : `${tag.pt} border-transparent`}`}>
                {DAY_SHORT[d]}
                <span className="block text-[9px] font-semibold opacity-80">{on ? 'Full' : 'Part'}</span>
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={chip} onClick={() => set({ ftDays: [...WEEKEND].sort((a, b) => a - b) })}>Akhir pekan (Sab–Min)</button>
          <button type="button" className={chip} onClick={() => set({ ftDays: [...ALL_DAYS] })}>Semua hari</button>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {days.length === 7 ? 'Semua hari Full Time, jam Part Time tidak dipakai.'
            : days.length === 0 ? 'Semua hari Part Time.'
              : `Full Time: ${daysLabel(days)} · Part Time: ${daysLabel(ptDays)}`}
        </p>
      </div>

      {error && <p className="text-xs font-semibold text-red-500" data-testid="jam-kerja-galat">{error}</p>}
    </div>
  );
}
