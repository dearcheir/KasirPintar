'use strict';
const express = require('express');
const path = require('path');
const { hashPassword, verifyPassword, signToken, verifyToken } = require('./auth');
const L = require('./logic');

function createApp(store, { secret = process.env.JWT_SECRET || 'dev-secret-ganti-di-produksi' } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));
  app.use((req, res, next) => {
    res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer' });
    next();
  });
  app.use(express.static(path.join(__dirname, '..', 'public')));

  const d = store.data;
  const fails = new Map(); // pembatas percobaan login: email -> {n, until}

  const auth = (req, res, next) => {
    const h = req.get('authorization') || '';
    const payload = verifyToken(h.startsWith('Bearer ') ? h.slice(7) : '', secret);
    if (!payload) return res.status(401).json({ error: 'Belum login atau sesi berakhir' });
    const user = d.users.find((u) => u.id === payload.uid);
    if (!user) return res.status(401).json({ error: 'Pengguna tidak ditemukan' });
    req.user = user;
    req.tenant = user.ownerId; // isolasi data antar-usaha
    next();
  };
  const ownerOnly = (req, res, next) =>
    req.user.role === 'owner' ? next() : res.status(403).json({ error: 'Hanya pemilik usaha yang boleh' });

  const pub = (u) => ({ id: u.id, name: u.name, email: u.email, role: u.role });
  const mine = (arr, req) => arr.filter((x) => x.ownerId === req.tenant);

  // ---------- Autentikasi ----------
  app.post('/api/auth/register', (req, res) => {
    const { name, email, password } = req.body || {};
    if (!name || !email || !/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({ error: 'Nama dan email valid wajib diisi' });
    if (typeof password !== 'string' || password.length < 8) return res.status(400).json({ error: 'Kata sandi minimal 8 karakter' });
    if (d.users.some((u) => u.email === email.toLowerCase())) return res.status(409).json({ error: 'Email sudah terdaftar' });
    const id = store.id();
    const user = { id, ownerId: id, name, email: email.toLowerCase(), role: 'owner', passwordHash: hashPassword(password) };
    d.users.push(user); store.save();
    res.status(201).json({ token: signToken({ uid: id }, secret), user: pub(user) });
  });

  app.post('/api/auth/login', (req, res) => {
    const { email = '', password = '' } = req.body || {};
    const key = String(email).toLowerCase();
    const f = fails.get(key);
    if (f && f.n >= 5 && f.until > Date.now()) return res.status(429).json({ error: 'Terlalu banyak percobaan, coba lagi 1 menit' });
    const user = d.users.find((u) => u.email === key);
    if (!user || !verifyPassword(String(password), user.passwordHash)) {
      fails.set(key, { n: (f && f.until > Date.now() ? f.n : 0) + 1, until: Date.now() + 60000 });
      return res.status(401).json({ error: 'Email atau kata sandi salah' });
    }
    fails.delete(key);
    res.json({ token: signToken({ uid: user.id }, secret), user: pub(user) });
  });

  app.get('/api/me', auth, (req, res) => res.json(pub(req.user)));

  app.post('/api/users', auth, ownerOnly, (req, res) => { // pemilik menambah kasir
    const { name, email, password } = req.body || {};
    if (!name || !email || !password || password.length < 8) return res.status(400).json({ error: 'Data kasir tidak valid' });
    if (d.users.some((u) => u.email === email.toLowerCase())) return res.status(409).json({ error: 'Email sudah terdaftar' });
    const user = { id: store.id(), ownerId: req.tenant, name, email: email.toLowerCase(), role: 'cashier', passwordHash: hashPassword(password) };
    d.users.push(user); store.save();
    res.status(201).json(pub(user));
  });

  // ---------- Produk & stok ----------
  app.get('/api/products', auth, (req, res) => res.json(mine(d.products, req)));

  app.post('/api/products', auth, ownerOnly, (req, res) => {
    const { name, price, stock, category = '' } = req.body || {};
    if (!name || !Number.isFinite(price) || price < 0 || !Number.isInteger(stock) || stock < 0)
      return res.status(400).json({ error: 'Nama, harga (>=0), dan stok (bilangan bulat >=0) wajib valid' });
    const p = { id: store.id(), ownerId: req.tenant, name: String(name).slice(0, 80), price, stock, category: String(category).slice(0, 40) };
    d.products.push(p); store.save();
    res.status(201).json(p);
  });

  app.put('/api/products/:id', auth, ownerOnly, (req, res) => {
    const p = mine(d.products, req).find((x) => x.id === req.params.id);
    if (!p) return res.status(404).json({ error: 'Produk tidak ditemukan' });
    const { name, price, stock, category } = req.body || {};
    if (name !== undefined) p.name = String(name).slice(0, 80);
    if (price !== undefined) { if (!Number.isFinite(price) || price < 0) return res.status(400).json({ error: 'Harga tidak valid' }); p.price = price; }
    if (stock !== undefined) { if (!Number.isInteger(stock) || stock < 0) return res.status(400).json({ error: 'Stok tidak valid' }); p.stock = stock; }
    if (category !== undefined) p.category = String(category).slice(0, 40);
    store.save();
    res.json(p);
  });

  app.delete('/api/products/:id', auth, ownerOnly, (req, res) => {
    const i = d.products.findIndex((x) => x.id === req.params.id && x.ownerId === req.tenant);
    if (i < 0) return res.status(404).json({ error: 'Produk tidak ditemukan' });
    d.products.splice(i, 1); store.save();
    res.status(204).end();
  });

  app.get('/api/stock/alerts', auth, (req, res) => {
    const threshold = Number(req.query.threshold) || 5;
    res.json(mine(d.products, req).filter((p) => p.stock <= threshold));
  });

  // ---------- Penjualan ----------
  app.post('/api/sales', auth, (req, res) => {
    const { items, payment = 'cash', paid } = req.body || {};
    if (!['cash', 'qris'].includes(payment)) return res.status(400).json({ error: 'Metode pembayaran tidak dikenal' });
    try {
      const lines = (items || []).map((it) => {
        const p = mine(d.products, req).find((x) => x.id === it.productId);
        if (!p) throw new Error('Produk tidak ditemukan');
        return { p, qty: it.qty, price: p.price }; // harga selalu dari server, bukan dari klien
      });
      const total = L.calcTotal(lines);
      const newStocks = lines.map((l) => L.reduceStock(l.p.stock, l.qty));
      const change = payment === 'cash' ? L.calcChange(total, paid) : 0;
      lines.forEach((l, i) => { l.p.stock = newStocks[i]; }); // atomik: semua valid baru dikurangi
      const sale = {
        id: store.id(), ownerId: req.tenant, cashierId: req.user.id, payment, total, paid: payment === 'cash' ? paid : total, change,
        items: lines.map((l) => ({ productId: l.p.id, name: l.p.name, qty: l.qty, price: l.price })),
        createdAt: new Date().toISOString(),
      };
      d.sales.push(sale); store.save();
      res.status(201).json(sale);
    } catch (e) { res.status(400).json({ error: e.message }); }
  });

  app.get('/api/sales', auth, (req, res) => res.json(mine(d.sales, req).slice(-100).reverse()));

  app.get('/api/reports/summary', auth, (req, res) => {
    const days = Math.min(Number(req.query.days) || 7, 90);
    const since = Date.now() - days * 86400000;
    const sales = mine(d.sales, req).filter((s) => new Date(s.createdAt).getTime() >= since);
    const byProduct = {};
    for (const s of sales) for (const it of s.items) {
      byProduct[it.name] = byProduct[it.name] || { name: it.name, qty: 0, revenue: 0 };
      byProduct[it.name].qty += it.qty; byProduct[it.name].revenue += it.qty * it.price;
    }
    res.json({
      days, transactions: sales.length, revenue: sales.reduce((a, s) => a + s.total, 0),
      topProducts: Object.values(byProduct).sort((a, b) => b.qty - a.qty).slice(0, 5),
    });
  });

  // ---------- Prediksi (AI baseline) ----------
  app.get('/api/forecast', auth, (req, res) => {
    const sales = mine(d.sales, req);
    const out = mine(d.products, req).map((p) => {
      const series = L.dailySeries(sales, p.id, 28);
      return { productId: p.id, name: p.name, stock: p.stock, series: series.slice(-7), ...L.recommendReorder({ stock: p.stock, series }) };
    });
    res.json(out.sort((a, b) => b.reorderQty - a.reorderQty));
  });

  // Data demo: isi riwayat 28 hari agar prediksi bisa didemokan (hanya pemilik).
  app.post('/api/dev/seed', auth, ownerOnly, (req, res) => {
    const mineP = mine(d.products, req);
    if (!mineP.length) return res.status(400).json({ error: 'Tambah produk dulu' });
    let n = 0;
    mineP.forEach((p, pi) => {
      const base = 3 + ((pi * 5) % 9);
      for (let day = 28; day >= 1; day--) {
        const qty = Math.max(0, Math.round(base + ((day * 7 + pi * 3) % 5) - 2 + (new Date(Date.now() - day * 86400000).getDay() === 0 ? 3 : 0)));
        if (!qty) continue;
        const t = new Date(Date.now() - day * 86400000); t.setHours(12, 0, 0, 0);
        d.sales.push({ id: store.id(), ownerId: req.tenant, cashierId: req.user.id, payment: 'cash', total: qty * p.price, paid: qty * p.price, change: 0,
          items: [{ productId: p.id, name: p.name, qty, price: p.price }], createdAt: t.toISOString(), demo: true });
        n++;
      }
    });
    store.save();
    res.json({ added: n });
  });

  app.use('/api', (req, res) => res.status(404).json({ error: 'Endpoint tidak ditemukan' }));
  return app;
}

module.exports = { createApp };
