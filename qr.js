const PastebinAPI = require('pastebin-js');
const pastebin    = new PastebinAPI('EMWTMkQAVfJa9kM-MRUrxd5Oku1U7pgL');
const { makeid }  = require('./id');
const QRCode      = require('qrcode');
const express     = require('express');
const fs          = require('fs');
const pino        = require('pino');
let   router      = express.Router();

const {
    default: Dml_Pair,
    useMultiFileAuthState,
    Browsers,
    delay,
    makeCacheableSignalKeyStore,
} = require('@whiskeysockets/baileys');

function removeFile(FilePath) {
    if (!fs.existsSync(FilePath)) return false;
    fs.rmSync(FilePath, { recursive: true, force: true });
}

// GET /qrcode — returns a raw PNG QR image (called by qr.html via fetch)
router.get('/', async (req, res) => {
    const id = makeid();
    let responseSent = false;

    async function DML_MD_QR_CODE() {
        try {
            const { state, saveCreds } = await useMultiFileAuthState('./temp/' + id);

            let Qr_Code_By_Dml_Pair = Dml_Pair({
                version: [2, 3000, 1033105955],
                auth: {
                    creds: state.creds,
                    keys: makeCacheableSignalKeyStore(
                        state.keys,
                        pino({ level: 'silent' }).child({ level: 'silent' })
                    ),
                },
                printQRInTerminal: false,
                logger: pino({ level: 'silent' }).child({ level: 'silent' }),
                browser: ['Ubuntu', 'Chrome', '20.0.04'],
                syncFullHistory: false,
                connectTimeoutMs: 60000,
                keepAliveIntervalMs: 30000,
                generateHighQualityLinkPreview: true,
                markOnlineOnConnect: false,
            });

            Qr_Code_By_Dml_Pair.ev.on('creds.update', saveCreds);

            Qr_Code_By_Dml_Pair.ev.on('connection.update', async (s) => {
                try {
                    const { connection, lastDisconnect, qr } = s;

                    // ── Send QR image as PNG buffer ──────────────────────────
                    if (qr && !responseSent && !res.headersSent) {
                        const qrBuffer = await QRCode.toBuffer(qr, {
                            type: 'png',
                            width: 400,
                            margin: 2,
                            color: { dark: '#00ff41', light: '#020c05' }, // green on dark
                        });
                        res.setHeader('Content-Type', 'image/png');
                        res.setHeader('Cache-Control', 'no-store');
                        res.end(qrBuffer);
                        responseSent = true;
                    }

                    // ── Session opened ───────────────────────────────────────
                    if (connection === 'open') {
                        console.log(`✅ QR Code connected for session ${id}`);

                        const CONNECT_STYLE = `
╭━━━━━━━━━━━━━━━━━━━━━━━━━━━━╮
│         🤖 DML CONSOLE       
├━━━━━━━━━━━━━━━━━━━━━━━━━━━━
│ 🟢  Status  : Connected       
│ 🔐  Action  : Generating ID   
│ ⏳  Wait    : Processing...   
╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯`;

                        await Qr_Code_By_Dml_Pair.sendMessage(
                            Qr_Code_By_Dml_Pair.user.id,
                            { text: CONNECT_STYLE }
                        );

                        await delay(5000);

                        let data   = fs.readFileSync(`${__dirname}/temp/${id}/creds.json`);
                        await delay(8000);
                        let b64data = Buffer.from(data).toString('base64');

                        let session = await Qr_Code_By_Dml_Pair.sendMessage(
                            Qr_Code_By_Dml_Pair.user.id,
                            { text: b64data }
                        );

                        const SUCCESS_STYLE = `
╭━━━━━━━━━━━━━━━━━━━━━━━━━━━━╮
│ ✅ SESSION GENERATED SUCCESS 
├━━━━━━━━━━━━━━━━━━━━━━━━━━━━
│ 💪 Powered by Dml Tech        
│ 👥 Connect & Chat Freely      
│ 🚀 Building Future Automation 
╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯`;

                        await Qr_Code_By_Dml_Pair.sendMessage(
                            Qr_Code_By_Dml_Pair.user.id,
                            { text: SUCCESS_STYLE },
                            { quoted: session }
                        );

                        await delay(1000);
                        await Qr_Code_By_Dml_Pair.ws.close();
                        await removeFile('./temp/' + id);

                    // ── Connection closed ────────────────────────────────────
                    } else if (connection === 'close') {
                        const statusCode = lastDisconnect?.error?.output?.statusCode;

                        if (statusCode === 401) {
                            console.log(`⚠️  Logged out for session ${id}`);
                            await removeFile('./temp/' + id);
                        } else {
                            console.log(`🔄 Reconnecting session ${id}...`);
                            await delay(5000);
                            DML_MD_QR_CODE();
                        }
                    }

                } catch (err) {
                    console.log(`❌ Connection update error: ${err.message}`);
                }
            });

        } catch (err) {
            console.log('❌ Service error:', err.message);
            await removeFile('./temp/' + id);

            if (!res.headersSent) {
                res.status(500).json({ error: 'Service unavailable. Please try again.' });
            }
        }
    }

    return DML_MD_QR_CODE();
});

module.exports = router;
