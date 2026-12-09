# Aturan hitung gaji

**Keputusan pemilik:** Mamam POS mengikuti aturan hitung **mamam-kasir (B)**, karena dinilai lebih matang
dan supaya migrasi ke B tidak menghasilkan angka yang berbeda. Pemilik juga menilai aturan di
mamam-global (A) lebih adil pada beberapa titik (lihat bawah) — itu dicatat di sini untuk dipertimbangkan
ulang saat B disempurnakan, BUKAN untuk diubah diam-diam di C.

Mesin: `src/features/payroll/payrollEngine.js` (port dari `payroll_engine.dart` di B).
Tes patokan: `payrollEngine.test.js` (nilainya sama dengan tes B; fixture dibuat otomatis dari `hrd_seed_data.dart`).

## Aturan B (yang dipakai C)

- Jam toko 09:00–19:00 (bawaan; per karyawan bisa diubah, lihat bagian Jam kerja per karyawan di bawah).
- Lembur pagi hanya kalau masuk <= 08:30 (dihitung dari masuk sampai 09:00).
- Lembur sore hanya kalau pulang >= 19:30 (dihitung dari 19:00 sampai jam pulang).
- Uang lembur ditutup **PER HARI**: blok hari itu = floor(menit lembur hari itu / 30), uang lembur = jumlah blok semua hari x tarif per 30 menit.
  Sisa menit yang tidak genap 30 pada suatu hari hangus dan **tidak dibawa** ke hari lain (55 menit = 1 blok; 25 menit di hari lain = 0 blok).
  **Diubah oleh pemilik (11 Okt 2026) di C (mamam-pos); B (mamam-kasir) masih memakai total periode dan harus disamakan.**
- Upah hanya untuk menit di dalam 09:00–19:00, dibulatkan dari menit persis.
- Jam bolong dikurangi, hanya bagian di dalam jam toko.
- Bonus Full Time: masuk <= 09:00 dan pulang >= 19:00.
- Bolong yang nyangkut: dibayar sampai jam bolong setelah harinya lewat; di hari yang sama "perlu klarifikasi".

## Jam kerja per karyawan (permintaan pemilik 27 Nov 2026, migrasi 025)

**Diubah di C (mamam-pos); B (mamam-kasir) belum disamakan.** Jam 09:00–19:00 di atas kini hanya BAWAAN. Tiap karyawan boleh punya jadwal sendiri
(`employees.work_schedule`, diisi di layar Karyawan > Jam Kerja; `workSchedule.js`, dites): jam Full Time, jam Part Time, dan hari mana yang Full Time
(sisanya Part Time). Contoh freelancer: Sab–Min Full Time 09.00–19.00, Sen–Jum Part Time 17.00–21.00. Karyawan tanpa jadwal = bawaan, gajinya TIDAK berubah.

- Upah, lembur pagi (masuk <= mulai − 30 menit), dan lembur sore (pulang >= selesai + 30 menit) memakai jam hari itu, bukan lagi 09:00/19:00.
  Lembur tetap ditutup per hari (blok 30 menit).
- **Bonus Full Time** = masuk <= jam mulai dan pulang >= jam selesai hari itu, untuk hari Full Time MAUPUN Part Time (menuntaskan seluruh jam Part Time
  juga dapat bonus; hanya bonusnya, upah dan lembur tetap menurut jam Part Time). Bolong yang nyangkut tidak dapat bonus.
- **Hari Part Time dikerjakan sepanjang jam Full Time** (masuk <= mulai Full Time dan pulang >= selesai Full Time) = dihitung hari Full Time: upah memakai
  jam Full Time, ada Bonus Full Time, dan tidak ada hitungan lembur untuk jam itu (`effectiveShift`).
- **Lupa pulang** otomatis = jam selesai hari itu (hari Part Time yang masuknya sudah jam Full Time memakai selesai Full Time; masuk setelah jam selesai tidak ditebak).
- Jam selesai maksimal 21.00 (setelah itu hari dianggap sudah lewat): `MAX_END_MINUTES` di `workSchedule.js` harus sama dengan `CUTOFF_MINUTES` di `dayRules.js`.
- Rincian Harian memberi keterangan jam di baris upah bila beda dari bawaan (mis. "Part Time 17.00–21.00").
- Web absensi (repo `mamam-absensi`) tidak berubah: hanya mencatat log. Sebelum migrasi 025 dijalankan, app tetap jalan; menyimpan jadwal khusus memberi petunjuk menjalankannya.

## Hari gajian per karyawan (permintaan pemilik 7 Des 2026, migrasi 026)

**Diubah di C (mamam-pos); B (mamam-kasir) belum disamakan.** Periode mingguan tidak lagi selalu Jumat–Kamis. Tiap karyawan punya hari gajian
(`employees.payday`, 0 = Minggu ... 6 = Sabtu, kosong = Jumat; diisi di layar Karyawan > Hari Gajian; `payday.js`, dites). Periode = 7 hari mulai
hari gajian sampai sehari sebelum hari gajian berikutnya (gajian Rabu = Rabu–Selasa, dibayar Rabu depannya). Aturan hitung gaji (upah, lembur, bonus) TIDAK berubah.

- **Layar Penggajian owner = BULANAN saja** (permintaan pemilik 9 Des 2026; menggantikan tab per hari gajian 8 Des: karyawan punya hari gajian berbeda-beda, jadi
  gaji mingguan hanya sudut pandang). Tutup Periode tinggal untuk bulanan. Gajian mingguan dilakukan **per karyawan** dari detailnya (lihat "Snapshot gajian" di bawah).
  `employees.payday` tetap dipakai untuk hari gajian bawaan (chip cepat di "Pilih hari gajian lain" dan Gaji Saya).
- **Minggu peralihan (ganti hari gajian di tengah jalan)**: karyawan yang sudah masuk periode mingguan yang DITUTUP dan beririsan dengan periode barunya dihitung
  mulai sehari setelah tutupan terakhir itu (`clipPeriod`, `closedUntilByEmployee`): periode jadi lebih pendek (atau seluruhnya dilewati kalau sudah tertutup), tanpa
  hari ganda dan tanpa hari terlewat karena periode satu hari gajian saling menyambung. Kartunya diberi badge "peralihan · mulai <tanggal>".
  Syarat: periode yang lama ditutup dulu (periode lama yang belum ditutup dan karyawannya sudah pindah kelompok tidak tampil di kelompok lamanya).
- Gaji Saya (staf) memakai hari gajian karyawan itu sendiri.

## Snapshot gajian per karyawan (permintaan pemilik 9 Des 2026, migrasi 027)

Ganti Tutup Periode mingguan (yang mengunci seluruh periode dan semua karyawan di dalamnya). `weeklySlip.js` (dites) + `payroll_snapshots`:

- Detail karyawan (Bulanan) punya **Gajian minggu ini** (tanggal gajian = hari ini) dan **Pilih hari gajian lain…** (kalender/tombol cepat, maksimal hari ini).
  Periode = 7 hari sebelum tanggal gajian (`paidOn−7` s/d `paidOn−1`). Angka dihitung hidup oleh `usePayrollData` (mesin gaji TIDAK berubah).
- **Pilih hari gajian lewat KALENDER** (permintaan pemilik 9 Des 2026): ketuk tanggal gajian, 7 hari sebelumnya otomatis ter-blok; hari yang sudah dibayar (riwayat) bertitik hijau.
- **Rentang SELALU 7 hari** (`planWeeklySlip`). Hari yang sudah dibayar (snapshot dengan tanggal gajian lebih awal, atau Tutup Periode lama) dilewati: awal digeser
  ke sehari setelah periode terakhir itu. Hari BOLONG (periode terakhir yang dibayar berakhir sebelum awal 7 hari) TIDAK ikut otomatis: tampil "N hari … belum tercatat dibayar"
  dengan tombol **Ikut hitung N hari** (`includeGap`) kalau memang mau digabung. Semua hari sudah dibayar = pesan kosong. Kalau tanggal itu sudah punya snapshot, periode snapshot itulah yang dipakai.
- **Catat dibayar** = menyimpan snapshot (foto angka, tarif, rincian) tanpa mengunci apa pun: absen, tambahan, potongan tetap bisa diubah. Kalau hasil hitung hari ini
  beda dari snapshot, slip menampilkan "Berubah sejak dibayar" + selisih dan **Catat ulang sebagai revisi** (baris baru di tanggal yang sama; yang terbaru berlaku,
  yang lama tetap tersimpan sebagai jejak). Pembanding = Gaji Bersih.
- **Riwayat gajian** di detail karyawan (snapshot terbaru per tanggal + penutupan mingguan lama), badge "Terakhir dibayar" di daftar. Tanpa FK ke karyawan (nama disalin).
- Snapshot BELUM dihitung ke Laporan/Income Statement (gaji di sana tetap dari catatan pengeluaran); hanya jejak dan pegangan periode berikutnya.

## Beda dengan mamam-global (A), diukur pada skenario yang sama

Karyawan 15.000/jam, lembur 5.000 per 30 menit, bonus FT 25.000. Angka = selisih B dikurangi A per hari.

| Kasus | A | B | B - A |
|---|---|---|---|
| Pulang 19:20 | dibayar sampai 19:20 | dibayar sampai 19:00 | -6.000 |
| Masuk 09:10, pulang 18:30 | jam dibulatkan naik ke 0,1 | menit persis | -1.000 |
| Masuk 09:07 / pulang 18:52 | dibulatkan naik | menit persis | -250 / -500 |
| Bolong 13:00-14:30 | dikurangi 90 mnt, jam dibulatkan naik | dikurangi 90 mnt, menit persis | -1.500 |
| Bolong nyangkut, hari sudah lewat | Rp 0 | dibayar sampai jam bolong | +60.000 |
| Bolong sebelum / lintas jam buka | bolong dikurangi walau di luar jam toko | hanya bagian di dalam jam toko | +1.500 / +2.500 |

Pada data seed B (September 2026), total upah+lembur+bonus FT B lebih rendah dari A:
-7.250 (Andi, 0,5%), -2.567 (Budi), -32.000 (Sari, 2,3%).

## Titik di aturan B yang paling mungkin merugikan karyawan

Ini aturan B yang disengaja, bukan bug di port. Kalau mau diubah, ubah di B DAN C bersamaan.

1. **Pulang 19:00–19:29**: menit di luar jam toko tidak dibayar sama sekali. Pulang 19:29 = Rp 0 untuk menit
   tambahan, pulang 19:30 = lembur 30 menit dibayar (ada "tebing").
2. **Masuk 08:31–08:59**: menit sebelum 09:00 tidak dibayar.
3. **Sisa menit lembur yang tidak genap 30** pada suatu hari tidak dibayar dan tidak digabung dengan hari lain (dibulatkan ke bawah per hari).

## Saldo awal bulan (hanya periode bulanan)

Disimpan bertanda: **positif = karyawan berutang ke toko** (mengurangi gaji), **negatif = toko berutang / kurang bayar** (menambah gaji).
Rumus engine tidak berubah: `Bersih = Total Pendapatan - Potongan - Saldo awal`. Yang diatur di tampilan: toko berutang dicetak sebagai
"Sisa Bulan Lalu (Kurang Bayar)" di Pendapatan, karyawan berutang sebagai "Hutang Bulan Lalu (Karyawan)" di Potongan, dan formulir meminta
JENIS lebih dulu (tanpa tanda minus). Lihat `payrollReport.js`.

## Kalau aturan diubah nanti

1. Ubah dulu di B: `lib/features/hrd/domain/payroll_engine.dart` dan `test/hrd_payroll_engine_test.dart`.
2. Samakan di C: `payrollEngine.js` dan `payrollEngine.test.js`. Nilai patokan bulanan di tes akan berubah;
   fixture `__fixtures__/hrdSeed.js` dibuat ulang dari seed B (bukan diedit tangan).
3. Jangan mengubah hanya salah satu: gaji yang dihitung C dan B untuk data yang sama harus tetap sama.
