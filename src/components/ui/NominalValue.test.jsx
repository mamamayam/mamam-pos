import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { NominalValue } from './NominalInput';

const html = (props) => renderToString(<NominalValue {...props} />).replace(/<!-- -->/g, '');

describe('NominalValue — kursor kedip kolom nominal', () => {
  it('keypad tertutup: tanpa kursor', () => {
    expect(html({ digits: '12000' })).not.toContain('nominal-caret');
    expect(html({ digits: '' })).not.toContain('nominal-caret');
  });
  it('keypad terbuka dan terisi: kursor SETELAH angka', () => {
    const h = html({ digits: '12000', caret: true });
    expect(h).toContain('12.000');
    expect(h.indexOf('nominal-caret')).toBeGreaterThan(h.indexOf('12.000'));
  });
  it('keypad terbuka dan kosong: kursor SEBELUM placeholder', () => {
    const h = html({ digits: '', placeholder: 'Harga', caret: true });
    expect(h.indexOf('nominal-caret')).toBeLessThan(h.indexOf('Harga'));
  });
  it('akhiran (mis. %) tetap di depan kursor', () => {
    const h = html({ digits: '5', suffix: '%', caret: true });
    expect(h.indexOf('5%')).toBeLessThan(h.indexOf('nominal-caret'));
  });
  it('kursor tidak dibacakan pembaca layar', () => {
    expect(html({ digits: '1', caret: true })).toContain('aria-hidden="true"');
  });
  it('animasi kedip ada di CSS dan dimatikan untuk reduced-motion', () => {
    const css = readFileSync(new URL('../../index.css', import.meta.url), 'utf8');
    expect(css).toContain('@keyframes nominal-caret-blink');
    expect(css).toMatch(/prefers-reduced-motion[^}]*\{\s*\.nominal-caret \{ animation: none; \}/);
  });
});
