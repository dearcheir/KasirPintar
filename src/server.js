'use strict';
const { createApp } = require('./app');
const { Store } = require('./store');

const store = new Store(process.env.DATA_FILE || 'data.json');
const port = process.env.PORT || 3000;
createApp(store).listen(port, () => console.log(`KasirPintar AI berjalan di http://localhost:${port}`));
