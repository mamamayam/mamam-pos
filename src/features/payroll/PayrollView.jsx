import { useState, useMemo } from 'react';
import { Wallet, RefreshCw, Lock, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { Card, Button, Badge, Modal, EmptyState } from '../../components/ui';
import { useAppContext } from '../../context/AppContext';
import { usePayrollData } from '../../hook/usePayrollData';
import PeriodNav from '../../components/PeriodNav';
import { monthPeriod, formatIsoDate, rangePeriod } from './payrollEngine';
import { DAY_SHORT, shiftIsoDays } from './payday';
import { weekRange, thisWeekRange, lastWeekRange } from './weeklySlip';
import { toLocalDateString } from '../../utils/formatters';
import AttendanceEditSheet from '../attendance/AttendanceEditSheet';
import { summarizeDay } from '../attendance/dayRules';
import { useAuth } from '../../auth/AuthContext';
import MyPayroll from './MyPayroll';
import PayrollReport from './PayrollReport';
import DailyDetailSheet from './DailyDetailSheet';
import PayslipShareSheet from './PayslipShareSheet';
import QuickAdjustmentSheet from '../home/QuickAdjustmentSheet';
import { buildPayrollReport, buildClocks, daysInPeriod, openingToForm, openingFromForm, fmtDay, fmtHM } from './payrollReport';
import { buildPayslipPdf } from './payslipPdf';
import { shareOrDownloadFile } from '../../lib/shareFile';

/**
 * PayrollView — Penggajian. Semua angka dihitung payrollEngine (aturan sama
 * dengan mamam-kasir) dari absensi yang DIBACA dari sistem absensi. Layar ini
 * menampilkan gaji, rincian tambahan/potongan (hapus; Potongan juga bisa DIUBAH), dan mencatat saldo awal.
 * Tambahan & Potongan dicatat HANYA lewat Catat Cepat di Beranda (satu tempat, tanpa formulir ganda);
 * mengubah Potongan membuka form Potongan yang sama itu dalam mode ubah (QuickAdjustmentSheet `editing`).
 * Detail gaji (mingguan DAN bulanan) memakai PayrollReport: bagian yang bisa dibuka + slip PDF.
 * Ringkasan gaya slip PDF + tombol "Rincian Harian" yang membuka DailyDetailSheet (sejajar dengan modal detail).
 *
 * Layar utama = BULANAN saja (permintaan pemilik 9 Des 2026: karyawan punya hari gajian berbeda-beda, gaji mingguan hanya sudut pandang).
 * Ketuk nama karyawan = detail bulanan + "Gajian minggu ini" (7 hari ke belakang dari hari ini) dan "Pilih hari gajian lain…" (kalender: 7 hari
 * ke belakang dari tanggal gajian, atau Custom = rentang bebas, mis. cek gaji di tengah minggu). Slip mingguan/custom hanya TAMPILAN: tanpa
 * Tutup Periode dan tanpa status dibayar/belum (pembayaran dicatat manual di Pengeluaran, permintaan pemilik 10 Des 2026).
 * Tutup Periode tinggal untuk BULANAN.
 */

const MON_FULL = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const fmtDayYear = (iso) => `${fmtDay(iso)} ${iso.slice(0, 4)}`;

const shiftMonth = (key, delta) => {
  const d = new Date(Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1 + delta, 1));
  return formatIsoDate(d).slice(0, 7);
};

const dayLabel = (iso) => `${DAY_SHORT[new Date(`${iso}T00:00:00Z`).getUTCDay()]} ${fmtDay(iso)}`;
const periodText = (start, end) => `${fmtDay(start)} – ${fmtDay(end)}`;
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000) + 1;
const labelOf = (pr) => (pr.monthKey ? `${MON_FULL[Number(pr.monthKey.slice(5, 7)) - 1]} ${pr.monthKey.slice(0, 4)}` : `${fmtDay(pr.start)} – ${fmtDayYear(pr.end)}`);

export default function PayrollView() {
  const { can } = useAuth();
  return can('penggajian.semua') ? <OwnerPayroll /> : <MyPayroll />;
}

/** Penggajian owner: Bulanan saja. Gajian mingguan per karyawan ada di detail karyawan (GajianSection + WeeklySlip). */
function OwnerPayroll() {
  const today = toLocalDateString();
  const [month, setMonth] = useState(today.slice(0, 7));
  const curKey = today.slice(0, 7);
  const periodOptions = Array.from({ length: 26 }, (_, i) => 1 - i).map((n) => {
    const key = shiftMonth(curKey, n);
    return { value: key, label: `${MON_FULL[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`, tag: n === 0 ? 'Bulan ini' : undefined };
  });

  return (
    <div className="p-4 md:p-6 bg-slate-50 dark:bg-slate-950 flex-1 flex flex-col h-full overflow-y-auto animate-in fade-in slide-in-from-bottom-4 duration-300 ease-out">
      <div className="max-w-3xl w-full space-y-4 pb-10">
        <Card className="space-y-3">
          <PeriodNav
            label={`${MON_FULL[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`} labelTestId="period-label"
            onPrev={() => setMonth(shiftMonth(month, -1))} onNext={() => setMonth(shiftMonth(month, 1))} onToday={() => setMonth(curKey)}
            isCurrent={month === curKey} todayLabel="Ke bulan ini"
            picker={{ type: 'list', title: 'Pilih Bulan', value: month, onChange: setMonth, options: periodOptions }}
          />
        </Card>
        <PayrollGroup key={month} period={monthPeriod(month)} />
      </div>
    </div>
  );
}

/**
 * Detail satu karyawan + semua sheet turunannya (Rincian Harian, ubah absen, ubah potongan, bagikan PDF). Dipakai detail BULANAN dan slip gajian
 * MINGGUAN (WeeklySlip): `data` = hasil usePayrollData periode itu. `top`/`bottom` = isi tambahan sebelum/sesudah laporan; `forceOpen` = sheet
 * selalu terbuka (slip mingguan menampilkan `fallback` selagi data belum siap). Sheet turunan dirender SEJAJAR dengan modal, bukan di dalamnya.
 */
function EmployeeSheets({ data, period, employeeId, forceOpen = false, title, fallback = null, onClose, top = null, bottom = null }) {
  const { formatRupiah, triggerAlert, triggerConfirm } = useAppContext();
  const { isLocked, results } = data;
  const [busy, setBusy] = useState(false);
  const [openingDraft, setOpeningDraft] = useState(null);     // saldo awal: null = belum diubah (ikut data), selain itu isian owner
  const [editDate, setEditDate] = useState(null);             // tanggal yang sedang dikoreksi
  const [editDeduction, setEditDeduction] = useState(null);   // potongan yang sedang diubah (form Potongan Catat Cepat, mode ubah)
  const [shareOpen, setShareOpen] = useState(false);          // pilihan bagikan slip gaji PDF
  const [daysOpen, setDaysOpen] = useState(false);            // sheet Rincian Harian

  const selected = results.find((r) => r.employee.id === employeeId) || null;
  const openingForm = openingDraft ?? (selected ? openingToForm(selected.payroll.openingBalance) : { kind: null, amount: '' });
  const selLabel = selected?.period ? labelOf(selected.period) : labelOf(period);   // minggu peralihan / hari tertinggal: periode karyawan yang dipilih

  const run = async (fn) => {
    if (busy) return;
    setBusy(true);
    try { await fn(); } catch (e) { triggerAlert(e.message || 'Terjadi kesalahan.'); }
    finally { setBusy(false); }
  };
  const close = () => { setShareOpen(false); setDaysOpen(false); setEditDeduction(null); setOpeningDraft(null); onClose(); };

  // Penanda per hari: ada log otomatis (pulang/libur) atau hasil koreksi owner.
  const hasPulang = (id, date) => (data.prepared?.logs || []).some((l) => l.employeeId === id && l.date === date && l.type === 'pulang');
  const dayFlags = (id, date) => {
    const ls = (data.prepared?.logs || []).filter((l) => l.employeeId === id && l.date === date);
    return { auto: ls.some((l) => l.auto), edited: ls.some((l) => l.edited) };
  };

  const handleDeleteItem = (kind, item) => {
    triggerConfirm(`Hapus "${item.label}" (${formatRupiah(item.amount)})?`, () =>
      run(() => (kind === 'tambahan' ? data.deleteAddition(item.id) : data.deleteDeduction(item.id))));
  };

  // Susunan laporan satu karyawan; Saldo awal hanya ada di periode bulanan. Jam masuk/pulang dibaca dari log absensi
  // (periode tertutup tidak membaca absensi lagi, jadi jam tidak tampil).
  const reportOf = (r) => buildPayrollReport(r.payroll, {
    formatRupiah, withOpening: !!period.monthKey, periodDays: daysInPeriod(r.period || period),
    clocks: buildClocks(data.prepared?.logs || [], r.employee.id),
  });

  // Ubah potongan: membuka form Potongan yang sama dengan Catat Cepat (Beranda), terisi data potongan.
  const handleEditDeduction = (it) => run(async () => {
    const paymentMethod = await data.getDeductionPayment(it.id);   // null = potongan lama tanpa pengeluaran terhubung
    setEditDeduction({
      item: { id: it.id, employeeId: it.employeeId, employeeName: selected.employee.name, category: it.category, label: it.label, amount: it.amount, date: it.date, paymentMethod },
      onSave: data.updateDeduction,
    });
  });

  // Slip gaji PDF dibuat di perangkat, lalu dibagikan lewat menu share (atau diunduh kalau tidak ada menu share).
  const handleSharePdf = async ({ withDays, withAttachment }) => {
    try {
      const report = reportOf(selected);
      const bytes = buildPayslipPdf({ employeeName: selected.employee.name, role: selected.employee.role, periodLabel: selLabel, rates: selected.rates, report, withDays, withAttachment, formatRupiah });
      const safeName = selected.employee.name.replace(/[^\w]+/g, '-').replace(/^-+|-+$/g, '') || 'karyawan';
      const result = await shareOrDownloadFile(bytes, `Slip-Gaji-${safeName}-${period.monthKey || (selected.period || period).start}.pdf`, { title: `Slip Gaji ${selected.employee.name} ${selLabel}` });
      if (result === 'downloaded') triggerAlert('PDF tersimpan di perangkat ini (menu share tidak tersedia).');
      return result;
    } catch (e) {
      triggerAlert(e.message || 'Gagal membuat PDF.');
      return 'error';
    }
  };

  const handleSaveOpening = () => run(async () => {
    await data.setOpeningBalance(selected.employee.id, openingFromForm(openingForm));   // toko berutang = negatif, karyawan berutang = positif
    setOpeningDraft(null);
    triggerAlert('Saldo awal disimpan.');
  });

  return (
    <>
      <Modal isOpen={forceOpen || !!selected} onClose={close} sheet size="lg" maxHeight title={title ?? selected?.employee.name ?? ''}>
        {selected ? (
          <div className="p-5 text-sm space-y-4">
            {top}
            <PayrollReport
              report={reportOf(selected)}
              isLocked={isLocked} formatRupiah={formatRupiah}
              notice={selected.needsClarification.length > 0 && (
                <div className="rounded-xl bg-red-50 dark:bg-red-500/10 p-3 space-y-2" data-testid="klarifikasi-box">
                  <p className="text-xs font-bold text-red-600 dark:text-red-400">Perlu klarifikasi — hari ini belum dibayar sampai diputuskan:</p>
                  {selected.needsClarification.map((d) => (
                    <div key={d.date} className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-slate-700 dark:text-slate-200 min-w-0"><b>{fmtDay(d.date)}</b> bolong jam {d.stuckBolongTime}, belum ada masuk-lagi{hasPulang(selected.employee.id, d.date) ? ' tapi sudah ada jam pulang' : ''}</span>
                      {!isLocked && <Button size="xs" className="shrink-0" onClick={() => setEditDate(d.date)} data-testid="selesaikan">Selesaikan</Button>}
                    </div>
                  ))}
                  <p className="text-xs text-slate-500 dark:text-slate-400">Bolong tanpa masuk-lagi otomatis jadi jam pulang setelah jam 21:00. Kalau sudah ada jam pulang padahal bolong belum kembali, harus diputuskan lewat Selesaikan.</p>
                </div>
              )}
              dayFlags={(date) => dayFlags(selected.employee.id, date)}
              onEditDay={setEditDate} onEditDeduction={handleEditDeduction} onDeleteItem={handleDeleteItem}
              canEditOpening={!!period.monthKey && !isLocked} openingForm={openingForm} onOpeningChange={setOpeningDraft} onSaveOpening={handleSaveOpening}
              busy={busy} onShare={() => setShareOpen(true)}
              onOpenDays={() => setDaysOpen(true)}
            />
            {bottom}
          </div>
        ) : fallback}
      </Modal>

      {/* Sejajar dengan modal detail dan DITARUH SEBELUM sheet edit di bawah, supaya sheet edit muncul di atasnya. */}
      <DailyDetailSheet
        isOpen={!!selected && daysOpen} onClose={() => setDaysOpen(false)}
        subtitle={selected ? `${selected.employee.name} · ${selLabel}` : ''}
        report={selected ? reportOf(selected) : null} isLocked={isLocked}
        dayFlags={(date) => (selected ? dayFlags(selected.employee.id, date) : {})}
        onEditDay={setEditDate} onEditDeduction={handleEditDeduction} onDeleteItem={handleDeleteItem}
      />

      {selected && editDate && (
        <AttendanceEditSheet
          isOpen onClose={() => setEditDate(null)} employee={selected.employee} date={editDate}
          initial={summarizeDay((data.prepared?.logs || []).filter((l) => l.employeeId === selected.employee.id && l.date === editDate))}
          hasOverride={data.overrideKeys.has(`${selected.employee.id}|${editDate}`)} onSaved={data.reload}
        />
      )}

      {selected && editDeduction && (
        <QuickAdjustmentSheet isOpen kind="potongan" canApprove editing={editDeduction} onClose={() => setEditDeduction(null)} />
      )}

      <PayslipShareSheet isOpen={!!selected && shareOpen} onClose={() => setShareOpen(false)} onShare={handleSharePdf}
        hasAttachment={Boolean(selected && reportOf(selected).attachments)} />
    </>
  );
}

/** Bagian di bawah detail bulanan: gajian per karyawan untuk rentang mingguan/custom. Sheet-nya dibuka induk (PayrollGroup). */
function GajianSection({ today, onSlip, onPick }) {
  return (
    <div className="pt-2 space-y-3 border-t border-slate-100 dark:border-slate-800" data-testid="gajian-section">
      <Button size="full" onClick={() => onSlip({ ...weekRange(today), mode: 'week', paidOn: today })} data-testid="gajian-minggu-ini">Gajian minggu ini</Button>
      <Button size="full" variant="secondary" onClick={onPick} data-testid="gajian-pilih">Pilih hari gajian lain…</Button>
    </div>
  );
}

const WEEK_MON = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

/**
 * Pilih rentang gajian lewat KALENDER (permintaan pemilik 9–10 Des 2026). Dua mode:
 *  - "7 hari ke belakang" (bawaan): ketuk tanggal gajian, 7 hari sebelumnya otomatis ter-blok (`weekRange`);
 *  - "Custom": ketuk tanggal mulai lalu tanggal akhir (maksimal hari ini), mis. karyawan tanya gajinya di tengah minggu.
 * Tidak ada status sudah/belum dibayar: pembayaran dicatat manual di Pengeluaran.
 */
function PickDateSheet({ employee, initial, today, onClose, onGo }) {
  const [mode, setMode] = useState(initial.mode === 'custom' ? 'custom' : 'week');
  const [paidOn, setPaidOn] = useState(initial.paidOn || today);
  const [cs, setCs] = useState(initial.mode === 'custom' ? initial.start : null);   // custom: mulai
  const [ce, setCe] = useState(initial.mode === 'custom' ? initial.end : null);     // custom: akhir (null = belum dipilih)
  const [month, setMonth] = useState((initial.mode === 'custom' ? initial.end : initial.paidOn || today).slice(0, 7));

  const range = mode === 'week' ? weekRange(paidOn) : (cs ? { start: cs, end: ce || cs } : null);
  const pickDay = (iso) => {
    if (mode === 'week') { setPaidOn(iso); return; }
    if (!cs || ce) { setCs(iso); setCe(null); } else if (iso < cs) setCs(iso); else setCe(iso);
  };
  const setCustom = (r) => { setCs(r.start); setCe(r.end); setMonth(r.end.slice(0, 7)); };

  const [y, m] = month.split('-').map(Number);
  const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;   // kalender mulai Senin
  const dim = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells = [...Array(lead).fill(null), ...Array.from({ length: dim }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)];
  const incToday = range && range.end >= today;

  return (
    <Modal isOpen onClose={onClose} sheet size="md" title="Pilih hari gajian">
      <div className="p-5 space-y-4 text-sm" data-testid="pick-sheet">
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
          {[['week', '7 hari ke belakang'], ['custom', 'Custom']].map(([k, l]) => (
            <button key={k} type="button" onClick={() => setMode(k)} data-testid={`pick-mode-${k}`}
              className={`py-2 rounded-lg text-sm font-bold ${mode === k ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-500 dark:text-slate-400'}`}>{l}</button>
          ))}
        </div>
        <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
          {mode === 'week' ? `Gajian ${employee.name} hari apa?` : `Rentang bebas untuk ${employee.name}: ketuk tanggal mulai, lalu tanggal akhir.`}
        </p>
        {mode === 'custom' && (
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setCustom(thisWeekRange(today))} data-testid="pick-minggu-ini" className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 active:scale-[0.98]">Minggu ini (Sen – hari ini)</button>
            <button type="button" onClick={() => setCustom(lastWeekRange(today))} data-testid="pick-minggu-lalu" className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 active:scale-[0.98]">Minggu lalu (Sen – Min)</button>
          </div>
        )}
        <div>
          <div className="flex items-center justify-between pb-2">
            <button type="button" aria-label="Bulan sebelumnya" onClick={() => setMonth(shiftMonth(month, -1))} className="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center active:scale-95" data-testid="pick-prev"><ChevronLeft className="w-4 h-4" /></button>
            <p className="font-heading font-bold text-slate-800 dark:text-slate-100">{MON_FULL[m - 1]} {y}</p>
            <button type="button" aria-label="Bulan berikutnya" disabled={month >= today.slice(0, 7)} onClick={() => setMonth(shiftMonth(month, 1))} className="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center active:scale-95 disabled:opacity-30" data-testid="pick-next"><ChevronRight className="w-4 h-4" /></button>
          </div>
          <div className="grid grid-cols-7 text-center text-[11px] font-bold text-slate-400 pb-1">{WEEK_MON.map((d) => <span key={d}>{d}</span>)}</div>
          <div className="grid grid-cols-7">
            {cells.map((iso, i) => {
              if (!iso) return <span key={`e${i}`} />;
              const future = iso > today;
              const inRange = range && iso >= range.start && iso <= range.end;
              const dow = new Date(`${iso}T00:00:00Z`).getUTCDay();
              const marked = mode === 'week' ? iso === paidOn : range && (iso === range.start || iso === range.end);
              const band = inRange ? `bg-accent-100 dark:bg-accent-500/20 ${iso === range.start || dow === 1 ? 'rounded-l-full' : ''} ${iso === range.end || dow === 0 ? 'rounded-r-full' : ''}` : '';
              return (
                <button key={iso} type="button" disabled={future} onClick={() => pickDay(iso)} data-testid={`pick-day-${iso}`}
                  className={`h-11 flex items-center justify-center ${band} ${future ? 'text-slate-300 dark:text-slate-700' : 'text-slate-800 dark:text-slate-100'}`}>
                  <span className={`w-9 h-9 rounded-full flex items-center justify-center font-semibold ${marked ? 'bg-accent-600 text-white font-bold shadow' : ''} ${iso === today && !marked ? 'ring-1 ring-slate-400' : ''}`}>{Number(iso.slice(8))}</span>
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap gap-x-3 gap-y-1 pt-2 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="flex items-center gap-1"><i className="w-2 h-2 rounded-full bg-accent-600" />{mode === 'week' ? 'Tanggal gajian' : 'Mulai / akhir'}</span>
            <span className="flex items-center gap-1"><i className="w-2 h-2 rounded-full bg-accent-200 border border-accent-300" />Rentang dihitung</span>
          </div>
        </div>
        <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3 space-y-1" data-testid="pick-range">
          {range ? (
            <>
              <p className="text-xs text-slate-500 dark:text-slate-400">{mode === 'week' ? `Dibayar ${dayLabel(paidOn)}` : 'Rentang custom'}</p>
              <p className="font-heading font-bold text-slate-800 dark:text-slate-100">Periode {periodText(range.start, range.end)} · {daysBetween(range.start, range.end)} hari</p>
            </>
          ) : <p className="font-bold text-slate-800 dark:text-slate-100">Ketuk tanggal mulai, lalu tanggal akhir</p>}
        </div>
        {mode === 'custom' && cs && !ce && <p className="rounded-xl p-3 text-xs bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300">Baru tanggal mulai. Ketuk tanggal akhir, atau langsung lihat untuk 1 hari saja.</p>}
        {incToday && <p className="rounded-xl p-3 text-xs bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300" data-testid="pick-note">Rentang sampai hari ini: hari ini belum selesai, jadi angkanya sementara.</p>}
        <Button size="full" disabled={!range} onClick={() => onGo(mode === 'week' ? { ...range, mode: 'week', paidOn } : { ...range, mode: 'custom' })} data-testid="pick-go">Lihat gajian</Button>
      </div>
    </Modal>
  );
}

/**
 * Slip gajian satu karyawan untuk rentang `{ start, end }` (7 hari ke belakang dari tanggal gajian, atau custom). Hanya TAMPILAN: angka dihitung
 * hidup oleh usePayrollData (`exact`: rentang persis seperti dipilih, tanpa penutupan periode). Tidak ada status dibayar: pembayaran dicatat manual
 * di Pengeluaran. Susunan sama dengan detail bulanan (EmployeeSheets), termasuk Rincian Harian dan Bagikan PDF.
 */
function WeeklySlip({ employee, slip, onChangeDate, onClose }) {
  const period = useMemo(() => rangePeriod(slip.start, slip.end), [slip.start, slip.end]);
  const data = usePayrollData({ period, exact: true });
  const sel = data.results.find((r) => r.employee.id === employee.id) || null;
  const ready = data.status === 'ready' || data.status === 'closed';
  const days = daysBetween(slip.start, slip.end);
  const header = (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-700 p-3 space-y-1.5" data-testid="slip-header">
      <button type="button" onClick={onChangeDate} className="w-full flex items-center justify-center gap-1 font-heading font-bold text-slate-800 dark:text-slate-100 active:opacity-70" data-testid="slip-ganti-tanggal">
        {slip.mode === 'week' ? `Dibayar ${dayLabel(slip.paidOn)}` : 'Rentang custom'} <ChevronDown className="w-4 h-4 text-slate-400" />
      </button>
      <p className="text-xs text-center text-slate-500 dark:text-slate-400" data-testid="slip-periode">Periode {periodText(slip.start, slip.end)} · {days} hari</p>
      {slip.end >= toLocalDateString() && <p className="text-xs text-center text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10 rounded-lg px-2 py-1" data-testid="slip-note">Sampai hari ini: hari ini belum selesai, jadi angkanya sementara.</p>}
    </div>
  );
  const fallback = (
    <div className="p-5 text-sm space-y-3">
      {header}
      {data.error && <p className="text-red-500 text-center">{data.error}</p>}
      {data.status === 'error' && <p className="text-red-500 text-center">Absensi gagal dibaca: {data.attendance.error}</p>}
      {!data.error && data.status !== 'error' && !ready && <p className="text-center text-slate-400 py-6">Memuat gaji...</p>}
      {!data.error && ready && !sel && <p className="text-center text-slate-400 py-6" data-testid="slip-tanpa-data">Tidak ada data gaji karyawan ini pada periode ini.</p>}
    </div>
  );
  return <EmployeeSheets data={data} period={period} employeeId={employee.id} forceOpen title={employee.name} fallback={fallback} onClose={onClose} top={header} />;
}

/**
 * Daftar gaji BULANAN (semua karyawan) + Tutup Periode bulanan. Ketuk karyawan = detail + gajian mingguan (GajianSection).
 */
function PayrollGroup({ period }) {
  const { formatRupiah, triggerAlert, triggerConfirm } = useAppContext();
  const today = toLocalDateString();

  const data = usePayrollData({ period });
  const { loading, error, attendance, status, isLocked, closing, closeBlockers, results, totals } = data;

  const [selectedId, setSelectedId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [slip, setSlip] = useState(null);   // { start, end, mode: 'week' | 'custom', paidOn? } — slip gajian mingguan yang terbuka
  const [pick, setPick] = useState(null);   // pilihan awal kalender "Pilih hari gajian lain" ({ mode, paidOn | start, end }; null = tertutup)

  const run = async (fn) => {
    if (busy) return;
    setBusy(true);
    try { await fn(); } catch (e) { triggerAlert(e.message || 'Terjadi kesalahan.'); }
    finally { setBusy(false); }
  };

  const label = labelOf(period);
  const selected = results.find((r) => r.employee.id === selectedId) || null;

  const closeDetail = () => { setSelectedId(null); setSlip(null); setPick(null); };
  const closeSlip = () => { setSlip(null); setPick(null); data.reload(); };   // data bisa diubah dari slip (absen, potongan): muat ulang ringkasan bulanan

  const handleTutup = () => {
    triggerConfirm(`Tutup periode ${label}? Angka gaji ${results.length} karyawan (total ${formatRupiah(totals.net)}) dibekukan: perubahan upah atau absensi setelah ini tidak mengubahnya, dan tambahan/potongan di periode ini jadi terkunci. Bisa dibuka kembali kalau perlu koreksi.`,
      () => run(async () => { await data.closePeriod(); triggerAlert('Periode ditutup. Angka gaji sudah dibekukan.'); }));
  };
  const handleReopen = () => {
    triggerConfirm(`Buka kembali periode ${label}? Angka beku dihapus dan gaji dihitung ulang dari data terbaru (tarif karyawan sekarang). Pakai ini hanya untuk koreksi.`,
      () => run(async () => { closeDetail(); await data.reopenPeriod(); }));
  };

  return (
    <div className="space-y-4">
      <div className="space-y-4">
        {loading && <div className="text-center text-sm text-slate-400 dark:text-slate-500 py-10">Memuat gaji...</div>}
        {error && (
          <Card className="text-center space-y-2">
            <p className="text-sm font-semibold text-red-500">Gagal memuat data</p><p className="text-xs text-slate-400 max-w-xs mx-auto">{error}</p>
            <Button onClick={data.reload} icon={<RefreshCw className="w-4 h-4" />}>Coba Lagi</Button>
          </Card>
        )}
        {status === 'error' && (
          <Card className="text-center space-y-2 border-2 border-red-200 dark:border-red-500/30">
            <p className="text-sm font-semibold text-red-500">Absensi gagal dibaca</p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">{attendance.error}</p>
            <p className="text-xs text-slate-400">Gaji tidak ditampilkan supaya tidak ada angka Rp 0 yang menyesatkan.</p>
            <Button onClick={data.reload} icon={<RefreshCw className="w-4 h-4" />}>Coba Lagi</Button>
          </Card>
        )}
        {status === 'loading' && !loading && <div className="text-center text-sm text-slate-400 dark:text-slate-500 py-6">Membaca absensi...</div>}

        {(status === 'ready' || status === 'closed') && (
          <>
            {isLocked && (
              <Card className="space-y-2 border-2 border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/60 dark:bg-emerald-500/5">
                <p className="text-sm font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5"><Lock className="w-4 h-4" /> Periode ini sudah ditutup</p>
                <p className="text-xs text-emerald-800/80 dark:text-emerald-300/80" data-testid="closed-info">Ditutup {new Date(closing.closed_at).toLocaleString('id-ID')}. Angka di bawah dibekukan: mengubah upah karyawan atau data absensi tidak mengubahnya, dan tambahan/potongan di periode ini terkunci.</p>
                <Button variant="secondary" size="sm" onClick={handleReopen} disabled={busy}>Buka Kembali</Button>
              </Card>
            )}
            {results.length === 0 ? (
              <EmptyState icon={<Wallet className="w-12 h-12" />} title="Belum ada karyawan. Tambah atau impor di menu Karyawan." />
            ) : results.map((r) => {
              const a = r.payroll.attendance;
              return (
                <button key={r.employee.id} onClick={() => setSelectedId(r.employee.id)} data-testid={`emp-${r.employee.name}`}
                  className={`w-full text-left bg-white dark:bg-slate-900 rounded-2xl border p-4 active:scale-[0.99] transition-all ${r.needsClarification.length ? 'border-red-300 dark:border-red-500/40' : 'border-slate-100 dark:border-slate-800'}`}>
                  <div className="flex justify-between items-start gap-3">
                    <div className="min-w-0">
                      <p className="font-heading font-bold text-slate-800 dark:text-slate-100 truncate">{r.employee.name}</p>
                      <div className="flex gap-1.5 mt-1 flex-wrap">
                        <Badge size="sm" variant="neutral">{a.hadirDays} hari hadir</Badge>
                        {a.liburDays > 0 && <Badge size="sm" variant="neutral">{a.liburDays} libur</Badge>}
                        <Badge size="sm" variant="info">{fmtHM(a.totalWorkedMinutes)}</Badge>
                        {a.overtimeBlocks30Min > 0 && <Badge size="sm" variant="warning">lembur {a.overtimeBlocks30Min} blok</Badge>}
                        {r.needsClarification.length > 0 && <Badge size="sm" variant="danger">perlu klarifikasi</Badge>}
                      </div>
                    </div>
                    <p className={`font-heading font-bold text-base shrink-0 ${r.payroll.netPay < 0 ? 'text-red-500' : 'text-accent-600 dark:text-accent-400'}`}>{formatRupiah(r.payroll.netPay)}</p>
                  </div>
                </button>
              );
            })}

            {status === 'ready' && (closeBlockers.length > 0 ? (
              <Card className="space-y-1.5" data-testid="close-blockers">
                <p className="text-xs font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1.5"><Lock className="w-3.5 h-3.5" /> Belum bisa ditutup</p>
                {closeBlockers.map((b, i) => <p key={i} className="text-xs text-slate-500 dark:text-slate-400">• {b}</p>)}
              </Card>
            ) : (
              <Button size="full" icon={<Lock className="w-4 h-4" />} onClick={handleTutup} disabled={busy}>Tutup Periode & Bekukan Angka</Button>
            ))}
          </>
        )}
      </div>

      <EmployeeSheets
        data={data} period={period} employeeId={selectedId} onClose={closeDetail}
        bottom={selected && <GajianSection today={today} onSlip={setSlip} onPick={() => setPick(slip || { mode: 'week', paidOn: today })} />}
      />

      {/* Slip dan pilih tanggal dirender SETELAH detail supaya tampil di atasnya (urutan buka = urutan tumpukan). */}
      {selected && slip && (
        <WeeklySlip key={`${slip.mode}:${slip.start}:${slip.end}`} employee={selected.employee} slip={slip}
          onChangeDate={() => setPick(slip)} onClose={closeSlip} />
      )}
      {selected && pick && (
        <PickDateSheet key={`${pick.mode}:${pick.start}:${pick.end}`} employee={selected.employee} initial={pick} today={today}
          onClose={() => setPick(null)} onGo={(next) => { setSlip(next); setPick(null); }} />
      )}
    </div>
  );
}
