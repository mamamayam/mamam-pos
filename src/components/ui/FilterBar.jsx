import { useState, useEffect } from 'react';
import { Search, X, Calendar, Filter, ArrowUpDown, Smartphone } from 'lucide-react';
import Card from './Card';
import Modal from './Modal';
import SortModal from './SortModal';
import PeriodCalendar from './PeriodCalendar';
import { periodLabel, monthRange, lastDaysRange, prevMonthRange, pickedPeriod, presetKey } from '../../utils/listFilters';
import { toLocalDateString } from '../../utils/formatters';

/**
 * FilterBar — kartu kontrol layar daftar (Riwayat, Pengeluaran): pencarian + tiga chip
 * (Periode, Tipe/Kategori, Urutkan) dalam DUA baris, tanpa geser samping.
 * Tiap chip membuka bottom sheet; chip menyala warna aksen kalau filternya tidak default.
 *
 * Props:
 *   query, onQueryChange, placeholder            pencarian
 *   period       { mode, start, end }            onPeriodChange(period)
 *   typeValue    'semua' | key                   onTypeChange(key)
 *   typeOptions  [{ key, label, icon? }]         pilihan selain "semua"
 *   typeAllLabel string  label opsi "semua" di sheet     (mis. 'Semua Tipe Order')
 *   typeChipLabel string teks chip saat "semua"           (mis. 'Semua Tipe')
 *   typeTitle    string  judul sheet
 *   sortValue, sortDefault, onSortChange, sortOptions [{ key, label, short? }]
 *   deviceValue, onDeviceChange, deviceOptions  (opsional, khusus owner) tombol bulat Perangkat di samping pencarian;
 *                tidak dirender kalau deviceOptions tidak diberikan. deviceValue 'semua' | key.
 */


const CHIP_BASE = 'h-10 min-w-0 px-2 rounded-full border text-xs font-bold flex items-center justify-center gap-1.5 transition-all duration-300 active:scale-95';
const CHIP_ON = 'border-accent-500 bg-accent-50 dark:bg-accent-500/10 text-accent-600 dark:text-accent-400';
const CHIP_OFF = 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400';

function Chip({ icon: Icon, label, active, onClick, ariaLabel }) {
  return (
    <button type="button" onClick={onClick} aria-label={ariaLabel} title={ariaLabel} className={`${CHIP_BASE} ${active ? CHIP_ON : CHIP_OFF}`}>
      <Icon className="w-4 h-4 shrink-0" />
      <span className="truncate">{label}</span>
    </button>
  );
}

const QUICK = [
  { key: 'hari-ini', label: 'Hari Ini' },
  { key: 'kemarin', label: 'Kemarin' },
  { key: '7-hari', label: '7 Hari' },
  { key: 'bulan-ini', label: 'Bulan Ini' },
  { key: 'bulan-lalu', label: 'Bulan Lalu' },
  { key: 'semua', label: 'Semua' },
];

/**
 * Sheet Periode (permintaan pemilik 10 Des 2026, "opsi A"): SATU ketukan menerapkan dan menutup sheet.
 * Pilihan cepat di atas (Hari Ini, Kemarin, 7 Hari, Bulan Ini, Bulan Lalu, Semua), lalu kalender: mode "1 hari"
 * (ketuk tanggal = langsung jadi) atau "Rentang" (ketuk tanggal mulai lalu akhir = langsung jadi); mengetuk judul
 * bulan = seluruh bulan itu. Tanpa dropdown tanggal, tanpa tombol Terapkan, tanpa catatan yang muncul-hilang
 * (tinggi sheet tetap).
 */
export function PeriodSheet({ isOpen, onClose, period, onChange }) {
  const today = toLocalDateString();
  const [rangeMode, setRangeMode] = useState(false);
  const [pending, setPending] = useState(null);   // mode Rentang: tanggal mulai yang baru diketuk
  const [month, setMonth] = useState(() => today.slice(0, 7));

  useEffect(() => {
    if (!isOpen) return;
    setRangeMode(false);
    setPending(null);
    setMonth((period.mode === 'tanggal-terpilih' && period.start ? period.start : toLocalDateString()).slice(0, 7));
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  const apply = (p) => { onChange(p); onClose(); };
  const quick = (key) => {
    if (key === '7-hari') return apply({ mode: 'tanggal-terpilih', ...lastDaysRange(today, 7) });
    if (key === 'bulan-lalu') return apply({ mode: 'tanggal-terpilih', ...prevMonthRange(today) });
    apply({ mode: key, start: '', end: '' });
  };
  const pickDay = (iso) => {
    if (!rangeMode) return apply(pickedPeriod(iso, iso, today));
    if (!pending) { setPending(iso); return; }
    apply(pickedPeriod(pending, iso, today));
  };
  const pickMonth = () => {
    const [y, m] = month.split('-').map(Number);
    apply({ mode: 'tanggal-terpilih', ...monthRange(y, m - 1) });
  };
  const active = presetKey(period, today);

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Periode" size="md" sheet maxHeight>
      <div className="px-4 pb-4 space-y-3" data-testid="period-sheet">
        <div className="grid grid-cols-3 gap-2">
          {QUICK.map((q) => (
            <button key={q.key} type="button" onClick={() => quick(q.key)} data-testid={`period-${q.key}`}
              className={`h-11 rounded-2xl border text-sm font-bold transition-all duration-300 active:scale-95 ${active === q.key ? CHIP_ON : CHIP_OFF}`}>{q.label}</button>
          ))}
        </div>
        <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400 dark:text-slate-500 pt-1">Atau pilih tanggal</p>
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
          {[[false, '1 hari'], [true, 'Rentang']].map(([r, l]) => (
            <button key={l} type="button" onClick={() => { setRangeMode(r); setPending(null); }} data-testid={`period-mode-${r ? 'rentang' : 'hari'}`}
              className={`py-2 rounded-lg text-sm font-bold ${rangeMode === r ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-500 dark:text-slate-400'}`}>{l}</button>
          ))}
        </div>
        <PeriodCalendar
          month={month} onMonthChange={setMonth} today={today} pending={pending}
          range={period.mode === 'tanggal-terpilih' && period.start ? { start: period.start, end: period.end || period.start } : null}
          onPick={pickDay} onPickMonth={pickMonth}
        />
        <p className="text-xs text-slate-500 dark:text-slate-400">{rangeMode ? 'Ketuk tanggal mulai, lalu tanggal akhir.' : 'Ketuk satu tanggal.'} Langsung diterapkan.</p>
      </div>
    </Modal>
  );
}

export default function FilterBar({
  query, onQueryChange, placeholder = 'Cari...',
  period, onPeriodChange,
  typeValue, onTypeChange, typeOptions = [], typeAllLabel, typeChipLabel, typeTitle,
  sortValue, sortDefault, onSortChange, sortOptions = [],
  deviceValue = 'semua', onDeviceChange, deviceOptions,
}) {
  const [open, setOpen] = useState(null); // 'period' | 'type' | 'sort' | 'device' | null
  const close = () => setOpen(null);

  const typeLabel = typeValue === 'semua' ? typeChipLabel : (typeOptions.find((o) => o.key === typeValue)?.label || typeValue);
  const sortOpt = sortOptions.find((o) => o.key === sortValue);
  const typeSheetOptions = [{ key: 'semua', label: typeAllLabel, icon: <Filter className="w-4 h-4 opacity-50" /> }, ...typeOptions.map((o) => ({
    ...o, icon: o.icon || <Filter className="w-4 h-4 opacity-50" />,
  }))];

  const showDevice = Array.isArray(deviceOptions) && typeof onDeviceChange === 'function';
  const deviceSheetOptions = showDevice
    ? [{ key: 'semua', label: 'Semua Perangkat', icon: <Smartphone className="w-4 h-4 opacity-50" /> }, ...deviceOptions.map((o) => ({ ...o, icon: o.icon || <Smartphone className="w-4 h-4 opacity-50" /> }))]
    : [];

  return (
    <>
      <Card className="space-y-3">
        <div className="flex items-center gap-2">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search" value={query} onChange={(e) => onQueryChange(e.target.value)} placeholder={placeholder}
            className="w-full h-11 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-10 pr-10 text-sm font-medium text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none focus:border-accent-500 focus:ring-2 focus:ring-accent-500/20 transition-all duration-300 [&::-webkit-search-cancel-button]:hidden"
          />
          {query && (
            <button type="button" onClick={() => onQueryChange('')} aria-label="Hapus pencarian" className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 active:scale-90 transition-all">
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
        {showDevice && (
          <button type="button" onClick={() => setOpen('device')} aria-label="Perangkat" title="Perangkat" data-testid="filter-device"
            className={`h-11 w-11 shrink-0 rounded-full border flex items-center justify-center transition-all duration-300 active:scale-95 ${deviceValue !== 'semua' ? CHIP_ON : CHIP_OFF}`}>
            <Smartphone className="w-5 h-5" />
          </button>
        )}
        </div>
        <div className="grid grid-cols-3 gap-2">
          <Chip icon={Calendar} label={periodLabel(period.mode, period)} active={period.mode !== 'hari-ini'} onClick={() => setOpen('period')} ariaLabel="Periode" />
          <Chip icon={Filter} label={typeLabel} active={typeValue !== 'semua'} onClick={() => setOpen('type')} ariaLabel={typeTitle} />
          <Chip icon={ArrowUpDown} label={sortOpt?.short || sortOpt?.label || 'Urutkan'} active={sortValue !== sortDefault} onClick={() => setOpen('sort')} ariaLabel="Urutkan" />
        </div>
      </Card>

      <PeriodSheet isOpen={open === 'period'} onClose={close} period={period} onChange={onPeriodChange} />
      <SortModal isOpen={open === 'type'} onClose={close} title={typeTitle} value={typeValue} onChange={onTypeChange} options={typeSheetOptions} />
      <SortModal isOpen={open === 'sort'} onClose={close} value={sortValue} onChange={onSortChange} options={sortOptions} />
      {showDevice && <SortModal isOpen={open === 'device'} onClose={close} title="Perangkat" value={deviceValue} onChange={onDeviceChange} options={deviceSheetOptions} />}
    </>
  );
}
