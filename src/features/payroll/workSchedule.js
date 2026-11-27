/**
 * workSchedule — jam kerja per karyawan (permintaan pemilik 27 Nov 2026, migrasi 025). FUNGSI MURNI (dites di workSchedule.test.js).
 *
 * Dulu jam kerja tetap 09:00–19:00 untuk semua orang. Sekarang tiap karyawan punya jadwal sendiri:
 *   { ft: { start, end }, pt: { start, end } | null, ftDays: [0..6] }
 *   - `ft`     = jam Full Time (bawaan 09:00–19:00)
 *   - `pt`     = jam Part Time (kosong = tidak ada hari part time)
 *   - `ftDays` = hari Full Time, angka hari JS (0 = Minggu ... 6 = Sabtu). Hari lain = Part Time.
 * Jadwal kosong / tidak valid = bawaan (semua hari Full Time 09:00–19:00), jadi hasil gaji karyawan lama TIDAK berubah.
 *
 * Aturan engine per hari (payrollEngine.js) memakai jam hari itu: upah hanya menit di dalam jam kerja, lembur pagi kalau masuk
 * <= mulai - 30 menit, lembur sore kalau pulang >= selesai + 30 menit, Bonus Full Time hanya di hari Full Time (masuk <= mulai
 * dan pulang >= selesai). Hari Part Time tidak dapat bonus.
 */
export const DEFAULT_FT = { start: '09:00', end: '19:00' };
export const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
export const WEEKEND = [6, 0];
export const MAX_END_MINUTES = 21 * 60;   // sama dengan jam cutoff "hari sudah lewat" (dayRules.CUTOFF_MINUTES)
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

// Urutan tampil Senin dulu (angka hari JS: Senin = 1 ... Minggu = 0).
export const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
export const DAY_SHORT = { 1: 'Sen', 2: 'Sel', 3: 'Rab', 4: 'Kam', 5: 'Jum', 6: 'Sab', 0: 'Min' };

const toMin = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const okRange = (r) => r && HHMM.test(r.start || '') && HHMM.test(r.end || '') && toMin(r.end) > toMin(r.start);
const range = (r) => ({ start: r.start, end: r.end });

export const defaultSchedule = () => ({ ft: { ...DEFAULT_FT }, pt: null, ftDays: [...ALL_DAYS] });

/** Bentuk jadwal yang aman dipakai dari data mentah (kolom jsonb / isian form). Tidak valid = bawaan. */
export function normalizeSchedule(raw) {
  if (!raw || typeof raw !== 'object') return defaultSchedule();
  const ft = okRange(raw.ft) ? range(raw.ft) : { ...DEFAULT_FT };
  const pt = okRange(raw.pt) ? range(raw.pt) : null;
  const days = Array.isArray(raw.ftDays) ? raw.ftDays.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6) : ALL_DAYS;
  const ftDays = [...new Set(days)].sort((a, b) => a - b);
  return { ft, pt, ftDays };
}

const same = (a, b) => a.start === b.start && a.end === b.end;
export function isDefaultSchedule(s) {
  const n = normalizeSchedule(s);
  return same(n.ft, DEFAULT_FT) && n.pt === null && n.ftDays.length === 7;
}

/** Bentuk untuk isian form: jam Part Time kosong menjadi teks kosong supaya input waktu tidak berisi tebakan. */
export function scheduleToForm(raw) {
  const s = normalizeSchedule(raw);
  return { ft: { ...s.ft }, pt: s.pt ? { ...s.pt } : { start: '', end: '' }, ftDays: [...s.ftDays] };
}

/** Isian form -> bentuk jadwal (jam Part Time yang masih kosong = null). */
export function scheduleFromForm(f) {
  return { ft: f?.ft, pt: f?.pt?.start || f?.pt?.end ? f.pt : null, ftDays: f?.ftDays };
}

/** Nilai yang disimpan ke kolom work_schedule: null untuk jadwal bawaan (kolom dibiarkan kosong). */
export const scheduleToDb = (s) => (isDefaultSchedule(s) ? null : normalizeSchedule(s));

/**
 * Jam kerja pada satu tanggal: { kind: 'ft' | 'pt', start, end (menit sejak tengah malam), startText, endText }.
 * Hari Part Time tanpa jam Part Time (data janggal) memakai jam Full Time supaya gaji tidak jatuh ke nol.
 */
export function shiftFor(schedule, dateIso) {
  const s = normalizeSchedule(schedule);
  const day = new Date(Date.UTC(Number(dateIso.slice(0, 4)), Number(dateIso.slice(5, 7)) - 1, Number(dateIso.slice(8, 10)))).getUTCDay();   // UTC: tanpa geser zona waktu
  const isFt = s.ftDays.includes(day);
  const r = !isFt && s.pt ? s.pt : s.ft;
  return { kind: isFt || !s.pt ? 'ft' : 'pt', start: toMin(r.start), end: toMin(r.end), startText: r.start, endText: r.end };
}

/** Jam Full Time karyawan (tanpa melihat hari), bentuknya sama dengan shiftFor. */
export function fullTimeShift(schedule) {
  const r = normalizeSchedule(schedule).ft;
  return { kind: 'ft', start: toMin(r.start), end: toMin(r.end), startText: r.start, endText: r.end };
}

/**
 * Jam kerja yang DIPAKAI pada satu hari berdasarkan absen: hari Part Time yang ternyata dikerjakan Full Time
 * (masuk <= jam mulai Full Time dan pulang >= jam selesai Full Time) dihitung sebagai hari Full Time: jam Full Time + Bonus Full Time
 * (permintaan pemilik 27 Nov 2026). Hari Full Time tetap Full Time.
 */
export function effectiveShift(schedule, dateIso, masukMin, pulangMin) {
  const shift = shiftFor(schedule, dateIso);
  if (shift.kind === 'ft') return shift;
  const ft = fullTimeShift(schedule);
  return masukMin <= ft.start && pulangMin >= ft.end ? ft : shift;
}

/** Jam pulang otomatis (lupa pulang): jam selesai hari itu; hari Part Time yang masuknya sudah jam Full Time memakai jam selesai Full Time. */
export function autoPulangText(schedule, dateIso, masukText) {
  const shift = shiftFor(schedule, dateIso);
  if (shift.kind === 'ft') return shift.endText;
  const ft = fullTimeShift(schedule);
  return toMin(masukText) <= ft.start ? ft.endText : shift.endText;
}

/** Pesan galat untuk form (null = boleh). */
export function validateSchedule(raw) {
  const s = raw || {};
  const check = (r, name) => {
    if (!HHMM.test(r?.start || '') || !HHMM.test(r?.end || '')) return `Isi jam mulai dan selesai ${name}.`;
    if (toMin(r.end) <= toMin(r.start)) return `Jam selesai ${name} harus setelah jam mulai.`;
    if (toMin(r.end) > MAX_END_MINUTES) return `Jam selesai ${name} maksimal 21.00 (setelah itu hari dianggap sudah lewat).`;
    return null;
  };
  const days = Array.isArray(s.ftDays) ? s.ftDays : ALL_DAYS;
  const bad = check(s.ft, 'Full Time');
  if (bad) return bad;
  if (days.length < 7) {
    if (!s.pt || (!s.pt.start && !s.pt.end)) return 'Isi jam Part Time untuk hari yang bukan Full Time.';
    const badPt = check(s.pt, 'Part Time');
    if (badPt) return badPt;
  }
  return null;
}

const dot = (t) => t.replace(':', '.');

/** "Sen–Jum", "Sab–Min", "Sen, Rab, Jum": runtutan hari berurutan diringkas (Senin dulu, Minggu terakhir). */
export function daysLabel(days) {
  const set = new Set(days);
  const idx = DAY_ORDER.filter((d) => set.has(d));
  if (idx.length === 7) return 'Setiap hari';
  const runs = [];
  for (const d of idx) {
    const pos = DAY_ORDER.indexOf(d);
    const last = runs[runs.length - 1];
    if (last && DAY_ORDER.indexOf(last[last.length - 1]) === pos - 1) last.push(d); else runs.push([d]);
  }
  return runs.map((r) => (r.length >= 3 ? `${DAY_SHORT[r[0]]}–${DAY_SHORT[r[r.length - 1]]}` : r.map((d) => DAY_SHORT[d]).join(', '))).join(', ');
}

/** Ringkasan untuk kartu karyawan: [{ kind, days, hours }]. Kosong untuk jadwal bawaan. */
export function summarizeSchedule(raw) {
  if (isDefaultSchedule(raw)) return [];
  const s = normalizeSchedule(raw);
  const ptDays = ALL_DAYS.filter((d) => !s.ftDays.includes(d));
  const out = [];
  if (s.ftDays.length) out.push({ kind: 'ft', days: daysLabel(s.ftDays), hours: `${dot(s.ft.start)}–${dot(s.ft.end)}` });
  if (ptDays.length && s.pt) out.push({ kind: 'pt', days: daysLabel(ptDays), hours: `${dot(s.pt.start)}–${dot(s.pt.end)}` });
  return out;
}

/** Keterangan jam hari itu untuk Rincian Harian, hanya kalau BEDA dari bawaan (Full Time 09.00–19.00). */
export function shiftNote(shift) {
  if (shift.kind === 'ft' && shift.startText === DEFAULT_FT.start && shift.endText === DEFAULT_FT.end) return null;
  return `${shift.kind === 'ft' ? 'Full Time' : 'Part Time'} ${dot(shift.startText)}–${dot(shift.endText)}`;
}
