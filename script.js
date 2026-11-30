/**
 * StudiKas – script.js
 * Dashboard pengeluaran mahasiswa Indonesia
 * Membaca data.json via fetch(), mengelola filter, KPI,
 * 8 visualisasi Chart.js, tabel top 10, dan insight otomatis.
 */

// ============================================================
// KONSTANTA & KONFIGURASI
// ============================================================

/** Anggaran bulanan tetap per bulan (Rupiah) */
const ANGGARAN_BULANAN = 2_500_000;

/** Palet warna kategori – konsisten di semua chart */
const KATEGORI_COLORS = {
  'Makanan':        '#10B981',
  'Transportasi':   '#3B82F6',
  'Kos & Utilitas': '#F59E0B',
  'Pendidikan':     '#8B5CF6',
  'Hiburan':        '#EC4899',
  'Belanja':        '#F97316',
  'Kesehatan':      '#06B6D4',
};

/** Urutan hari dalam seminggu (Minggu = 0) */
const HARI_LABELS = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', "Jum'at", 'Sabtu'];

/** Peta nama bulan Indonesia */
const BULAN_NAMA = {
  '2026-01': 'Januari 2026',
  '2026-02': 'Februari 2026',
  '2026-03': 'Maret 2026',
};

// ============================================================
// UTILITAS
// ============================================================

/**
 * Format angka ke format Rupiah Indonesia.
 * @param {number} val
 * @returns {string}
 */
const formatRupiah = (val) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(val);

/**
 * Format angka biasa (tanpa simbol mata uang) ke id-ID.
 * @param {number} val
 * @returns {string}
 */
const formatAngka = (val) =>
  new Intl.NumberFormat('id-ID').format(val);

/**
 * Ambil prefix bulan dari string tanggal (YYYY-MM-DD → YYYY-MM).
 * @param {string} tanggal
 * @returns {string}
 */
const getBulan = (tanggal) => tanggal.substring(0, 7);

/**
 * Kembalikan nama kelas badge CSS berdasarkan kategori.
 * @param {string} kategori
 * @returns {string}
 */
const badgeClass = (kategori) => {
  const map = {
    'Makanan':        'badge-makanan',
    'Transportasi':   'badge-transportasi',
    'Kos & Utilitas': 'badge-kos',
    'Pendidikan':     'badge-pendidikan',
    'Hiburan':        'badge-hiburan',
    'Belanja':        'badge-belanja',
    'Kesehatan':      'badge-kesehatan',
  };
  return map[kategori] || '';
};

// ============================================================
// STATE APLIKASI
// ============================================================

/** Semua data dari data.json */
let allData = [];

/** Objek instance Chart.js; disimpan agar bisa di-destroy saat update */
const charts = {};

// ============================================================
// FETCH DATA
// ============================================================

/**
 * Ambil data dari data.json dan inisialisasi dashboard.
 */
async function fetchData() {
  try {
    const res = await fetch('data.json');
    if (!res.ok) throw new Error(`HTTP error: ${res.status}`);
    allData = await res.json();

    // Tampilkan waktu terakhir diperbarui di header
    const el = document.getElementById('last-updated');
    if (el) {
      el.textContent = `Data: ${allData.length} transaksi · ${new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}`;
      el.classList.remove('hidden');
    }

    // Render awal dengan semua data
    renderAll();
  } catch (err) {
    console.error('Gagal memuat data.json:', err);
    document.querySelector('main').insertAdjacentHTML('afterbegin',
      `<div class="bg-red-50 border border-red-200 text-red-700 rounded-2xl p-5 text-sm">
        ⚠️ Gagal memuat data: <strong>${err.message}</strong>. Pastikan file data.json ada dan server berjalan.
      </div>`
    );
  }
}

// ============================================================
// FILTER
// ============================================================

/**
 * Baca nilai filter aktif dari DOM dan kembalikan sebagai objek.
 * @returns {{ bulan: string, kategori: string, metode: string }}
 */
function getFilters() {
  return {
    bulan:    document.getElementById('filter-bulan').value,
    kategori: document.getElementById('filter-kategori').value,
    metode:   document.getElementById('filter-metode').value,
  };
}

/**
 * Terapkan filter ke allData dan kembalikan array yang sudah disaring.
 * @returns {Array}
 */
function getFilteredData() {
  const { bulan, kategori, metode } = getFilters();
  return allData.filter((tx) => {
    if (bulan    !== 'all' && getBulan(tx.tanggal)  !== bulan)    return false;
    if (kategori !== 'all' && tx.kategori           !== kategori) return false;
    if (metode   !== 'all' && tx.metode_pembayaran  !== metode)   return false;
    return true;
  });
}

// ============================================================
// KPI CARDS
// ============================================================

/**
 * Hitung dan render 4 KPI card berdasarkan data terfilter.
 * @param {Array} data
 */
function renderKPI(data) {
  const { bulan } = getFilters();

  // Total pengeluaran
  const total = data.reduce((s, tx) => s + tx.nominal, 0);
  document.getElementById('kpi-total').textContent = formatRupiah(total);

  // Jumlah transaksi
  document.getElementById('kpi-count').textContent = formatAngka(data.length);

  // Rata-rata per hari: hitung berapa hari unik ada transaksi
  const hariUnik = new Set(data.map((tx) => tx.tanggal)).size;
  const avgDay = hariUnik > 0 ? Math.round(total / hariUnik) : 0;
  document.getElementById('kpi-avg-day').textContent = formatRupiah(avgDay);

  // Sisa anggaran: hanya relevan jika filter bulan tunggal
  const sisakEl  = document.getElementById('kpi-sisa');
  const labelEl  = document.getElementById('kpi-budget-label');
  if (bulan !== 'all') {
    const sisa = ANGGARAN_BULANAN - total;
    sisakEl.textContent = formatRupiah(Math.max(sisa, 0));
    sisakEl.className = `text-2xl font-bold ${sisa < 0 ? 'text-red-500' : 'text-accent'}`;
    labelEl.textContent = sisa < 0
      ? `⚠️ Melebihi anggaran ${formatRupiah(Math.abs(sisa))}`
      : `dari anggaran ${formatRupiah(ANGGARAN_BULANAN)}`;
  } else {
    // Hitung sisa rata-rata per bulan
    const bulanUnik = new Set(data.map((tx) => getBulan(tx.tanggal))).size || 1;
    const rataTotal = total / bulanUnik;
    const sisa = ANGGARAN_BULANAN - rataTotal;
    sisakEl.textContent = formatRupiah(Math.max(sisa, 0));
    sisakEl.className = `text-2xl font-bold ${sisa < 0 ? 'text-red-500' : 'text-accent'}`;
    labelEl.textContent = `rata-rata sisa/bulan (${bulanUnik} bulan)`;
  }
}

// ============================================================
// INSIGHT OTOMATIS
// ============================================================

/**
 * Hitung insight otomatis dan tampilkan di kotak insight.
 * @param {Array} data
 */
function renderInsight(data) {
  const box  = document.getElementById('insight-box');
  const list = document.getElementById('insight-list');
  list.innerHTML = '';

  if (data.length === 0) { box.classList.add('hidden'); return; }

  const insights = [];

  // 1. Kategori dengan pengeluaran terbesar
  const byKategori = {};
  data.forEach((tx) => {
    byKategori[tx.kategori] = (byKategori[tx.kategori] || 0) + tx.nominal;
  });
  const topKat = Object.entries(byKategori).sort((a, b) => b[1] - a[1])[0];
  if (topKat) {
    insights.push(`💰 Pengeluaran terbesar ada di kategori <strong>${topKat[0]}</strong> sebesar <strong>${formatRupiah(topKat[1])}</strong>.`);
  }

  // 2. Hari paling boros (nama hari Indonesia)
  const byHari = Array(7).fill(0);
  data.forEach((tx) => {
    const dow = new Date(tx.tanggal + 'T00:00:00').getDay();
    byHari[dow] += tx.nominal;
  });
  const maxHari = byHari.indexOf(Math.max(...byHari));
  insights.push(`📅 Hari paling boros adalah <strong>${HARI_LABELS[maxHari]}</strong> dengan total <strong>${formatRupiah(byHari[maxHari])}</strong>.`);

  // 3. Peringatan jika pengeluaran bulan terpilih melebihi 80% anggaran
  const { bulan } = getFilters();
  if (bulan !== 'all') {
    const total = data.reduce((s, tx) => s + tx.nominal, 0);
    const persen = (total / ANGGARAN_BULANAN) * 100;
    if (persen >= 100) {
      insights.push(`🚨 <strong>Peringatan:</strong> Pengeluaran bulan ini telah <strong>melebihi anggaran</strong> (${persen.toFixed(1)}% dari Rp2.500.000)!`);
    } else if (persen >= 80) {
      insights.push(`⚠️ <strong>Peringatan:</strong> Pengeluaran bulan ini sudah mencapai <strong>${persen.toFixed(1)}%</strong> dari anggaran — hemat lebih lagi!`);
    }
  } else {
    // Cek setiap bulan
    ['2026-01', '2026-02', '2026-03'].forEach((bln) => {
      const totalBln = data.filter((tx) => getBulan(tx.tanggal) === bln).reduce((s, tx) => s + tx.nominal, 0);
      const persen = (totalBln / ANGGARAN_BULANAN) * 100;
      if (persen >= 80) {
        insights.push(`⚠️ <strong>${BULAN_NAMA[bln]}:</strong> Pengeluaran mencapai <strong>${persen.toFixed(1)}%</strong> dari anggaran (${formatRupiah(totalBln)}).`);
      }
    });
  }

  if (insights.length === 0) { box.classList.add('hidden'); return; }

  insights.forEach((txt) => {
    const li = document.createElement('li');
    li.innerHTML = txt;
    list.appendChild(li);
  });
  box.classList.remove('hidden');
}

// ============================================================
// HELPERS CHART.JS
// ============================================================

/**
 * Hancurkan chart lama (jika ada) dan buat baru.
 * @param {string} id  - key di objek charts
 * @param {string} canvasId - id elemen canvas
 * @param {string} type
 * @param {object} data
 * @param {object} options
 */
function createOrUpdateChart(id, canvasId, type, data, options) {
  if (charts[id]) {
    charts[id].destroy();
  }
  const ctx = document.getElementById(canvasId).getContext('2d');
  charts[id] = new Chart(ctx, { type, data, options });
}

/** Opsi umum tooltip Rupiah */
const tooltipRupiah = {
  plugins: {
    tooltip: {
      callbacks: {
        label: (ctx) => ' ' + formatRupiah(ctx.parsed.y ?? ctx.parsed ?? ctx.raw),
      },
    },
    legend: { labels: { font: { size: 11 } } },
  },
};

/** Opsi skala Y dengan format Rupiah */
const scaleYRupiah = {
  scales: {
    y: {
      ticks: {
        callback: (v) => 'Rp ' + formatAngka(v),
        font: { size: 10 },
      },
      grid: { color: '#f1f5f9' },
    },
    x: {
      ticks: { font: { size: 10 } },
      grid: { display: false },
    },
  },
};

// ============================================================
// CHART 1: TREN PENGELUARAN HARIAN (Line)
// ============================================================

function renderChartDailyTrend(data) {
  // Agregasi per tanggal
  const byDate = {};
  data.forEach((tx) => {
    byDate[tx.tanggal] = (byDate[tx.tanggal] || 0) + tx.nominal;
  });
  const sorted = Object.entries(byDate).sort((a, b) => a[0].localeCompare(b[0]));
  const labels = sorted.map(([d]) => {
    const dt = new Date(d + 'T00:00:00');
    return `${dt.getDate()}/${dt.getMonth() + 1}`;
  });
  const values = sorted.map(([, v]) => v);

  createOrUpdateChart('dailyTrend', 'chart-daily-trend', 'line', {
    labels,
    datasets: [{
      label: 'Pengeluaran Harian',
      data: values,
      borderColor: '#1D4ED8',
      backgroundColor: 'rgba(29,78,216,0.08)',
      fill: true,
      tension: 0.4,
      pointRadius: 3,
      pointHoverRadius: 6,
      borderWidth: 2,
    }],
  }, {
    responsive: true,
    maintainAspectRatio: false,
    ...tooltipRupiah,
    scales: {
      y: {
        ticks: { callback: (v) => 'Rp ' + formatAngka(v), font: { size: 10 } },
        grid: { color: '#f1f5f9' },
      },
      x: { ticks: { font: { size: 9 }, maxRotation: 45 }, grid: { display: false } },
    },
  });
}

// ============================================================
// CHART 2: PENGELUARAN PER KATEGORI (Doughnut)
// ============================================================

function renderChartCategoryDoughnut(data) {
  const byKat = {};
  data.forEach((tx) => { byKat[tx.kategori] = (byKat[tx.kategori] || 0) + tx.nominal; });
  const labels  = Object.keys(byKat);
  const values  = Object.values(byKat);
  const colors  = labels.map((k) => KATEGORI_COLORS[k] || '#94a3b8');

  createOrUpdateChart('catDoughnut', 'chart-category-doughnut', 'doughnut', {
    labels,
    datasets: [{
      data: values,
      backgroundColor: colors,
      borderWidth: 2,
      borderColor: '#fff',
      hoverOffset: 8,
    }],
  }, {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      tooltip: {
        callbacks: {
          label: (ctx) => ` ${ctx.label}: ${formatRupiah(ctx.raw)}`,
        },
      },
      legend: {
        position: 'right',
        labels: { font: { size: 10 }, boxWidth: 12, padding: 8 },
      },
    },
    cutout: '62%',
  });
}

// ============================================================
// CHART 3: PENGELUARAN PER METODE PEMBAYARAN (Bar)
// ============================================================

function renderChartPaymentBar(data) {
  const byMetode = {};
  data.forEach((tx) => { byMetode[tx.metode_pembayaran] = (byMetode[tx.metode_pembayaran] || 0) + tx.nominal; });
  const labels = Object.keys(byMetode);
  const values = Object.values(byMetode);
  const colors = ['#1D4ED8', '#10B981', '#F59E0B', '#8B5CF6'];

  createOrUpdateChart('paymentBar', 'chart-payment-bar', 'bar', {
    labels,
    datasets: [{
      label: 'Total Pengeluaran',
      data: values,
      backgroundColor: colors.slice(0, labels.length),
      borderRadius: 6,
      borderSkipped: false,
    }],
  }, {
    responsive: true,
    maintainAspectRatio: false,
    ...tooltipRupiah,
    ...scaleYRupiah,
    plugins: { ...tooltipRupiah.plugins, legend: { display: false } },
  });
}

// ============================================================
// CHART 4: PENGELUARAN PER HARI DALAM SEMINGGU (Bar)
// ============================================================

function renderChartWeekdayBar(data) {
  const byHari = Array(7).fill(0);
  data.forEach((tx) => {
    const dow = new Date(tx.tanggal + 'T00:00:00').getDay();
    byHari[dow] += tx.nominal;
  });

  createOrUpdateChart('weekdayBar', 'chart-weekday-bar', 'bar', {
    labels: HARI_LABELS,
    datasets: [{
      label: 'Total Pengeluaran',
      data: byHari,
      backgroundColor: byHari.map((v) => v === Math.max(...byHari) ? '#F59E0B' : '#93c5fd'),
      borderRadius: 6,
      borderSkipped: false,
    }],
  }, {
    responsive: true,
    maintainAspectRatio: false,
    ...tooltipRupiah,
    ...scaleYRupiah,
    plugins: { ...tooltipRupiah.plugins, legend: { display: false } },
  });
}

// ============================================================
// CHART 5: PENGELUARAN BULANAN VS ANGGARAN (Bar + garis anggaran)
// ============================================================

function renderChartMonthlyBudget(data) {
  const months = ['2026-01', '2026-02', '2026-03'];
  const totals = months.map((m) =>
    data.filter((tx) => getBulan(tx.tanggal) === m).reduce((s, tx) => s + tx.nominal, 0)
  );
  const labels = months.map((m) => BULAN_NAMA[m]);

  createOrUpdateChart('monthlyBudget', 'chart-monthly-budget', 'bar', {
    labels,
    datasets: [
      {
        label: 'Pengeluaran',
        data: totals,
        backgroundColor: totals.map((v) => v > ANGGARAN_BULANAN ? '#EF4444' : '#1D4ED8'),
        borderRadius: 6,
        borderSkipped: false,
        order: 2,
      },
      {
        label: 'Anggaran',
        data: Array(3).fill(ANGGARAN_BULANAN),
        type: 'line',
        borderColor: '#F59E0B',
        borderWidth: 2,
        borderDash: [6, 3],
        pointRadius: 0,
        fill: false,
        order: 1,
      },
    ],
  }, {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      tooltip: {
        callbacks: {
          label: (ctx) => ` ${ctx.dataset.label}: ${formatRupiah(ctx.raw)}`,
        },
      },
      legend: { labels: { font: { size: 11 } } },
    },
    scales: {
      y: {
        ticks: { callback: (v) => 'Rp ' + formatAngka(v), font: { size: 10 } },
        grid: { color: '#f1f5f9' },
      },
      x: { ticks: { font: { size: 11 } }, grid: { display: false } },
    },
  });
}

// ============================================================
// CHART 6: RATA-RATA NOMINAL PER KATEGORI (Horizontal Bar)
// ============================================================

function renderChartAvgCategory(data) {
  const sumKat   = {};
  const countKat = {};
  data.forEach((tx) => {
    sumKat[tx.kategori]   = (sumKat[tx.kategori]   || 0) + tx.nominal;
    countKat[tx.kategori] = (countKat[tx.kategori] || 0) + 1;
  });
  const labels = Object.keys(sumKat).sort((a, b) => sumKat[b] / countKat[b] - sumKat[a] / countKat[a]);
  const values = labels.map((k) => Math.round(sumKat[k] / countKat[k]));
  const colors = labels.map((k) => KATEGORI_COLORS[k] || '#94a3b8');

  createOrUpdateChart('avgCategory', 'chart-avg-category', 'bar', {
    labels,
    datasets: [{
      label: 'Rata-rata Nominal',
      data: values,
      backgroundColor: colors,
      borderRadius: 4,
      borderSkipped: false,
    }],
  }, {
    indexAxis: 'y',
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      tooltip: {
        callbacks: {
          label: (ctx) => ' ' + formatRupiah(ctx.parsed.x),
        },
      },
      legend: { display: false },
    },
    scales: {
      x: {
        ticks: { callback: (v) => 'Rp ' + formatAngka(v), font: { size: 9 } },
        grid: { color: '#f1f5f9' },
      },
      y: { ticks: { font: { size: 10 } }, grid: { display: false } },
    },
  });
}

// ============================================================
// CHART 7: JUMLAH TRANSAKSI PER KATEGORI (Polar Area)
// ============================================================

function renderChartTxPolar(data) {
  const countKat = {};
  data.forEach((tx) => { countKat[tx.kategori] = (countKat[tx.kategori] || 0) + 1; });
  const labels = Object.keys(countKat);
  const values = Object.values(countKat);
  const colors = labels.map((k) => KATEGORI_COLORS[k] || '#94a3b8');

  createOrUpdateChart('txPolar', 'chart-tx-polar', 'polarArea', {
    labels,
    datasets: [{
      data: values,
      backgroundColor: colors.map((c) => c + 'cc'), // sedikit transparan
      borderColor: colors,
      borderWidth: 1,
    }],
  }, {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      tooltip: {
        callbacks: {
          label: (ctx) => ` ${ctx.label}: ${ctx.raw} transaksi`,
        },
      },
      legend: { position: 'right', labels: { font: { size: 10 }, boxWidth: 12, padding: 8 } },
    },
    scales: {
      r: { ticks: { font: { size: 9 }, backdropColor: 'transparent' } },
    },
  });
}

// ============================================================
// TABEL: 10 TRANSAKSI TERBESAR
// ============================================================

function renderTableTop10(data) {
  const tbody = document.getElementById('table-top10');
  tbody.innerHTML = '';

  const top10 = [...data].sort((a, b) => b.nominal - a.nominal).slice(0, 10);

  if (top10.length === 0) {
    tbody.innerHTML = '<tr><td colspan="4" class="py-6 text-center text-slate-400 text-sm">Tidak ada data</td></tr>';
    return;
  }

  top10.forEach((tx) => {
    const dt   = new Date(tx.tanggal + 'T00:00:00');
    const tgl  = dt.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' });
    const tr   = document.createElement('tr');
    tr.innerHTML = `
      <td class="py-2 pr-3 text-xs text-slate-500 whitespace-nowrap">${tgl}</td>
      <td class="py-2 pr-3 text-sm text-slate-700">${tx.deskripsi}</td>
      <td class="py-2 pr-3"><span class="badge ${badgeClass(tx.kategori)}">${tx.kategori}</span></td>
      <td class="py-2 text-right font-semibold text-sm text-slate-800 whitespace-nowrap">${formatRupiah(tx.nominal)}</td>
    `;
    tbody.appendChild(tr);
  });
}

// ============================================================
// RENDER SEMUA
// ============================================================

/**
 * Jalankan semua render (KPI, insight, semua chart, tabel)
 * dengan data yang sudah difilter.
 */
function renderAll() {
  const data = getFilteredData();

  // KPI
  renderKPI(data);

  // Insight otomatis
  renderInsight(data);

  // 8 Visualisasi
  renderChartDailyTrend(data);
  renderChartCategoryDoughnut(data);
  renderChartPaymentBar(data);
  renderChartWeekdayBar(data);
  renderChartMonthlyBudget(data);   // Selalu tampilkan 3 bulan, data terfilter
  renderChartAvgCategory(data);
  renderChartTxPolar(data);

  // Tabel
  renderTableTop10(data);
}

// ============================================================
// EVENT LISTENERS – FILTER
// ============================================================

/** Daftarkan listener pada semua select filter */
function initFilters() {
  ['filter-bulan', 'filter-kategori', 'filter-metode'].forEach((id) => {
    document.getElementById(id).addEventListener('change', renderAll);
  });

  // Tombol Reset Filter
  document.getElementById('btn-reset').addEventListener('click', () => {
    document.getElementById('filter-bulan').value    = 'all';
    document.getElementById('filter-kategori').value = 'all';
    document.getElementById('filter-metode').value   = 'all';
    renderAll();
  });
}

// ============================================================
// ENTRY POINT
// ============================================================

document.addEventListener('DOMContentLoaded', () => {
  initFilters();
  fetchData();
});
