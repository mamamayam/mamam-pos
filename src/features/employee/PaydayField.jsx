import { PAYDAY_ORDER, DAY_SHORT, DAY_NAME, normalizePayday, paydayHelp } from '../payroll/payday';

/**
 * PaydayField — isian "Hari gajian" di form Karyawan (permintaan pemilik 7 Des 2026, migrasi 026; aturan: payroll/payday.js).
 * `value` = angka hari (0 = Minggu ... 6 = Sabtu), `onChange(angka)`. `changed` = true kalau karyawan yang SUDAH ada diganti hari gajiannya:
 * tampil catatan minggu peralihan (dipendekkan otomatis, tidak ada hari ganda atau terlewat).
 */
const chip = 'min-h-9 rounded-full border text-xs font-bold active:scale-95 transition-all';

export default function PaydayField({ value, onChange, changed = false }) {
  const current = normalizePayday(value);
  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-700 p-4 space-y-3" data-testid="hari-gajian">
      <div>
        <p className="text-sm font-bold text-slate-700 dark:text-slate-200">Hari Gajian</p>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Layar Penggajian mengelompokkan karyawan per hari gajian.</p>
      </div>
      <div className="grid grid-cols-7 gap-1.5" role="group" aria-label="Hari gajian">
        {PAYDAY_ORDER.map((d) => (
          <button
            key={d} type="button" onClick={() => onChange(d)} aria-pressed={current === d} aria-label={DAY_NAME[d]} data-testid={`gajian-${d}`}
            className={`${chip} ${current === d ? 'bg-accent-500 border-accent-500 text-white' : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'}`}
          >{DAY_SHORT[d]}</button>
        ))}
      </div>
      <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 rounded-xl px-3 py-2" data-testid="gajian-keterangan">{paydayHelp(current)}</p>
      {changed && (
        <p className="text-xs text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10 rounded-xl px-3 py-2" data-testid="gajian-peralihan">
          Hari gajian diganti: minggu peralihan dihitung otomatis mulai sehari setelah periode terakhir yang sudah ditutup, jadi tidak ada hari yang terhitung dua kali atau terlewat. Tutup dulu periode yang sedang berjalan kalau bisa.
        </p>
      )}
    </div>
  );
}
