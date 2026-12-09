import { useState, useMemo } from 'react';
import { Wallet, RefreshCw, Lock, ChevronDown, History } from 'lucide-react';
import { Card, Button, Badge, Modal, EmptyState, Input } from '../../components/ui';
import { useAppContext } from '../../context/AppContext';
import { usePayrollData } from '../../hook/usePayrollData';
import { usePayrollSnapshots } from '../../hook/usePayrollSnapshots';
import PeriodNav from '../../components/PeriodNav';
import { monthPeriod, formatIsoDate, rangePeriod } from './payrollEngine';
import { DAY_SHORT, paydayOf, shiftIsoDays } from './payday';
import { planWeeklySlip, displayHistory, snapshotDiff } from './weeklySlip';
import { toLocalDateString } from '../../utils/formatters';
import { showToast } from '../../lib/toast';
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
 * Ketuk nama karyawan -> detail bulanan + "Gajian minggu ini" (7 hari ke belakang dari hari ini), "Pilih hari gajian lain…", dan Riwayat gajian.
 * "Catat dibayar" menyimpan SNAPSHOT (`payroll_snapshots`, migrasi 027), tanpa Tutup Periode dan tanpa mengunci data: kalau data berubah
 * setelahnya, slip menampilkan "Berubah sejak dibayar" + "Catat ulang sebagai revisi". Aturan periode: weeklySlip.js (dites).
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
const labelOf = (pr) => (pr.monthKey ? `${MON_FULL[Number(pr.monthKey.slice(5, 7)) - 1]} ${pr.monthKey.slice(0, 4)}` : `${fmtDay(pr.start)} – ${fmtDayYear(pr.end)}`);

/** Keterangan penyesuaian periode gajian (hari tertinggal ikut dihitung / bagian yang sudah dibayar dilewati). */
function noteText(note) {
  if (!note) return null;
  if (note.type === 'catchup') return `${note.days} hari tertinggal ikut dihitung (mulai ${fmtDay(note.start)}).`;
  if (note.type === 'skip') return `Mulai ${fmtDay(note.start)}: sampai ${fmtDay(note.until)} sudah dibayar.`;
  return `Semua hari sampai ${fmtDay(note.until)} sudah tercatat dibayar.`;
}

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

/** Bagian di bawah detail bulanan: tombol gajian mingguan + Riwayat gajian. Sheet-nya dibuka induk (PayrollGroup). */
function GajianSection({ today, history, snapshots, onSlip, onPick, formatRupiah }) {
  const rows = displayHistory(history);
  return (
    <div className="pt-2 space-y-3 border-t border-slate-100 dark:border-slate-800" data-testid="gajian-section">
      <Button size="full" onClick={() => onSlip(today)} data-testid="gajian-minggu-ini">Gajian minggu ini</Button>
      <Button size="full" variant="secondary" onClick={onPick} data-testid="gajian-pilih">Pilih hari gajian lain…</Button>
      <div>
        <p className="flex items-center gap-1.5 text-xs font-bold text-slate-500 dark:text-slate-400 pb-1"><History className="w-3.5 h-3.5" /> Riwayat gajian</p>
        {!snapshots.available && <p className="text-xs text-slate-400 py-2">Riwayat butuh migrasi 027 (supabase/migrations/027_gajian_snapshot.sql).</p>}
        {snapshots.available && rows.length === 0 && <p className="text-xs text-slate-400 py-2" data-testid="riwayat-kosong">Belum ada gajian yang dicatat.</p>}
        {rows.map((e) => {
          const inner = (
            <>
              <div className="min-w-0 text-left">
                <p className="font-bold text-slate-800 dark:text-slate-100 text-sm">Dibayar {dayLabel(e.paidOn)}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">Periode {periodText(e.start, e.end)}{e.kind === 'closing' ? ' · Tutup Periode lama' : ''}{e.revisions > 1 ? ` · revisi ×${e.revisions - 1}` : ''}</p>
              </div>
              <p className="font-heading font-bold text-sm shrink-0 text-slate-800 dark:text-slate-100">{formatRupiah(e.net)}</p>
            </>
          );
          const cls = 'w-full flex items-center justify-between gap-3 py-2.5 border-b border-slate-100 dark:border-slate-800 last:border-0';
          return e.kind === 'snapshot'
            ? <button key={e.id} type="button" onClick={() => onSlip(e.paidOn)} className={`${cls} active:opacity-70`} data-testid="riwayat-baris">{inner}</button>
            : <div key={e.id} className={cls} data-testid="riwayat-baris">{inner}</div>;
        })}
      </div>
    </div>
  );
}

/** Pilih tanggal gajian: tombol cepat + kalender; periode = 7 hari sebelum tanggal itu (disesuaikan riwayat, lihat planWeeklySlip). */
function PickDateSheet({ employee, history, value, onChange, today, onClose, onGo }) {
  const quick = [[today, 'Hari ini'], [shiftIsoDays(today, -1), 'Kemarin']];
  // Hari gajian karyawan yang terakhir lewat (kalau beda dari dua pilihan di atas).
  const pd = paydayOf(employee);
  let last = today;
  while (new Date(`${last}T00:00:00Z`).getUTCDay() !== pd) last = shiftIsoDays(last, -1);
  if (!quick.some(([d]) => d === last)) quick.push([last, `Gajian ${dayLabel(last)}`]);
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(value) && value <= today;
  const plan = valid ? planWeeklySlip({ paidOn: value, history }) : null;

  return (
    <Modal isOpen onClose={onClose} sheet size="md" title="Pilih hari gajian">
      <div className="p-5 space-y-4 text-sm" data-testid="pick-sheet">
        <p className="text-xs font-bold text-slate-500 dark:text-slate-400">Gajian {employee.name} hari apa?</p>
        <div className="flex flex-wrap gap-2">
          {quick.map(([d, label]) => (
            <button key={d} type="button" onClick={() => onChange(d)} data-testid={`pick-${d}`}
              className={`px-3 py-2 rounded-xl border text-sm font-semibold active:scale-[0.98] ${value === d ? 'border-accent-500 bg-accent-50 dark:bg-accent-500/10 text-accent-600 dark:text-accent-400' : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'}`}>
              {label}
            </button>
          ))}
        </div>
        <Input type="date" label="Atau pilih tanggal" value={value} max={today} onChange={(e) => onChange(e.target.value)} data-testid="pick-date-input" />
        {plan && (
          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3" data-testid="pick-range">
            <p className="text-xs text-slate-500 dark:text-slate-400">Periode otomatis 7 hari sebelum {dayLabel(value)}</p>
            {plan.empty
              ? <p className="font-bold text-slate-800 dark:text-slate-100 mt-0.5">{noteText(plan.note)}</p>
              : <p className="font-bold text-slate-800 dark:text-slate-100 mt-0.5">{periodText(plan.start, plan.end)}</p>}
            {!plan.empty && noteText(plan.note) && <p className="text-xs text-amber-700 dark:text-amber-400 mt-1">{noteText(plan.note)}</p>}
            {plan.existing && <p className="text-xs text-emerald-700 dark:text-emerald-400 mt-1">Sudah dicatat dibayar di tanggal ini.</p>}
          </div>
        )}
        <Button size="full" disabled={!valid || plan?.empty} onClick={onGo} data-testid="pick-go">Lihat gajian</Button>
      </div>
    </Modal>
  );
}

/**
 * Slip gajian mingguan satu karyawan untuk `paidOn` (periode dari planWeeklySlip). Angka dihitung hidup dari data; "Catat dibayar" menyimpan
 * snapshot, dan kalau hasil hitung kemudian beda dari snapshot tampil "Berubah sejak dibayar" + "Catat ulang sebagai revisi".
 */
function WeeklySlip({ employee, paidOn, history, snapshots, onChangeDate, onClose }) {
  const plan = planWeeklySlip({ paidOn, history });
  if (plan.empty) {
    return (
      <Modal isOpen onClose={onClose} sheet size="md" title={employee.name}>
        <div className="p-5 space-y-3 text-sm">
          <HeaderCard paidOn={paidOn} onChangeDate={onChangeDate} />
          <p className="text-slate-600 dark:text-slate-300" data-testid="slip-kosong">{noteText(plan.note)}</p>
        </div>
      </Modal>
    );
  }
  return <WeeklySlipBody employee={employee} plan={plan} snapshots={snapshots} onChangeDate={onChangeDate} onClose={onClose} />;
}

function HeaderCard({ paidOn, plan, onChangeDate }) {
  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-700 p-3 space-y-1.5" data-testid="slip-header">
      <button type="button" onClick={onChangeDate} className="w-full flex items-center justify-center gap-1 font-heading font-bold text-slate-800 dark:text-slate-100 active:opacity-70" data-testid="slip-ganti-tanggal">
        Dibayar {dayLabel(paidOn)} <ChevronDown className="w-4 h-4 text-slate-400" />
      </button>
      {plan && <p className="text-xs text-center text-slate-500 dark:text-slate-400" data-testid="slip-periode">Periode {periodText(plan.start, plan.end)} · {Math.round((Date.parse(plan.end) - Date.parse(plan.start)) / 86400000) + 1} hari</p>}
      {plan && noteText(plan.note) && <p className="text-xs text-center text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10 rounded-lg px-2 py-1" data-testid="slip-note">{noteText(plan.note)}</p>}
    </div>
  );
}

function WeeklySlipBody({ employee, plan, snapshots, onChangeDate, onClose }) {
  const { formatRupiah, triggerAlert } = useAppContext();
  const period = useMemo(() => rangePeriod(plan.start, plan.end), [plan.start, plan.end]);
  const data = usePayrollData({ period });
  const [busy, setBusy] = useState(false);
  const sel = data.results.find((r) => r.employee.id === employee.id) || null;
  const ready = data.status === 'ready' || data.status === 'closed';

  const fallback = (
    <div className="p-5 text-sm space-y-3">
      <HeaderCard paidOn={plan.paidOn} plan={plan} onChangeDate={onChangeDate} />
      {data.error && <p className="text-red-500 text-center">{data.error}</p>}
      {data.status === 'error' && <p className="text-red-500 text-center">Absensi gagal dibaca: {data.attendance.error}</p>}
      {!data.error && data.status !== 'error' && !ready && <p className="text-center text-slate-400 py-6">Memuat gaji...</p>}
      {!data.error && ready && !sel && <p className="text-center text-slate-400 py-6" data-testid="slip-tanpa-data">Tidak ada data gaji karyawan ini pada periode ini.</p>}
    </div>
  );

  let bottom = null;
  if (sel) {
    const net = sel.payroll.netPay;
    const ex = plan.existing;
    const diff = ex ? snapshotDiff(ex, net) : 0;
    const blocked = sel.needsClarification.length > 0;
    const save = async () => {
      if (busy) return;
      setBusy(true);
      try {
        await snapshots.save({ employeeId: employee.id, employeeName: employee.name, paidOn: plan.paidOn, period: sel.period || period, netPay: net, payroll: sel.payroll, rates: sel.rates });
        showToast(ex ? 'Revisi gajian dicatat' : 'Gajian dicatat dibayar');
      } catch (e) { triggerAlert(e.message || 'Gagal mencatat gajian.'); }
      finally { setBusy(false); }
    };
    bottom = (
      <div className="space-y-3" data-testid="slip-footer">
        {ex && (
          <div className="rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 p-3 text-sm text-emerald-800 dark:text-emerald-300" data-testid="slip-dicatat">
            <b>✓ Dicatat dibayar</b> {dayLabel(ex.paidOn)} · {formatRupiah(ex.net)}{diff === 0 ? '. Tidak ada perubahan sejak dibayar.' : ''}
          </div>
        )}
        {ex && diff !== 0 && (
          <div className="rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 p-3 space-y-2" data-testid="slip-berubah">
            <p className="text-sm text-amber-900 dark:text-amber-300"><b>Berubah sejak dibayar:</b> data sekarang menghasilkan {formatRupiah(net)} ({diff > 0 ? '+' : '−'}{formatRupiah(Math.abs(diff))}) dari yang dicatat {formatRupiah(ex.net)}.</p>
            <Button size="full" variant="secondary" disabled={busy || blocked} onClick={save} data-testid="slip-revisi">Catat ulang sebagai revisi</Button>
          </div>
        )}
        {!ex && (
          <>
            <Button size="full" disabled={busy || blocked} onClick={save} data-testid="slip-catat">Catat dibayar · {formatRupiah(net)}</Button>
            <p className="text-xs text-center text-slate-500 dark:text-slate-400">{blocked ? 'Selesaikan hari yang perlu klarifikasi dulu.' : 'Menyimpan snapshot slip ini. Data tetap bisa diubah setelahnya.'}</p>
          </>
        )}
      </div>
    );
  }

  return (
    <EmployeeSheets
      data={data} period={period} employeeId={employee.id} forceOpen title={employee.name} fallback={fallback}
      onClose={onClose} top={<HeaderCard paidOn={plan.paidOn} plan={plan} onChangeDate={onChangeDate} />} bottom={bottom}
    />
  );
}

/**
 * Daftar gaji BULANAN (semua karyawan) + Tutup Periode bulanan. Ketuk karyawan = detail + gajian mingguan (GajianSection).
 */
function PayrollGroup({ period }) {
  const { formatRupiah, triggerAlert, triggerConfirm } = useAppContext();
  const today = toLocalDateString();

  const data = usePayrollData({ period });
  const snapshots = usePayrollSnapshots();
  const { loading, error, attendance, status, isLocked, closing, closeBlockers, results, totals } = data;

  const [selectedId, setSelectedId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [slip, setSlip] = useState(null);   // { paidOn } — slip gajian mingguan yang terbuka
  const [pick, setPick] = useState(null);   // tanggal yang sedang dipilih di sheet "Pilih hari gajian lain" (null = tertutup)

  const run = async (fn) => {
    if (busy) return;
    setBusy(true);
    try { await fn(); } catch (e) { triggerAlert(e.message || 'Terjadi kesalahan.'); }
    finally { setBusy(false); }
  };

  const label = labelOf(period);
  const selected = results.find((r) => r.employee.id === selectedId) || null;
  const history = selected ? snapshots.historyOf(selected.employee.id) : [];
  const lastPaid = (id) => displayHistory(snapshots.historyOf(id))[0] || null;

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
              const lp = lastPaid(r.employee.id);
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
                        {lp && <Badge size="sm" variant="success" data-testid="terakhir-dibayar">Terakhir dibayar {fmtDay(lp.paidOn)}</Badge>}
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
        bottom={selected && (
          <GajianSection today={today} history={history} snapshots={snapshots} formatRupiah={formatRupiah}
            onSlip={(paidOn) => setSlip({ paidOn })} onPick={() => setPick(today)} />
        )}
      />

      {/* Slip dan pilih tanggal dirender SETELAH detail supaya tampil di atasnya (urutan buka = urutan tumpukan). */}
      {selected && slip && (
        <WeeklySlip key={slip.paidOn} employee={selected.employee} paidOn={slip.paidOn} history={history} snapshots={snapshots}
          onChangeDate={() => setPick(slip.paidOn)} onClose={closeSlip} />
      )}
      {selected && pick && (
        <PickDateSheet employee={selected.employee} history={history} value={pick} onChange={setPick} today={today}
          onClose={() => setPick(null)} onGo={() => { setSlip({ paidOn: pick }); setPick(null); }} />
      )}
    </div>
  );
}
