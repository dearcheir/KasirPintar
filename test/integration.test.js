'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/app');
const { Store } = require('../src/store');

let server, base;
test.before(async () => {
  server = createApp(new Store(null), { secret: 'test-secret' }).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => server.close());

const call = async (method, path, body, token) => {
  const res = await fetch(base + path, {
    method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
};
const register = async (email) => (await call('POST', '/api/auth/register', { name: 'Toko ' + email, email, password: 'password123' })).body.token;

test('IT-01 transaksi: API -> basis data, stok server berkurang', async () => {
  const t = await register('a@toko.id');
  const p = (await call('POST', '/api/products', { name: 'Kopi Susu', price: 15000, stock: 10 }, t)).body;
  const sale = await call('POST', '/api/sales', { items: [{ productId: p.id, qty: 3 }], payment: 'cash', paid: 50000 }, t);
  assert.equal(sale.status, 201);
  assert.equal(sale.body.total, 45000);
  assert.equal(sale.body.change, 5000);
  const list = (await call('GET', '/api/products', null, t)).body;
  assert.equal(list[0].stock, 7);
});

test('IT-02 stok tidak cukup: transaksi ditolak dan stok tidak berubah', async () => {
  const t = await register('b@toko.id');
  const p = (await call('POST', '/api/products', { name: 'Roti', price: 5000, stock: 2 }, t)).body;
  const r = await call('POST', '/api/sales', { items: [{ productId: p.id, qty: 5 }], payment: 'qris' }, t);
  assert.equal(r.status, 400);
  assert.equal((await call('GET', '/api/products', null, t)).body[0].stock, 2);
});

test('IT-03 harga dari klien diabaikan (server memakai harga produk)', async () => {
  const t = await register('c@toko.id');
  const p = (await call('POST', '/api/products', { name: 'Teh', price: 4000, stock: 10 }, t)).body;
  const r = await call('POST', '/api/sales', { items: [{ productId: p.id, qty: 1, price: 1 }], payment: 'qris' }, t);
  assert.equal(r.body.total, 4000);
});

test('IT-04 prediksi 7 hari tampil dari riwayat penjualan', async () => {
  const t = await register('d@toko.id');
  await call('POST', '/api/products', { name: 'Gula', price: 14000, stock: 3 }, t);
  assert.equal((await call('POST', '/api/dev/seed', null, t)).status, 200);
  const f = (await call('GET', '/api/forecast', null, t)).body;
  assert.equal(f.length, 1);
  assert.ok(f[0].forecast > 0);
  assert.ok(f[0].reorderQty > 0);
  const s = (await call('GET', '/api/reports/summary?days=7', null, t)).body;
  assert.ok(s.transactions > 0 && s.revenue > 0);
});

test('ST-03a keamanan: endpoint tanpa token dan token palsu ditolak', async () => {
  assert.equal((await call('GET', '/api/products')).status, 401);
  assert.equal((await call('GET', '/api/products', null, 'palsu.palsu')).status, 401);
});

test('ST-03b isolasi data antar-usaha: tidak bisa akses produk usaha lain', async () => {
  const t1 = await register('e1@toko.id'), t2 = await register('e2@toko.id');
  const p = (await call('POST', '/api/products', { name: 'Rahasia', price: 1000, stock: 5 }, t1)).body;
  assert.equal((await call('GET', '/api/products', null, t2)).body.length, 0);
  assert.equal((await call('PUT', `/api/products/${p.id}`, { price: 1 }, t2)).status, 404);
  assert.equal((await call('POST', '/api/sales', { items: [{ productId: p.id, qty: 1 }], payment: 'qris' }, t2)).status, 400);
});

test('ST-03c kontrol peran: kasir tidak boleh menambah produk', async () => {
  const owner = await register('f@toko.id');
  await call('POST', '/api/users', { name: 'Kasir', email: 'kasir@toko.id', password: 'password123' }, owner);
  const login = await call('POST', '/api/auth/login', { email: 'kasir@toko.id', password: 'password123' });
  assert.equal(login.status, 200);
  assert.equal((await call('POST', '/api/products', { name: 'X', price: 1, stock: 1 }, login.body.token)).status, 403);
});

test('ST-03d masukan berbahaya (injeksi) diperlakukan sebagai teks biasa', async () => {
  const t = await register('g@toko.id');
  const r = await call('POST', '/api/products', { name: "'; DROP TABLE products;--", price: 1000, stock: 1 }, t);
  assert.equal(r.status, 201);
  assert.equal((await call('GET', '/api/products', null, t)).body.length, 1);
});

test('ST-03e login: 5 kali gagal memicu pembatasan (429)', async () => {
  await register('h@toko.id');
  let last;
  for (let i = 0; i < 6; i++) last = await call('POST', '/api/auth/login', { email: 'h@toko.id', password: 'salahsalah' });
  assert.equal(last.status, 429);
});

test('ST-01 alur penuh: daftar, produk, transaksi, peringatan stok, laporan', async () => {
  const t = await register('i@toko.id');
  const p = (await call('POST', '/api/products', { name: 'Mie', price: 3500, stock: 6 }, t)).body;
  await call('POST', '/api/sales', { items: [{ productId: p.id, qty: 3 }], payment: 'cash', paid: 20000 }, t);
  assert.equal((await call('GET', '/api/stock/alerts?threshold=5', null, t)).body.length, 1);
  const s = (await call('GET', '/api/reports/summary', null, t)).body;
  assert.equal(s.revenue, 10500);
});
