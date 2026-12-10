/**
 * listFilters — helper murni untuk layar daftar (Riwayat, Pengeluaran): label periode,
 * judul hari, dan pengelompokan per hari. FUNGSI MURNI (dites di listFilters.test.js).
 */

export const PERIOD_OPTIONS = [
  { key: 'hari-ini', label: 'Hari Ini' },
  { key: 'kemarin', label: 'Kemarin' },
  { key: 'bulan-ini', label: 'Bulan Ini' },
  { key: 'semua', label: 'Semua' },
  { key: 'tanggal-terpilih', label: 'Tanggal Terpilih' },
];

const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

// 'YYYY-MM-DD' dibaca sebagai tanggal LOKAL (bukan UTC) supaya tidak bergeser sehari.
const parseDay = (s) => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };

/** '2026-10-10' -> '10 Okt' */
export const dayShort = (s) => { const d = parseDay(s); return `${d.getDate()} ${BULAN[d.getMonth()]}`; };

/** '2026-10-10' -> 'Sabtu, 10 Okt' */
export const dayHeading = (s) => { const d = parseDay(s); return `${HARI[d.getDay()]}, ${d.getDate()} ${BULAN[d.getMonth()]}`; };

/** Nama bulan singkat (Jan..Des) untuk pemilih bulan dan label periode. */
export const MONTH_SHORT = BULAN;

const pad2 = (n) => String(n).padStart(2, '0');

/** Rentang satu bulan penuh: (2026, 9) -> { start: '2026-10-01', end: '2026-10-31' }. `month` 0-11. */
export function monthRange(year, month) {
  const last = new Date(year, month + 1, 0).getDate();
  return { start: `${year}-${pad2(month + 1)}-01`, end: `${year}-${pad2(month + 1)}-${pad2(last)}` };
}

/** Kebalikan monthRange: rentang yang tepat satu bulan penuh -> { year, month }, selain itu null. */
export function fullMonthOf(start, end) {
  if (!start || !end) return null;
  const d = parseDay(start);
  const { start: s, end: e } = monthRange(d.getFullYear(), d.getMonth());
  return String(start).slice(0, 10) === s && String(end).slice(0, 10) === e ? { year: d.getFullYear(), month: d.getMonth() } : null;
}

/** 'YYYY-MM-DD' digeser `n` hari (hitungan kalender murni, tanpa zona waktu). */
export function addDaysIso(iso, n) {
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** 'YYYY-MM' digeser `delta` bulan. */
export function shiftMonthKey(key, delta) {
  const [y, m] = key.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${t.getUTCFullYear()}-${pad2(t.getUTCMonth() + 1)}`;
}

/** `n` hari terakhir termasuk hari ini: (hari ini 2026-12-10, 7) -> 4 Des s/d 10 Des. */
export const lastDaysRange = (today, n) => ({ start: addDaysIso(today, -(n - 1)), end: today });

/** Bulan lalu penuh menurut `today`. */
export function prevMonthRange(today) {
  const [y, m] = shiftMonthKey(today.slice(0, 7), -1).split('-').map(Number);
  return monthRange(y, m - 1);
}

/**
 * Hasil ketukan di kalender -> nilai `period`. Satu hari yang jatuh pada hari ini / kemarin memakai pilihan
 * bawaannya (label "Hari Ini" / "Kemarin"); selebihnya `tanggal-terpilih` (tanggal terbalik dirapikan).
 */
export function pickedPeriod(from, to, today) {
  const [a, b] = to && to < from ? [to, from] : [from, to || from];
  if (a === b && a === today) return { mode: 'hari-ini', start: '', end: '' };
  if (a === b && a === addDaysIso(today, -1)) return { mode: 'kemarin', start: '', end: '' };
  return { mode: 'tanggal-terpilih', start: a, end: b };
}

/** Pilihan cepat mana yang sedang berlaku: kunci PERIOD_OPTIONS, '7-hari', 'bulan-lalu', atau null (tanggal bebas). */
export function presetKey(period, today) {
  if (period.mode !== 'tanggal-terpilih') return period.mode;
  const week = lastDaysRange(today, 7);
  if (period.start === week.start && period.end === week.end) return '7-hari';
  const prev = prevMonthRange(today);
  if (period.start === prev.start && period.end === prev.end) return 'bulan-lalu';
  return null;
}

/** Sel kalender satu bulan ('YYYY-MM'), minggu mulai Senin: null = sel kosong di awal, selebihnya 'YYYY-MM-DD'. */
export function monthCells(key) {
  const [y, m] = key.split('-').map(Number);
  const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
  const dim = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return [...Array(lead).fill(null), ...Array.from({ length: dim }, (_, i) => `${key}-${pad2(i + 1)}`)];
}

/** Bulan (year, month 0-11) yang belum tiba menurut `now` ({ year, month })? Tidak bisa dipilih. */
export const isFutureMonth = (year, month, now) => year > now.year || (year === now.year && month > now.month);

/** Teks chip periode: nama pilihan, "Okt 2026" untuk satu bulan penuh, atau rentang tanggal untuk "Tanggal Terpilih". */
export function periodLabel(mode, custom = {}) {
  if (mode === 'tanggal-terpilih' && custom.start) {
    const fm = fullMonthOf(custom.start, custom.end);
    if (fm) return `${BULAN[fm.month]} ${fm.year}`;
    return custom.end && custom.end !== custom.start
      ? `${dayShort(custom.start)} – ${dayShort(custom.end)}`
      : dayShort(custom.start);
  }
  return (PERIOD_OPTIONS.find((p) => p.key === mode) || PERIOD_OPTIONS[0]).label;
}

/**
 * Kelompokkan daftar (yang SUDAH terurut) per hari tanpa mengubah urutan.
 * -> [{ day, items }]  (day = 'YYYY-MM-DD')
 */
export function groupByDay(list, dayOf) {
  const groups = [];
  const index = new Map();
  for (const item of list) {
    const day = dayOf(item);
    let g = index.get(day);
    if (!g) { g = { day, items: [] }; index.set(day, g); groups.push(g); }
    g.items.push(item);
  }
  return groups;
}

/** Jumlahkan nilai per hari -> Map(day -> total). */
export function sumByDay(list, dayOf, valueOf) {
  const map = new Map();
  for (const item of list) {
    const day = dayOf(item);
    map.set(day, (map.get(day) || 0) + (Number(valueOf(item)) || 0));
  }
  return map;
}
