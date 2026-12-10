import { ChevronLeft, ChevronRight } from 'lucide-react';
import { monthCells, shiftMonthKey, MONTH_SHORT } from '../../utils/listFilters';

/**
 * PeriodCalendar — kalender pemilih tanggal untuk sheet Periode (FilterBar): navigasi bulan `‹ Des 2026 ›`,
 * minggu mulai Senin, tanggal yang belum tiba tidak bisa dipilih. Mengetuk judul bulan = seluruh bulan itu.
 * Tinggi SELALU enam baris (bulan 4–6 minggu), supaya sheet tidak naik turun saat pindah bulan.
 *
 * Props: month ('YYYY-MM'), onMonthChange(key), today ('YYYY-MM-DD'),
 *        range ({ start, end } | null)  rentang yang sedang berlaku (disorot),
 *        pending ('YYYY-MM-DD' | null)  tanggal mulai yang baru diketuk di mode Rentang,
 *        onPick(iso), onPickMonth().
 */
const NAV = 'w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500 dark:text-slate-400 active:scale-95 transition-all disabled:opacity-30 disabled:active:scale-100';
const DOW = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

export default function PeriodCalendar({ month, onMonthChange, today, range, pending, onPick, onPickMonth }) {
  const [y, m] = month.split('-').map(Number);
  const cells = monthCells(month);
  const lo = pending || range?.start;
  const hi = pending || range?.end || lo;
  return (
    <div data-testid="period-calendar">
      <div className="flex items-center justify-between pb-2">
        <button type="button" aria-label="Bulan sebelumnya" onClick={() => onMonthChange(shiftMonthKey(month, -1))} className={NAV} data-testid="cal-prev"><ChevronLeft className="w-4 h-4" /></button>
        <button type="button" onClick={onPickMonth} data-testid="cal-month" className="px-3 py-1 rounded-xl text-center active:scale-95 transition-all">
          <span className="block font-heading font-bold text-sm text-slate-800 dark:text-slate-100">{MONTH_SHORT[m - 1]} {y}</span>
          <span className="block text-[10px] font-semibold text-accent-600 dark:text-accent-400">ketuk = seluruh bulan</span>
        </button>
        <button type="button" aria-label="Bulan berikutnya" disabled={month >= today.slice(0, 7)} onClick={() => onMonthChange(shiftMonthKey(month, 1))} className={NAV} data-testid="cal-next"><ChevronRight className="w-4 h-4" /></button>
      </div>
      <div className="grid grid-cols-7 text-center text-[11px] font-bold text-slate-400 pb-1">{DOW.map((d) => <span key={d}>{d}</span>)}</div>
      <div className="grid grid-cols-7 content-start min-h-[264px]">
        {cells.map((iso, i) => {
          if (!iso) return <span key={`e${i}`} />;
          const future = iso > today;
          const inRange = lo && iso >= lo && iso <= hi;
          const marked = lo && (iso === lo || iso === hi);
          const dow = new Date(`${iso}T00:00:00Z`).getUTCDay();
          const band = inRange ? `bg-accent-100 dark:bg-accent-500/20 ${iso === lo || dow === 1 ? 'rounded-l-full' : ''} ${iso === hi || dow === 0 ? 'rounded-r-full' : ''}` : '';
          return (
            <button key={iso} type="button" disabled={future} onClick={() => onPick(iso)} data-testid={`cal-day-${iso}`}
              className={`h-11 flex items-center justify-center ${band} ${future ? 'text-slate-300 dark:text-slate-700' : 'text-slate-800 dark:text-slate-100'}`}>
              <span className={`w-9 h-9 rounded-full flex items-center justify-center text-sm font-semibold ${marked ? 'bg-accent-600 text-white font-bold shadow' : ''} ${iso === today && !marked ? 'ring-1 ring-slate-400' : ''}`}>{Number(iso.slice(8))}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
