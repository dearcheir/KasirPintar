'use strict';
const fs = require('fs');
const crypto = require('crypto');

// Penyimpanan sederhana (memori + opsional berkas JSON). Cukup untuk MVP/demo.
class Store {
  constructor(file = null) {
    this.file = file;
    this.data = { users: [], products: [], sales: [] };
    if (file && fs.existsSync(file)) this.data = JSON.parse(fs.readFileSync(file, 'utf8'));
  }
  id() { return crypto.randomUUID(); }
  save() { if (this.file) fs.writeFileSync(this.file, JSON.stringify(this.data)); }
}
module.exports = { Store };
