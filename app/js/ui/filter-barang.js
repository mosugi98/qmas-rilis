// Tiga menu dropdown (jenis, karat, gramasi) yang dipakai di Stok dan Audit Kehilangan.
import { h } from './dom.js';
import { formatGram } from '../util.js';

/**
 * @param {object[]} barang daftar barang sumber pilihan menu
 * @param {() => void} saat dipanggil setiap pilihan berubah
 * @returns {{node: HTMLElement, nilai: () => {jenis:string, kadar:string, beratMg:number}, cocok: (b:object) => boolean, aktif: () => number, reset: () => void}}
 */
export function filterBarang(barang, saat = () => {}) {
  const unik = (f) => [...new Set(barang.map(f))];
  const daftar = {
    jenis: unik((b) => b.jenis).sort(),
    kadar: unik((b) => b.kadar).sort((a, b) => parseFloat(a) - parseFloat(b) || (a < b ? -1 : 1)),
    beratMg: unik((b) => b.beratMg).sort((a, b) => a - b),
  };
  const menu = (kunci, label, semua, fmt) => {
    const el = h('select', { 'aria-label': label, onchange: saat }, h('option', { value: '' }, semua), ...daftar[kunci].map((v) => h('option', { value: String(v) }, fmt(v))));
    return el;
  };
  const sJenis = menu('jenis', 'Filter jenis', 'Semua jenis', (v) => v);
  const sKadar = menu('kadar', 'Filter karat', 'Semua karat', (v) => v);
  const sBerat = menu('beratMg', 'Filter gramasi', 'Semua gramasi', formatGram);
  const kolom = (judul, el) => h('label', { style: 'flex:1 1 30%;min-width:120px;display:flex;flex-direction:column;gap:4px' }, h('small', null, judul), el);
  const node = h('div', { class: 'baris', style: 'flex-wrap:wrap;align-items:flex-end' }, kolom('Jenis', sJenis), kolom('Karat', sKadar), kolom('Gramasi', sBerat));
  const nilai = () => ({ jenis: sJenis.value, kadar: sKadar.value, beratMg: sBerat.value ? Number(sBerat.value) : 0 });
  return {
    node,
    nilai,
    cocok: (b) => { const n = nilai(); return (!n.jenis || b.jenis === n.jenis) && (!n.kadar || b.kadar === n.kadar) && (!n.beratMg || b.beratMg === n.beratMg); },
    aktif: () => Object.values(nilai()).filter(Boolean).length,
    reset: () => { sJenis.value = ''; sKadar.value = ''; sBerat.value = ''; },
  };
}

/** Teks ringkas cakupan audit, mis. "Cincin · 22K · 1,05 g" atau "Semua barang". */
export function teksCakupan(c) {
  const bagian = c ? [c.jenis, c.kadar, c.beratMg ? formatGram(c.beratMg) : ''].filter(Boolean) : [];
  return bagian.length ? bagian.join(' · ') : 'Semua barang';
}
