import { useState, useMemo } from 'react';
import { Plus, Edit3, Briefcase, ArrowUpDown } from 'lucide-react';
import { Card, Button, Input, NominalInput, Select, IconButton, Badge, SortModal, EmptyState, Modal } from '../../components/ui';
import { useAppContext } from '../../context/AppContext';
import { useAuth } from '../../auth/AuthContext';
import { useEmployeeData } from '../../hook/useEmployeeData';
import { applySort } from '../../utils/sortUtils';
import { toLocalDateString } from '../../utils/formatters';
import useDirty from '../../hook/useDirty';
import WorkScheduleFields from './WorkScheduleFields';
import PaydayField from './PaydayField';
import { DEFAULT_PAYDAY, normalizePayday, DAY_NAME } from '../payroll/payday';
import { scheduleToForm, summarizeSchedule } from '../payroll/workSchedule';
import { showToast } from '../../lib/toast';
import {
  EMPLOYEE_STATUS_OPTIONS, EMPLOYEE_ROLE_OPTIONS, OVERTIME_RATE_PER_30MIN, statusInfo, roleInfo, statusChange,
} from './employeeOptions';

/**
 * EmployeeView — Karyawan. Form dan kartu daftar di-port dari
 * ManageEmployeesTab mamam-global (field sama: upah per jam, bonus full time,
 * tarif lembur per 30 menit, status, role, mulai kerja, tanggal resign).
 *
 * BEDA yang disengaja:
 *  - Data langsung ke Supabase; kalau gagal, user diberi tahu jelas
 *  - Hapus = permanen (histori transaksi/pengeluaran/dompet tetap utuh)
 *  - Tombol/kartu "Impor dari mamam-global" sudah dihapus dari layar ini (logika
 *    impor masih ada di backupImport.js + useEmployeeData kalau suatu saat dibutuhkan).
 *  - Form Tambah tidak menutup sendiri setelah simpan: toast + form dikosongkan untuk karyawan berikutnya.
 *    Form Edit menutup setelah simpan. Menutup form yang sudah terisi = konfirmasi buang isian.
 *  - Kartu (permintaan pemilik 16 Nov 2026): kanan atas = dropdown STATUS (langsung tersimpan, toast) + tombol Edit.
 *    Tombol Hapus TIDAK ada di kartu: ada di form Edit, di bawah tombol Simpan.
 */
const emptyForm = () => ({
  id: '', externalId: '', name: '', phone: '', address: '',
  hourlyRate: 0, fullTimeBonus: 0, overtimeRate30: OVERTIME_RATE_PER_30MIN,
  startDate: toLocalDateString(), status: 'aktif', resignDate: '', role: 'kasir',
  payday: DEFAULT_PAYDAY,           // hari gajian: bawaan Jumat (permintaan pemilik 7 Des 2026)
  schedule: scheduleToForm(null),   // jam kerja: bawaan Full Time 09.00-19.00 setiap hari (permintaan pemilik 27 Nov 2026)
});

// Dropdown status di kartu: bentuk pil berwarna sama dengan Badge status.
const STATUS_PILL = {
  success: 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  info: 'bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-400',
  warning: 'bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-400',
  neutral: 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400',
};

const filterSelectCls = 'flex-1 min-w-0 md:flex-none text-xs font-bold text-slate-500 dark:text-slate-400 hover:text-accent-600 dark:hover:text-accent-400 border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 bg-transparent focus:outline-none focus:ring-2 focus:ring-accent-500/30 transition-all duration-300';

export default function EmployeeView() {
  const { formatRupiah, triggerAlert, triggerConfirm } = useAppContext();
  const { can } = useAuth();
  const canManage = can('karyawan.kelola');   // tambah / edit / hapus / impor
  const canWage = can('karyawan.upah');        // melihat upah, bonus, tarif lembur
  const { employees, loading, error, reload, saveEmployee, setEmployeeStatus, deleteEmployee } = useEmployeeData();

  const [isEditing, setIsEditing] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [sortKey, setSortKey] = useState('name-asc');
  const [isSortOpen, setIsSortOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState('semua');
  const [roleFilter, setRoleFilter] = useState('semua');
  const [busy, setBusy] = useState(false);
  const { dirty, rebase } = useDirty(isEditing, form);

  const run = async (fn) => {
    if (busy) return;
    setBusy(true);
    try { await fn(); } catch (e) { triggerAlert(e.message || 'Terjadi kesalahan.'); }
    finally { setBusy(false); }
  };

  const handleSave = () => run(async () => {
    const wasEdit = !!form.id;
    await saveEmployee(form);
    setForm(emptyForm());
    if (wasEdit) {
      setIsEditing(false);
      showToast('Data karyawan diperbarui');
    } else {
      showToast('Karyawan baru ditambahkan');   // form tetap terbuka, kosong untuk karyawan berikutnya
      rebase();
    }
  });

  // Ubah status dari dropdown di kartu: langsung tersimpan (hanya status + tanggal resign).
  const handleStatus = (emp, status) => run(async () => {
    const { resignDate } = statusChange(emp, status, toLocalDateString());
    await setEmployeeStatus(emp.id, status, resignDate);
    showToast(`${emp.name}: ${statusInfo(status).label}`);
  });

  // Hapus ada di form Edit (di bawah tombol Simpan). Setelah terhapus, form ditutup tanpa konfirmasi "buang isian".
  const handleDelete = (emp) => {
    triggerConfirm(`Yakin ingin menghapus "${emp.name}"? Data hilang permanen, tapi riwayat transaksi, pengeluaran, dan dompet tetap tersimpan dengan nama ini. Karyawan yang masih punya data gaji tidak bisa dihapus (ubah jadi Resign).`, () =>
      run(async () => {
        await deleteEmployee(emp.id);
        setIsEditing(false);
        setForm(emptyForm());
        showToast(`${emp.name} dihapus`);
      }));
  };

  const sorted = useMemo(() => {
    let list = statusFilter === 'semua' ? employees : employees.filter(e => e.status === statusFilter);
    if (roleFilter !== 'semua') list = list.filter(e => e.role === roleFilter);
    return applySort(list, sortKey, {
      name: e => e.name || '', rate: e => e.hourlyRate || 0, date: e => e.startDate || '',
    });
  }, [employees, statusFilter, roleFilter, sortKey]);

  const sortOptions = [
    { key: 'name-asc', label: 'Nama (A-Z)' }, { key: 'name-desc', label: 'Nama (Z-A)' },
    { key: 'rate-desc', label: 'Upah Tertinggi' },
    { key: 'date-desc', label: 'Gabung Terbaru' }, { key: 'date-asc', label: 'Gabung Terlama' },
  ];

  if (loading) return <div className="flex-1 flex items-center justify-center text-sm text-slate-400 dark:text-slate-500">Memuat karyawan...</div>;
  if (error) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-center gap-3">
        <p className="text-sm font-semibold text-red-500">Gagal memuat karyawan</p>
        <p className="text-xs text-slate-400 dark:text-slate-500 max-w-xs">{error}</p>
        <Button onClick={reload}>Coba Lagi</Button>
      </div>
    );
  }

  return (
    <div className="p-4 md:p-6 bg-slate-50 dark:bg-slate-950 flex-1 flex flex-col h-full overflow-y-auto animate-in fade-in slide-in-from-bottom-4 duration-300 ease-out">
        <div className="space-y-6">
          <Card className="flex flex-col gap-3 md:flex-row md:justify-between md:items-center">
            <h3 className="font-heading font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2"><Briefcase className="w-5 h-5 text-slate-700 dark:text-slate-200" /> Daftar Karyawan</h3>
            <div className="flex flex-wrap items-center gap-2">
              <Select bare title="Status Karyawan" value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className={filterSelectCls}>
                <option value="semua">Semua Status</option>
                {EMPLOYEE_STATUS_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </Select>
              <Select bare title="Role" value={roleFilter} onChange={e => setRoleFilter(e.target.value)} className={filterSelectCls}>
                <option value="semua">Semua Role</option>
                {EMPLOYEE_ROLE_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </Select>
              <button type="button" onClick={() => setIsSortOpen(true)}
                className="flex-1 min-w-0 md:flex-none flex items-center justify-center gap-1 text-xs font-bold text-slate-500 dark:text-slate-400 hover:text-accent-600 dark:hover:text-accent-400 border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 active:scale-95 transition-all duration-300">
                <ArrowUpDown className="w-3.5 h-3.5" /> Urutkan
              </button>
              {canManage && (
              <Button className="w-full md:w-auto" icon={<Plus className="w-4 h-4" />} onClick={() => { setForm(emptyForm()); setIsEditing(true); }}>
                Tambah Karyawan
              </Button>
              )}
            </div>
          </Card>

          {sorted.length === 0 ? (
            <EmptyState icon={<Briefcase className="w-12 h-12" />}
              title={employees.length === 0 ? (canManage ? 'Belum ada karyawan. Tambah lewat tombol di atas.' : 'Belum ada karyawan.') : 'Tidak ada karyawan dengan filter ini.'} />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pb-10">
              {sorted.map(emp => (
                <Card key={emp.id} padding="lg" className="relative group hover:shadow-md hover:-translate-y-0.5 transition-all duration-300">
                  <div className="flex items-start gap-3 mb-4">
                    <div className="w-12 h-12 shrink-0 bg-gradient-to-br from-accent-500 to-accent-600 dark:from-accent-400 dark:to-accent-600 text-white rounded-2xl shadow-[0_4px_12px_rgba(var(--color-accent-500),0.3)] flex items-center justify-center font-heading font-bold text-xl">{emp.name.charAt(0).toUpperCase()}</div>
                    <div className="min-w-0 flex-1 self-center">
                      <h4 className="font-heading font-bold text-slate-800 dark:text-slate-100 text-base leading-tight">{emp.name}</h4>
                      <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                        {!canManage && <Badge size="sm" variant={statusInfo(emp.status).badgeVariant}>{statusInfo(emp.status).label}</Badge>}
                        <Badge size="sm" variant={roleInfo(emp.role).badgeVariant}>{roleInfo(emp.role).label}</Badge>
                      </div>
                    </div>
                    {canManage && (
                    <div className="flex items-center gap-1 shrink-0">
                      <Select bare title="Status Karyawan" aria-label={`Status ${emp.name}`} value={emp.status || 'aktif'} disabled={busy}
                        onChange={e => handleStatus(emp, e.target.value)}
                        className={`px-2.5 py-1.5 rounded-full text-xs font-bold active:scale-95 transition-all ${STATUS_PILL[statusInfo(emp.status).badgeVariant]}`}>
                        {EMPLOYEE_STATUS_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                      </Select>
                      <IconButton variant="edit" ghost title="Edit Karyawan" onClick={() => { setForm({ ...emptyForm(), ...emp, schedule: scheduleToForm(emp.schedule), payday: normalizePayday(emp.payday), savedPayday: normalizePayday(emp.payday) }); setIsEditing(true); }}><Edit3 className="w-4 h-4" /></IconButton>
                    </div>
                    )}
                  </div>
                  {summarizeSchedule(emp.schedule).length > 0 && (
                  <div className="space-y-1.5 border-t border-slate-100 dark:border-slate-800 pt-3 mb-3 text-sm" data-testid="kartu-jam-kerja">
                    {summarizeSchedule(emp.schedule).map(r => (
                      <div key={r.kind} className="flex items-center justify-between gap-3">
                        <span className={`text-xs font-bold px-2.5 py-1 rounded-full ${r.kind === 'ft' ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400' : 'bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-400'}`}>{r.kind === 'ft' ? 'Full Time' : 'Part Time'}</span>
                        <span className="font-bold text-slate-700 dark:text-slate-200 text-right">{r.days} · {r.hours}</span>
                      </div>
                    ))}
                  </div>
                  )}
                  {normalizePayday(emp.payday) !== DEFAULT_PAYDAY && (
                  <div className="flex items-center justify-between gap-3 border-t border-slate-100 dark:border-slate-800 pt-3 mb-3 text-sm" data-testid="kartu-gajian">
                    <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-400">Gajian</span>
                    <span className="font-bold text-slate-700 dark:text-slate-200">Tiap {DAY_NAME[normalizePayday(emp.payday)]}</span>
                  </div>
                  )}
                  {canWage && (
                  <div className="space-y-1.5 border-t border-slate-100 dark:border-slate-800 pt-3 text-sm">
                    <div className="flex justify-between"><span className="text-slate-500 font-medium">Upah/Jam:</span><span className="font-bold text-accent-600 dark:text-accent-400">{formatRupiah(emp.hourlyRate)}</span></div>
                    <div className="flex justify-between"><span className="text-slate-500 font-medium">Lembur/30m:</span><span className="font-bold text-accent-600 dark:text-accent-400">{formatRupiah(emp.overtimeRate30 || OVERTIME_RATE_PER_30MIN)}</span></div>
                  </div>
                  )}
                </Card>
              ))}
            </div>
          )}
          <SortModal isOpen={isSortOpen} onClose={() => setIsSortOpen(false)} value={sortKey} onChange={setSortKey} options={sortOptions.filter(o => o.key !== 'rate-desc' || canWage)} />
        </div>

      <Modal isOpen={isEditing} onClose={() => setIsEditing(false)} dirty={dirty} sheet size="lg" maxHeight title={form.id ? 'Edit Data Karyawan' : 'Tambah Karyawan Baru'}>
        <div className="p-5 pt-2 space-y-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <div className="grid grid-cols-1 gap-4">
            <Input label="Nama Lengkap" variant="muted" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
            <Input label="No. Handphone (WA)" variant="muted" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} />
            <Select label="Status Karyawan" variant="muted" value={form.status || 'aktif'} onChange={e => setForm({ ...form, status: e.target.value })}>
              {EMPLOYEE_STATUS_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </Select>
            <Select label="Role" variant="muted" value={form.role || 'kasir'} onChange={e => setForm({ ...form, role: e.target.value })}>
              {EMPLOYEE_ROLE_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </Select>
            {form.status === 'resign' && (
              <Input type="date" label="Tanggal Resign" variant="muted" value={form.resignDate || ''} onChange={e => setForm({ ...form, resignDate: e.target.value })} />
            )}
            <div>
              <Input label="Alamat" variant="muted" value={form.address} onChange={e => setForm({ ...form, address: e.target.value })} />
            </div>
            <NominalInput label="Upah per Jam (Rp)" variant="muted"
              value={form.hourlyRate || ''} onChange={e => setForm({ ...form, hourlyRate: e.target.value ? Number(e.target.value) : '' })} />
            <NominalInput label="Bonus Full Time (Rp)" variant="muted"
              value={form.fullTimeBonus || ''} onChange={e => setForm({ ...form, fullTimeBonus: e.target.value ? Number(e.target.value) : '' })} />
            <NominalInput label="Tarif Lembur per 30 Menit (Rp)" variant="muted"
              value={form.overtimeRate30 ?? OVERTIME_RATE_PER_30MIN} onChange={e => setForm({ ...form, overtimeRate30: e.target.value ? Number(e.target.value) : '' })} />
            <WorkScheduleFields value={form.schedule || scheduleToForm(null)} onChange={schedule => setForm({ ...form, schedule })} />
            <PaydayField value={form.payday} onChange={payday => setForm({ ...form, payday })} changed={!!form.id && form.savedPayday !== undefined && normalizePayday(form.payday) !== form.savedPayday} />
            <Input type="date" label="Mulai Kerja" variant="muted" value={form.startDate || ''} onChange={e => setForm({ ...form, startDate: e.target.value })} />
          </div>
          <Button variant="primary" size="full" onClick={handleSave} disabled={busy}>{busy ? 'Menyimpan...' : 'Simpan Data Karyawan'}</Button>
          {form.id && (
            <div className="text-center pt-1">
              <button type="button" onClick={() => handleDelete(form)} disabled={busy} data-testid="hapus-karyawan"
                className="text-xs font-semibold text-red-500 dark:text-red-400 underline underline-offset-2 active:opacity-60 disabled:opacity-40 transition-opacity">
                Hapus Karyawan
              </button>
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
