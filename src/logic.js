'use strict';
// Logika bisnis murni (tanpa I/O) agar mudah diuji unit.

function calcTotal(items) {
  if (!Array.isArray(items) || items.length === 0) throw new Error('Keranjang kosong');
  return items.reduce((sum, it) => {
    if (!Number.isInteger(it.qty) || it.qty <= 0) throw new Error('Jumlah tidak valid');
    if (typeof it.price !== 'number' || it.price < 0) throw new Error('Harga tidak valid');
    return sum + it.price * it.qty;
  }, 0);
}

function reduceStock(stock, qty) {
  if (qty > stock) throw new Error('Stok tidak cukup');
  return stock - qty;
}

function calcChange(total, paid) {
  if (typeof paid !== 'number' || paid < total) throw new Error('Uang bayar kurang');
  return paid - total;
}

function movingAverage(series, window = 7) {
  if (!series.length) return 0;
  const s = series.slice(-window);
  return s.reduce((a, b) => a + b, 0) / s.length;
}

// Prediksi permintaan 7 hari ke depan (baseline rata-rata bergerak 7 hari).
function forecastWeek(series, window = 7) {
  return Math.round(movingAverage(series, window) * 7);
}

// Rekomendasi belanja ulang: kebutuhan 7 hari + stok pengaman - stok saat ini.
function recommendReorder({ stock, series, safetyDays = 2 }) {
  const avg = movingAverage(series);
  const forecast = Math.round(avg * 7);
  const target = forecast + Math.ceil(avg * safetyDays);
  const reorderQty = Math.max(0, target - stock);
  const daysLeft = avg > 0 ? +(stock / avg).toFixed(1) : null;
  return { forecast, reorderQty, daysLeft, atRisk: daysLeft !== null && daysLeft < 3 };
}

function mape(actual, predicted) {
  const pairs = actual.map((a, i) => [a, predicted[i]]).filter(([a]) => a !== 0);
  if (!pairs.length) return null;
  return pairs.reduce((s, [a, p]) => s + Math.abs((a - p) / a), 0) / pairs.length * 100;
}

// Ubah daftar penjualan menjadi deret harian [hari ke-(n-1) ... hari ini] untuk satu produk.
function dailySeries(sales, productId, days, now = new Date()) {
  const series = new Array(days).fill(0);
  const dayMs = 86400000;
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  for (const sale of sales) {
    const t = new Date(sale.createdAt).getTime();
    const idx = days - 1 - Math.floor((startOfToday - new Date(new Date(t).getFullYear(), new Date(t).getMonth(), new Date(t).getDate()).getTime()) / dayMs);
    if (idx < 0 || idx >= days) continue;
    for (const it of sale.items) if (it.productId === productId) series[idx] += it.qty;
  }
  return series;
}

module.exports = { calcTotal, reduceStock, calcChange, movingAverage, forecastWeek, recommendReorder, mape, dailySeries };
