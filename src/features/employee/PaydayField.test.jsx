import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import PaydayField from './PaydayField';

const render = (props) => renderToString(<PaydayField onChange={() => {}} {...props} />).replace(/<!-- -->/g, '');

describe('PaydayField', () => {
  it('bawaan Jumat: satu hari menyala dan keterangan periode Jumat–Kamis', () => {
    const html = render({ value: undefined });
    expect(html).toContain('Periode gaji: Jumat sampai Kamis. Dibayar tiap Jumat.');
    expect((html.match(/aria-pressed="true"/g) || []).length).toBe(1);
    expect(html).not.toContain('gajian-peralihan');
  });
  it('Rabu: keterangan Rabu–Selasa dan 7 tombol hari urut Senin dulu', () => {
    const html = render({ value: 3 });
    expect(html).toContain('Periode gaji: Rabu sampai Selasa. Dibayar tiap Rabu.');
    expect(html.indexOf('>Sen<')).toBeLessThan(html.indexOf('>Min<'));
    expect((html.match(/data-testid="gajian-\d"/g) || []).length).toBe(7);
  });
  it('Minggu (0) bisa dipilih', () => {
    expect(render({ value: 0 })).toContain('Periode gaji: Minggu sampai Sabtu');
  });
  it('karyawan lama yang diganti hari gajiannya: catatan minggu peralihan tampil', () => {
    expect(render({ value: 3, changed: true })).toContain('gajian-peralihan');
  });
});
