const express = require('express');
const app = express();
__path = process.cwd();
const bodyParser = require("body-parser");
const PORT = process.env.PORT || 8000;

let qrRouter  = require('./qr'),
    code       = require('./pair');

require('events').EventEmitter.defaultMaxListeners = 500;

app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));

// ── Static HTML pages ──────────────────────────────────────────────
app.get('/', (req, res) => res.sendFile(__path + '/index.html'));
app.get('/pair', (req, res) => res.sendFile(__path + '/pair.html'));
app.get('/qr',   (req, res) => res.sendFile(__path + '/qr.html'));

// ── API routes ─────────────────────────────────────────────────────
app.use('/qrcode', qrRouter);   // GET /qrcode  → returns QR image buffer
app.use('/code',   code);        // GET /code?number=xxx → returns pair code

app.listen(PORT, () => {
    console.log(`
DML-MD 🚨
 Server running on http://localhost:${PORT}
    `);
});

module.exports = app;
