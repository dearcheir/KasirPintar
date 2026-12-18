'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../src/logic');
const A = require('../src/auth');

test('UT-01 calcTotal menjumlahkan subtotal', () => {
  assert.equal(L.calcTotal([{ price: 5000, qty: 2 }, { price: 3000, qty: 1 }, { price: 1500, qty: 4 }]), 19000);
});
test('UT-02 reduceStock mengurangi stok', () => assert.equal(L.reduceStock(10, 2), 8));
test('UT-03 login: kata sandi salah ditolak', () => {
  const h = A.hashPassword('rahasia123');
  assert.equal(A.verifyPassword('salah', h), false);
  assert.equal(A.verifyPassword('rahasia123', h), true);
});
test('UT-04 reduceStock melebihi persediaan ditolak', () => assert.throws(() => L.reduceStock(3, 5), /Stok tidak cukup/));
test('UT-05 calcTotal menolak keranjang kosong dan qty tidak valid', () => {
  assert.throws(() => L.calcTotal([]), /kosong/);
  assert.throws(() => L.calcTotal([{ price: 1000, qty: 0 }]), /Jumlah/);
  assert.throws(() => L.calcTotal([{ price: 1000, qty: 1.5 }]), /Jumlah/);
});
test('UT-06 calcChange menghitung kembalian dan menolak uang kurang', () => {
  assert.equal(L.calcChange(19000, 20000), 1000);
  assert.throws(() => L.calcChange(19000, 10000), /kurang/);
});
test('UT-07 token valid, rusak, dan kedaluwarsa', () => {
  const t = A.signToken({ uid: 'u1' }, 's');
  assert.equal(A.verifyToken(t, 's').uid, 'u1');
  assert.equal(A.verifyToken(t, 'kunci-lain'), null);
  assert.equal(A.verifyToken(t + 'x', 's'), null);
  assert.equal(A.verifyToken(A.signToken({ uid: 'u1' }, 's', -10), 's'), null);
});
test('UT-08 forecastWeek memakai rata-rata bergerak 7 hari', () => {
  assert.equal(L.forecastWeek([10, 10, 10, 10, 10, 10, 10]), 70);
  assert.equal(L.forecastWeek([]), 0);
});
test('UT-09 recommendReorder menandai risiko kehabisan stok', () => {
  const r = L.recommendReorder({ stock: 5, series: [10, 10, 10, 10, 10, 10, 10] });
  assert.equal(r.forecast, 70);
  assert.equal(r.reorderQty, 85);
  assert.equal(r.atRisk, true);
  assert.equal(L.recommendReorder({ stock: 500, series: [1, 1, 1] }).reorderQty, 0);
});
test('UT-10 MAPE dihitung benar dan mengabaikan aktual nol', () => {
  assert.equal(L.mape([100, 200], [110, 180]), 10);
  assert.equal(L.mape([0], [5]), null);
});
test('UT-11 dailySeries mengelompokkan penjualan per hari', () => {
  const now = new Date(2026, 11, 18, 15, 0, 0);
  const sales = [
    { createdAt: new Date(2026, 11, 18, 9).toISOString(), items: [{ productId: 'a', qty: 2 }] },
    { createdAt: new Date(2026, 11, 17, 9).toISOString(), items: [{ productId: 'a', qty: 3 }, { productId: 'b', qty: 9 }] },
    { createdAt: new Date(2026, 11, 1, 9).toISOString(), items: [{ productId: 'a', qty: 99 }] },
  ];
  assert.deepEqual(L.dailySeries(sales, 'a', 3, now), [0, 3, 2]);
});
