const PastebinAPI = require('pastebin-js');
const pastebin = new PastebinAPI('EMWTMkQAVfJa9kM-MRUrxd5Oku1U7pgL');
const { makeid } = require('./id');
const QRCode = require('qrcode');
const express = require('express');
const path = require('path');
const fs = require('fs');
let router = express.Router();
const pino = require('pino');
const {
    default: Dml_Pair,
    useMultiFileAuthState,
    jidNormalizedUser,
    Browsers,
    delay,
    makeCacheableSignalKeyStore,
    fetchLatestBaileysVersion
} = require('@whiskeysockets/baileys');

function removeFile(FilePath) {
    if (!fs.existsSync(FilePath)) return false;
    fs.rmSync(FilePath, {
        recursive: true,
        force: true
    });
}

const { readFile } = require('node:fs/promises');

router.get('/', async (req, res) => {
    const id = makeid();
    let responseSent = false;
    
    async function DML_MD_QR_CODE() {
        try {
            const { state, saveCreds } = await useMultiFileAuthState('./temp/' + id);
            
            let Qr_Code_By_Dml_Pair = Dml_Pair({
                version: [2,3000,1033105955],
                auth: {
                    creds: state.creds,
                    keys: makeCacheableSignalKeyStore(state.keys, pino({ level: 'silent' }).child({ level: 'silent' })),
                },
                printQRInTerminal: false,
                logger: pino({ level: 'silent' }).child({ level: 'silent' }),
                browser: ["Ubuntu", "Chrome", "20.0.04"],
                syncFullHistory: false,
                connectTimeoutMs: 60000,
                keepAliveIntervalMs: 30000,
                generateHighQualityLinkPreview: true,
                markOnlineOnConnect: false
            });

            Qr_Code_By_Dml_Pair.ev.on('creds.update', saveCreds);
            
            Qr_Code_By_Dml_Pair.ev.on('connection.update', async (s) => {
                try {
                    const { connection, lastDisconnect, qr } = s;
                    
                    if (qr && !responseSent && !res.headersSent) {
                        await res.end(await QRCode.toBuffer(qr));
                        responseSent = true;
                    }
                    
                    if (connection === 'open') {
                        console.log(`✅ QR Code connected for session ${id}`);
                        
                        await Qr_Code_By_Dml_Pair.sendMessage(Qr_Code_By_Dml_Pair.user.id, { 
                            text: `
╭━━〔 🤖 DML CONSOLE 〕━━╮`,
`┃`,
`┃  🟢  Connected Successfully`,
`┃  🔐  Generating Session ID...`,
`┃  ⏳  Please wait a moment`,
`┃`,
`╰━━━━━━━━━━━━━━━━━━━━━╯
` 
                        });
                        
                        await delay(5000);
                        
                        let data = fs.readFileSync(__dirname + `/temp/${id}/creds.json`);
                        
                        await delay(8000);
                        
                        let b64data = Buffer.from(data).toString('base64');
                        let session = await Qr_Code_By_Dml_Pair.sendMessage(Qr_Code_By_Dml_Pair.user.id, { 
                            text: '' + b64data 
                        });

                        let DML_MD_TEXT = `
    YOUR SESSION IS SUCCESSFULLY GENERATED L! ✅ ✨

💪 Empowering Your Experience with Dml Tech

👥 Connect & Chat with Friends


🚀 Powered by Dml. Together, we build the future of automation! 🚀`;

                        await Qr_Code_By_Dml_Pair.sendMessage(Qr_Code_By_Dml_Pair.user.id, { 
                            text: DML_MD_TEXT 
                        }, { 
                            quoted: session 
                        });

                        await delay(1000);
                        await Qr_Code_By_Dml_Pair.ws.close();
                        await removeFile('./temp/' + id);
                        
                    } else if (connection === 'close') {
                        const statusCode = lastDisconnect?.error?.output?.statusCode;
                        
                        if (statusCode === 401) {
                            console.log(`⚠️ Logged out for session ${id}`);
                            await removeFile('./temp/' + id);
                        } else if (statusCode !== 401) {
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
                await res.status(500).json({ 
                    code: 'Service is Currently Unavailable. Please try again.' 
                });
            }
        }
    }
    
    return await DML_MD_QR_CODE();
});

module.exports = router;
