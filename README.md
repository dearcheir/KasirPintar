# KasirPintar AI (MVP)

Prototipe kasir, stok, laporan, dan prediksi permintaan 7 hari untuk UMKM.
Proyek UAS Manajemen Proyek Perangkat Lunak, Kelompok 5, UPN Veteran Jakarta.

## Menjalankan
Prasyarat: Node.js 20 atau lebih baru.

    npm install
    npm start          # buka http://localhost:3000

Daftar usaha baru di halaman depan, tambah produk, lalu coba tab Kasir.
Di tab "Prediksi stok", tombol "Isi data contoh" membuat riwayat 28 hari (data demo) agar prediksi tampil.

## Pengujian
    npm test               # semua tes
    npm run test:unit      # unit test
    npm run test:integration   # integrasi dan keamanan sistem

## Fitur (sesuai kebutuhan di laporan)
F1 autentikasi dan peran (pemilik/kasir) | F2 produk | F3 transaksi tunai/QRIS (QRIS masih simulasi, belum terhubung ke penyedia pembayaran) |
F5 stok dan peringatan stok menipis | F6 laporan penjualan | F8 prediksi permintaan (baseline rata-rata bergerak 7 hari).
Belum ada di MVP ini: mode offline (F4), asisten laporan AI (F9), multi-outlet (F10).

## Keamanan
Kata sandi di-hash (scrypt), token bertanda tangan HMAC dengan masa berlaku, kontrol akses berbasis peran,
isolasi data antar-usaha, harga dihitung di server, pembatasan percobaan login, header keamanan dasar.
Penyimpanan memakai berkas JSON (data.json) khusus untuk MVP. Ganti ke PostgreSQL untuk produksi, dan isi JWT_SECRET lewat environment variable.
