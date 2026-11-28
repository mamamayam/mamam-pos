import { useMemo, useState } from 'react';
import { BarChart3, ChevronDown } from 'lucide-react';
import { Card, Button } from '../../components/ui';
import { useAppContext } from '../../context/AppContext';
import { useAuth } from '../../auth/AuthContext';
import { useReportData } from '../../hook/useReportData';
import { useStatementStock } from '../../hook/useOpname';
import { useWasteRange } from '../../hook/useWaste';
import { sumWaste } from '../stock/wasteMath';
import { summarizeSales, summarizeExpenses, groupExpenseCategories, topMenus, menuListView } from './reportsMath';
import { buildIncomeStatement } from './incomeStatementMath';
import IncomeStatementSheet from './IncomeStatementSheet';
import ReportGate from './ReportGate';

/**
 * LabaRugiTab — Laba Rugi: Total Penjualan, Laba Kotor, Pengeluaran.
 *   Laba Kotor = Total Penjualan − Pengeluaran (SEMUA pengeluaran, lihat reportsMath).
 * Di bawahnya: pengeluaran per kategori, penjualan per metode bayar / tipe pesanan, dan menu terlaris.
 * (Daftar catatan pengeluaran ada di layar Pengeluaran, tidak diulang di sini.)
 * Kartu Laba Kotor hanya untuk yang berizin `laporan.labaKotor`.
 * Paling bawah: tombol Income Statement (izin `laporan.labaKotor` juga) yang membuka Laba Rugi bertingkat
 * (pendapatan, HPP, laba kotor, beban operasional, net profit) dari data yang sama. `periodLabel` = teks periode di judulnya.
 * Stok awal/akhir dari stok opname hanya untuk periode Bulanan (`month` = 'YYYY-MM', null di periode lain); waste dari catatan Waste di rentang
 * periode apa pun (tidak ada catatan = "belum diisi"). Keduanya hanya dibaca untuk yang berizin `laporan.labaKotor`.
 * Menu Terlaris menampilkan 10 teratas; tombol "Lainnya" di bawahnya membuka SEMUA menu yang terjual (urut porsi terbanyak) supaya
 * kelihatan menu mana yang laku dan mana yang tidak; "Ringkas" menutup lagi.
 */
export default function LabaRugiTab({ range, periodLabel = '', month = null }) {
  const { formatRupiah } = useAppContext();
  const { can } = useAuth();
  const canProfit = can('laporan.labaKotor');
  const { sales, expenses, categories, loading, error, reload } = useReportData(range);
  const [statementOpen, setStatementOpen] = useState(false);
  const { stock: opnameStock } = useStatementStock(month, canProfit && !!month);
  const { catatan: wasteCatatan } = useWasteRange({ fromDate: range?.fromDate, toDate: range?.toDate, enabled: canProfit });
  const [allMenus, setAllMenus] = useState(false);
  const [wageOpen, setWageOpen] = useState(false);   // baris Gaji karyawan di Pengeluaran per Kategori: selalu mulai tertutup

  const summary = useMemo(() => summarizeSales(sales), [sales]);
  const soldMenus = useMemo(() => topMenus(sales, Infinity), [sales]);
  const menuView = menuListView(soldMenus, allMenus);
  const expSummary = useMemo(() => summarizeExpenses(expenses), [expenses]);
  const expRows = useMemo(() => groupExpenseCategories(expSummary.byCategory), [expSummary]);
  const stock = useMemo(() => ({
    awal: opnameStock?.awal ?? null,
    akhir: opnameStock?.akhir ?? null,
    waste: wasteCatatan.length ? sumWaste(wasteCatatan).value : null,
  }), [opnameStock, wasteCatatan]);
  const statement = useMemo(() => (canProfit ? buildIncomeStatement({ sales, expenses, categories, stock }) : null), [canProfit, sales, expenses, categories, stock]);
  const pengeluaran = expSummary.total;
  const labaKotor = summary.total - pengeluaran;

  return (
    <ReportGate loading={loading} error={error} reload={reload}>
      <Card variant="dark" padding="lg" className="space-y-1">
        <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Total Penjualan</p>
        <p className="font-heading text-3xl font-bold text-white" data-testid="sum-total">{formatRupiah(summary.total)}</p>
        <p className="text-xs text-slate-400">{summary.count} transaksi · rata-rata {formatRupiah(summary.average)}</p>
      </Card>

      <div className="grid grid-cols-2 gap-3">
        {[['Laba Kotor', labaKotor, 'sum-kotor'], ['Pengeluaran', pengeluaran, 'sum-exp']].filter(([k]) => canProfit || k === 'Pengeluaran').map(([k, v, id]) => (
          <Card key={k} padding="md"><p className="text-xs font-bold uppercase tracking-wider text-slate-400">{k}</p><p className="font-heading font-bold text-base text-slate-800 dark:text-slate-100" data-testid={id}>{formatRupiah(v)}</p></Card>
        ))}
      </div>

      <Card className="space-y-1.5">
        <p className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">Pengeluaran per Kategori</p>
        {expRows.length === 0 ? <p className="text-xs text-slate-400">Belum ada data.</p> : expRows.map(c => c.children ? (
          <div key={c.key} data-testid="exp-gaji-group">
            <button type="button" onClick={() => setWageOpen(v => !v)} aria-expanded={wageOpen} data-testid="exp-gaji-toggle"
              className="w-full flex justify-between items-center gap-2 text-sm text-left active:opacity-70">
              <span className="flex items-center gap-1 text-slate-600 dark:text-slate-300 min-w-0">
                {c.category} <span className="text-slate-400 text-xs">({c.count})</span>
                <ChevronDown className={`w-4 h-4 shrink-0 text-slate-400 transition-transform duration-300 ${wageOpen ? 'rotate-180' : ''}`} />
              </span>
              <span className="font-bold text-slate-800 dark:text-slate-100 shrink-0">{formatRupiah(c.total)}</span>
            </button>
            {wageOpen && (
              <div className="mt-1.5 ml-5 pl-3 border-l border-slate-200 dark:border-slate-700 space-y-1.5" data-testid="exp-gaji-detail">
                {c.children.map(k => (
                  <div key={k.category} className="flex justify-between text-sm"><span className="text-slate-500 dark:text-slate-400">{k.category} <span className="text-slate-400 text-xs">({k.count})</span></span><span className="font-semibold text-slate-700 dark:text-slate-200">{formatRupiah(k.total)}</span></div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div key={c.key} className="flex justify-between text-sm"><span className="text-slate-600 dark:text-slate-300">{c.category} <span className="text-slate-400 text-xs">({c.count})</span></span><span className="font-bold text-slate-800 dark:text-slate-100">{formatRupiah(c.total)}</span></div>
        ))}
      </Card>

      {[['Per Metode Bayar', summary.byPayment], ['Per Tipe Pesanan', summary.byOrderType]].map(([title, rows]) => (
        <Card key={title} className="space-y-1.5">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">{title}</p>
          {rows.length === 0 ? <p className="text-xs text-slate-400">Belum ada data.</p> : rows.map(r => (
            <div key={r.key} className="flex justify-between text-sm"><span className="text-slate-600 dark:text-slate-300">{r.key} <span className="text-slate-400 text-xs">({r.count})</span></span><span className="font-bold text-slate-800 dark:text-slate-100">{formatRupiah(r.total)}</span></div>
          ))}
        </Card>
      ))}

      <Card className="space-y-1.5">
        <p className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">Menu Terlaris</p>
        {soldMenus.length === 0 ? <p className="text-xs text-slate-400">Belum ada data.</p> : menuView.rows.map((m, i) => (
          <div key={m.key} data-testid="menu-row" className="flex justify-between text-sm gap-3"><span className="text-slate-600 dark:text-slate-300 min-w-0 truncate"><span className="text-slate-400 mr-1.5">{i + 1}.</span>{m.name}</span><span className="shrink-0"><span className="font-bold text-slate-800 dark:text-slate-100">{m.qty}×</span> <span className="text-xs text-slate-400">{formatRupiah(m.revenue)}</span></span></div>
        ))}
        {menuView.canToggle && (
          <Button variant="secondary" size="sm" className="w-full mt-2" onClick={() => setAllMenus(v => !v)} data-testid="btn-menu-lainnya">
            {allMenus ? 'Ringkas' : `Lainnya (${menuView.hiddenCount} menu lagi)`}
          </Button>
        )}
      </Card>

      {canProfit && (
        <>
          <Button size="full" icon={<BarChart3 className="w-4 h-4" />} onClick={() => setStatementOpen(true)} data-testid="btn-income-statement">Income Statement</Button>
          <IncomeStatementSheet isOpen={statementOpen} onClose={() => setStatementOpen(false)} statement={statement} periodLabel={periodLabel} monthly={!!month} />
        </>
      )}
    </ReportGate>
  );
}
