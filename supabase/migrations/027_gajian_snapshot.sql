-- 027 — Snapshot gajian per karyawan (permintaan pemilik 9 Des 2026). Aman diulang.
--
-- Gajian mingguan tidak lagi memakai Tutup Periode (yang mengunci seluruh periode). Penggajian layar utama = Bulanan; dari detail
-- karyawan, "Gajian minggu ini" menghitung 7 hari ke belakang dan "Catat dibayar" menyimpan SNAPSHOT: foto angka yang dibayarkan
-- ke karyawan itu pada tanggal itu. Tidak ada yang dikunci: data tetap bisa diubah, dan kalau hasil hitung hari ini beda dari
-- snapshot, layar menampilkan "Berubah sejak dibayar". Revisi = baris baru dengan paid_on yang sama (yang terbaru berlaku).
-- Tanpa FK ke employees (nama disalin) supaya jejak tetap ada kalau karyawan dihapus.
-- Aturan: src/features/payroll/weeklySlip.js + docs/payroll-rules.md.

create table if not exists public.payroll_snapshots (
  id             uuid primary key default gen_random_uuid(),
  employee_id    uuid not null,
  employee_name  text not null,
  paid_on        date not null,           -- tanggal gajian (periode = sampai sehari sebelumnya)
  period_start   date not null,
  period_end     date not null,
  net_pay        bigint not null,
  rates_json     jsonb,                   -- tarif saat dicatat
  payroll_json   jsonb not null,          -- hasil hitung lengkap saat dicatat
  note           text not null default '',
  created_at     timestamptz not null default now(),
  check (period_end >= period_start)
);

create index if not exists idx_payroll_snapshots_emp on public.payroll_snapshots (employee_id, paid_on desc, created_at desc);

alter table public.payroll_snapshots enable row level security;
drop policy if exists "anon_all_payroll_snapshots" on public.payroll_snapshots;
create policy "anon_all_payroll_snapshots" on public.payroll_snapshots for all to anon using (true) with check (true);
drop policy if exists "auth_all_payroll_snapshots" on public.payroll_snapshots;
create policy "auth_all_payroll_snapshots" on public.payroll_snapshots for all to authenticated using (true) with check (true);
