-- 025 — Jam kerja per karyawan (permintaan pemilik 27 Nov 2026). Aman diulang.
--
-- Dulu jam kerja tetap 09:00-19:00 untuk semua karyawan. Sekarang tiap karyawan boleh punya jadwal sendiri:
--   work_schedule = { "ft": {"start":"09:00","end":"19:00"}, "pt": {"start":"17:00","end":"21:00"} | null, "ftDays": [6,0] }
--   ft     = jam Full Time, pt = jam Part Time (kosong = tidak ada hari part time)
--   ftDays = hari Full Time (0 = Minggu ... 6 = Sabtu); hari lain = Part Time
-- NULL = bawaan (semua hari Full Time 09:00-19:00), jadi gaji karyawan lama tidak berubah.
-- Aturan hitung: src/features/payroll/workSchedule.js + payrollEngine.js (docs/payroll-rules.md).
-- Web absensi tidak terpengaruh (hanya mencatat jam masuk/pulang).

alter table public.employees add column if not exists work_schedule jsonb;
