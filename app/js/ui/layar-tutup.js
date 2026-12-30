// Tutup Buku harian: pindai label barang terjual. Sisanya otomatis dihitung Stok Etalase.
// Kehilangan barang diperiksa terpisah lewat Audit Kehilangan (layar-stok.js).

import { h, tombol, utama, kolomIsi, gagal, konfirmasi } from './dom.js';
import { ikon } from './ikon.js';
import { formatAngka, tglPanjang } from '../util.js';
import { bip, mulaiKamera } from '../scanner.js';
import { barisProduk, detailBarang } from './layar-stok.js';

export const BANTUAN = {
  tutup: ['Pindai label barang yang terjual hari ini.', 'Tekan Selesai tutup buku. Barang lain otomatis dihitung Stok Etalase.', 'Untuk memeriksa barang hilang, pakai Audit Kehilangan di Beranda.'],
  hasil: ['Dua angka di atas: barang terjual dan Stok Etalase.', 'Barang yang terjual tampil dengan kodenya.', 'Untuk memeriksa barang hilang, pakai Audit Kehilangan di Beranda.'],
};

export async function tutup(ctx) {
  const { q } = ctx;
  const node = h('div', { class: 'layar' });
  const sesi = await q.tutupBerjalan();
  return sesi ? berjalan(ctx, node) : mulai(ctx, node);
}

// ---------- belum ada sesi ----------
async function mulai(ctx, node) {
  const { q } = ctx;
  const hari = q.hariIni();
  const tgl = h('input', { type: 'date', value: hari, max: hari, 'aria-label': 'Tanggal tutup buku' });
  const riwayat = (await q.daftarHitungan()).filter((x) => x.jenis === 'tutup').slice(0, 10);
  node.append(
    h('p', null, 'Pindai label barang yang terjual. Semua barang lain otomatis dihitung sebagai Stok Etalase.'),
    kolomIsi('Tanggal tutup buku', tgl, 'Ubah hanya bila Anda lupa tutup buku di hari sebelumnya.'),
    utama([ikon('cek', 24), 'Mulai tutup buku'], async () => {
      try { await q.mulaiTutup(tgl.value || hari); ctx.segarkan(); } catch (e) { gagal(e.message); }
    }));
  if (riwayat.length) {
    node.append(h('h2', null, 'Tutup buku sebelumnya'), h('ul', { class: 'daftar' }, riwayat.map((x) => h('li', { class: 'klik', onclick: () => ctx.nav('/hasil-tutup/' + x.id) },
      h('span', null, tglPanjang(x.tanggal)),
      h('span', { class: 'chip ok' }, `${(x.hasil.terjual || []).length} terjual`)))));
  }
  ctx.saatScan = (kode) => ctx.nav('/barang/' + encodeURIComponent(kode));
  return { judul: 'Tutup Buku', node, bantuan: BANTUAN.tutup };
}

// ---------- sesi berjalan ----------
async function berjalan(ctx, node) {
  const { q } = ctx;
  let tutupKamera = null;
  let semua = new Map();
  const hitungEl = h('div', { class: 'ringkas' });
  const pesanEl = h('div', { class: 'pindaian', 'aria-live': 'polite' }, ikon('cari'), 'Scan label barang yang terjual.');
  const usulEl = h('div', { class: 'kombo' });
  const kameraBox = h('div');
  const dTerjual = h('ul', { class: 'daftar' });
  const dAsing = h('ul', { class: 'daftar' });
  const sTerjual = h('summary');
  const sAsing = h('summary');
  const detAsing = h('details', null, sAsing, h('div', { class: 'isi' }, dAsing));

  const sel = (judul, n) => h('div', null, h('div', { class: 'lbl' }, judul), h('b', null, formatAngka(n)));

  async function segarkan() {
    const [cur, r] = await Promise.all([q.tutupBerjalan(), q.ringkasTutup()]);
    semua = new Map((await q.barangSemua()).map((b) => [b.kode, b]));
    hitungEl.replaceChildren(sel('Terjual', cur.terjual.length), sel('Stok Etalase', r.etalase.length));
    sTerjual.textContent = `Label terjual (${cur.terjual.length})`;
    sAsing.textContent = `Perlu diperiksa (${cur.asing.length})`;
    detAsing.hidden = !cur.asing.length;
    const lepas = (kode) => tombol([ikon('silang', 18)], async () => { await q.lepasTutup(kode); await segarkan(); }, 'abu kecil', { 'aria-label': `Hapus pindaian ${kode}` });
    dTerjual.replaceChildren(...[...cur.terjual].reverse().slice(0, 100).map((kode) => {
      const b = semua.get(kode);
      return barisProduk(kode, b, lepas(kode));
    }), !cur.terjual.length ? h('li', null, 'Belum ada label terjual yang dipindai.') : null);
    dAsing.replaceChildren(...cur.asing.map((a) => barisProduk(a.kode, semua.get(a.kode),
      h('span', { class: 'chip merah' }, a.kategori === 'tidak dikenal' ? 'tidak dikenal' : `tercatat ${a.kategori}`), lepas(a.kode))));
  }

  async function pindai(kodeMentah) {
    try {
      const r = await q.pindaiTutup(kodeMentah);
      const kode = r.kode;
      bip(r.hasil === 'baru' ? 'ok' : r.hasil === 'sudah' ? 'sudah' : 'asing');
      usulEl.replaceChildren();
      if (r.hasil === 'baru') {
        pesanEl.replaceChildren(ikon('centang'), `${kode} · ${detailBarang(r.barang)}`);
      } else if (r.hasil === 'sudah') {
        pesanEl.replaceChildren(ikon('riwayat'), `Sudah dipindai: ${kode}`);
      } else if (r.kategori === 'terjual') {
        pesanEl.replaceChildren(ikon('awas'), `${kode} sudah tercatat terjual sebelumnya. Tidak dihitung lagi.`);
      } else if (r.kategori === 'hilang') {
        pesanEl.replaceChildren(ikon('awas'), `${kode} tercatat HILANG tetapi labelnya ada di tangan Anda.`);
        usulEl.append(tombol('Tandai ada kembali', async () => {
          try { await q.kembalikanHilang(kode); ctx.catatPerubahan(); await pindai(kode); } catch (e) { gagal(e.message); }
        }, 'kecil'));
      } else {
        pesanEl.replaceChildren(ikon('silang'), `${kode} tidak dikenal.${r.mirip.length ? ' Mungkin salah baca. Maksud Anda:' : ''}`);
        for (const m of r.mirip) {
          usulEl.append(tombol([ikon('centang', 18), m], async () => { await q.lepasTutup(kode); await pindai(m); }, 'kecil'));
        }
      }
      await segarkan();
    } catch (e) { gagal(e.message); }
  }

  const btnKamera = tombol([ikon('kamera'), 'Scan dengan kamera'], async () => {
    if (tutupKamera) { tutupKamera(); tutupKamera = null; kameraBox.replaceChildren(); btnKamera.replaceChildren(ikon('kamera'), 'Scan dengan kamera'); return; }
    const v = h('video', { class: 'kamera', muted: true });
    kameraBox.replaceChildren(v);
    try { ctx.sibuk(true); tutupKamera = await mulaiKamera(v, (k) => pindai(k)); btnKamera.replaceChildren(ikon('silang'), 'Matikan kamera'); } catch (e) { kameraBox.replaceChildren(); gagal('Kamera tidak bisa dipakai: ' + e.message); } finally { ctx.sibuk(false); }
  }, 'abu');

  // Ketik kode bila label rusak atau tidak ada scanner.
  const kodeInput = h('input', { type: 'text', placeholder: 'Ketik kode barang', autocomplete: 'off', autocapitalize: 'characters', 'aria-label': 'Ketik kode barang' });
  const kirimKode = async () => { const k = kodeInput.value.trim(); if (!k) return; kodeInput.value = ''; await pindai(k); kodeInput.focus(); };
  kodeInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); kirimKode(); } });
  const kolomKode = h('div', { class: 'baris' }, kodeInput, tombol('Tambah', kirimKode, 'abu'));

  const hentikanKamera = () => { tutupKamera?.(); tutupKamera = null; };
  ctx.saatTutup = hentikanKamera;

  async function tampilPindai() {
    const cur = await q.tutupBerjalan();
    ctx.saatScan = (k) => pindai(k);
    node.replaceChildren(
      cur.tanggal !== q.hariIni() ? h('p', { class: 'pesan' }, `Tutup buku untuk tanggal ${tglPanjang(cur.tanggal)}.`) : null,
      hitungEl, pesanEl, usulEl, kolomKode, btnKamera, kameraBox,
      utama([ikon('centang'), 'Selesai tutup buku'], async () => {
        hentikanKamera(); kameraBox.replaceChildren();
        const r = await q.ringkasTutup();
        if (!r.terjual.length && !(await konfirmasi('Belum ada label terjual yang dipindai. Selesaikan tutup buku tanpa penjualan?', { ya: 'Ya, selesaikan' }))) return;
        try { const s = await q.selesaiTutup(); ctx.catatPerubahan(); ctx.nav('/hasil-tutup/' + s.id); } catch (e) { gagal(e.message); }
      }),
      h('details', null, sTerjual, h('div', { class: 'isi' }, dTerjual)),
      detAsing,
      tombol('Batalkan tutup buku', async () => {
        if (await konfirmasi('Batalkan tutup buku ini? Semua hasil pindaian dibuang. Penjualan belum tercatat.', { ya: 'Ya, batalkan' })) { hentikanKamera(); await q.batalTutup(); ctx.segarkan(); }
      }, 'abu'));
    await segarkan();
  }

  await tampilPindai();
  return { judul: 'Tutup Buku', node, bantuan: BANTUAN.tutup };
}

// ---------- hasil ----------
export async function hasilTutup(ctx, id) {
  const { q } = ctx;
  const node = h('div', { class: 'layar' });
  const hit = (await q.daftarHitungan()).find((x) => x.id === id && x.jenis === 'tutup');
  if (!hit) { node.append(h('p', null, 'Tutup buku tidak ditemukan.')); return { judul: 'Hasil Tutup Buku', node, bantuan: BANTUAN.hasil }; }
  const hs = hit.hasil;
  // Tutup buku lama menyimpan jumlah etalase (ditemukan) dan daftar hilang; yang baru menyimpan stokEtalase.
  const stokEtalase = hs.stokEtalase ?? (hs.ditemukan || []).length;
  const peta = new Map((await q.barangSemua()).map((b) => [b.kode, b]));
  const nota = (await q.riwayatPenjualan(hit.tanggal)).filter((n) => n.tutup === hit.id);
  const batal = new Map(nota.flatMap((n) => n.baris.map((l) => [l.kode, n.batal])));
  const sel = (judul, n) => h('div', null, h('div', { class: 'lbl' }, judul), h('b', null, formatAngka(n)));

  node.append(
    h('p', { class: 'kalimat' }, `Tutup buku ${tglPanjang(hit.tanggal)}`),
    h('div', { class: 'ringkas', role: 'group', 'aria-label': 'Ringkasan tutup buku' }, sel('Terjual', hs.terjual.length), sel('Stok Etalase', stokEtalase)),
    h('div', { class: 'pesan' }, ikon('centang'), 'Tutup buku selesai. Barang yang tidak terjual dihitung sebagai Stok Etalase.'));

  if (hs.hilang?.length) { // hanya tutup buku lama
    node.append(h('h2', null, `Belum dipindai pada tutup buku lama (${hs.hilang.length})`),
      h('p', null, 'Catatan lama. Untuk memeriksa kehilangan, pakai Audit Kehilangan di Beranda.'),
      h('details', null, h('summary', null, 'Lihat daftar'), h('div', { class: 'isi' }, h('ul', { class: 'daftar' }, hs.hilang.map((kode) => {
        const b = peta.get(kode);
        return barisProduk(kode, b, b && b.status !== 'ada' ? h('span', { class: 'chip merah' }, b.status) : null);
      })))));
  }
  if (hs.terjual.length) {
    node.append(h('h2', null, `Terjual (${hs.terjual.length})`),
      h('details', null, h('summary', null, 'Lihat barang terjual'), h('div', { class: 'isi' }, h('ul', { class: 'daftar' }, hs.terjual.map((kode) => {
        return barisProduk(kode, peta.get(kode), batal.get(kode) ? h('span', { class: 'chip merah' }, 'dibatalkan') : null);
      })))));
  }
  if (hs.asing?.length) {
    node.append(h('h2', null, `Perlu diperiksa (${hs.asing.length})`),
      h('p', null, 'Kode ini dipindai tetapi tidak dihitung. Sering karena kamera atau scanner salah membaca satu karakter. Cocokkan dengan tulisan di labelnya.'),
      h('ul', { class: 'daftar' }, hs.asing.map((a) => h('li', null, h('div', { style: 'min-width:0' }, h('div', { class: 'kode' }, a.kode),
        h('small', null, a.kategori === 'tidak dikenal' ? 'Tidak dikenal' : `Tercatat ${a.kategori}`))))));
  }
  node.append(h('small', null, 'Hasil ini dibekukan saat tutup buku selesai.'));
  return { judul: 'Hasil Tutup Buku', node, bantuan: BANTUAN.hasil };
}
