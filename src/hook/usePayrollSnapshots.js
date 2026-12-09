import { useState, useEffect, useCallback, useMemo } from 'react';
import { supabase } from '../lib/supabase';
import { isMissingTable } from './deviceLogic';
import { buildHistory } from '../features/payroll/weeklySlip';

/**
 * usePayrollSnapshots — riwayat gajian per karyawan (migrasi 027): snapshot `payroll_snapshots` + Tutup Periode mingguan lama
 * (hanya sebagai penanda "sudah dibayar sampai"). Hanya dibaca/ditulis dari layar Penggajian owner.
 * Migrasi 027 belum dijalankan: riwayat kosong (`available` false), mencatat memberi petunjuk menjalankannya.
 */
const MIGRATION_027 = 'Mencatat gajian butuh migrasi baru: jalankan supabase/migrations/027_gajian_snapshot.sql di SQL Editor dulu.';

export function usePayrollSnapshots() {
  const [state, setState] = useState({ loading: true, available: true, history: {} });

  const reload = useCallback(async () => {
    const snaps = await supabase.from('payroll_snapshots').select('id, employee_id, paid_on, period_start, period_end, net_pay, created_at').order('paid_on', { ascending: false }).limit(2000);
    if (snaps.error) {
      if (isMissingTable(snaps.error)) { setState({ loading: false, available: false, history: {} }); return; }
      setState((s) => ({ ...s, loading: false })); return;
    }
    // Tutup Periode mingguan lama: penanda sudah dibayar. Gagal dibaca = diabaikan (riwayat snapshot tetap tampil).
    let closings = [], lines = [];
    try {
      const c = await supabase.from('payroll_closings').select('id, period_start, period_end, closed_at').eq('period_type', 'minggu');
      if (!c.error && c.data?.length) {
        closings = c.data;
        const l = await supabase.from('payroll_closing_lines').select('closing_id, employee_id, net_pay').in('closing_id', closings.map((x) => x.id));
        if (!l.error) lines = l.data || [];
      }
    } catch { /* abaikan */ }
    setState({ loading: false, available: true, history: buildHistory(snaps.data, closings, lines) });
  }, []);

  useEffect(() => { reload(); }, [reload]);

  /** Catat snapshot gajian. `item` = { employeeId, employeeName, paidOn, period, netPay, payroll, rates }. Revisi = baris baru di tanggal yang sama. */
  const save = useCallback(async (item) => {
    const { error } = await supabase.from('payroll_snapshots').insert({
      employee_id: item.employeeId, employee_name: item.employeeName, paid_on: item.paidOn,
      period_start: item.period.start, period_end: item.period.end, net_pay: item.netPay,
      payroll_json: item.payroll, rates_json: item.rates || null, note: item.note || '',
    });
    if (error) {
      if (isMissingTable(error)) throw new Error(MIGRATION_027);
      throw new Error(`Gagal mencatat gajian: ${error.message}`);
    }
    await reload();
  }, [reload]);

  return useMemo(() => ({ ...state, historyOf: (id) => state.history[id] || [], save, reload }), [state, save, reload]);
}
