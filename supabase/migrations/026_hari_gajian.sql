-- 026 — Hari gajian per karyawan (permintaan pemilik 7 Des 2026). Aman diulang.
--
-- Dulu semua karyawan digaji dengan periode mingguan yang sama (Jumat–Kamis, dibayar Jumat).
-- Sekarang tiap karyawan punya hari gajian sendiri: payday = angka hari (0 = Minggu ... 6 = Sabtu).
-- Periode gaji = 7 hari mulai hari gajian itu sampai sehari sebelum hari gajian berikutnya (gajian Rabu = Rabu–Selasa).
-- NULL = Jumat (bawaan), jadi karyawan lama tidak berubah.
-- Aturan: src/features/payroll/payday.js + docs/payroll-rules.md. Tutup Periode tetap satu baris per (periode_mulai, periode_akhir),
-- sekarang satu per kelompok hari gajian; tabel penutupan tidak berubah.

alter table public.employees add column if not exists payday smallint;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'employees_payday_range') then
    alter table public.employees add constraint employees_payday_range check (payday is null or payday between 0 and 6);
  end if;
end $$;
