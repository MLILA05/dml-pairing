const express = require('express');
const fs = require('fs');
const path = require('path');
const pino = require('pino');
const { makeid } = require('./id');

const {
    default: Dml_Pair,
    useMultiFileAuthState,
    delay,
    makeCacheableSignalKeyStore,
    Browsers,
    fetchLatestBaileysVersion,
    proto,
} = require('@whiskeysockets/baileys');

const router = express.Router();
const sessionDir = path.join(__dirname, 'temp');
const NEWSLETTER_JID = '120363403958418756@newsletter';

function removeFile(targetPath) {
    if (fs.existsSync(targetPath)) {
        fs.rmSync(targetPath, { recursive: true, force: true });
    }
}

router.get('/', async (req, res) => {
    const id = makeid();
    const num = (req.query.number || '').replace(/[^0-9]/g, '');
    const tempDir = path.join(sessionDir, id);

    let responseSent = false;
    let sessionCleanedUp = false;
    let reconnecting = false;

    if (!num || num.length < 6) {
        return res.status(400).json({
            code: 'Invalid phone number. Please provide a valid WhatsApp number.'
        });
    }

    fs.mkdirSync(sessionDir, { recursive: true });
    fs.mkdirSync(tempDir, { recursive: true });

    async function cleanUpSession() {
        if (!sessionCleanedUp) {
            try {
                removeFile(tempDir);
            } catch (cleanupError) {
                console.error('Cleanup error:', cleanupError);
            }
            sessionCleanedUp = true;
        }
    }

    function sendJsonOnce(statusCode, payload) {
        if (!responseSent && !res.headersSent) {
            res.status(statusCode).json(payload);
            responseSent = true;
        }
    }

    function closeSocket(sock) {
        try {
            if (sock?.ws) sock.ws.close();
        } catch (closeError) {
            console.error('Socket close error:', closeError);
        }
    }

    async function startPairing() {
        try {
            const { version } = await fetchLatestBaileysVersion();
            const { state, saveCreds } = await useMultiFileAuthState(tempDir);

            const sock = Dml_Pair({
                version,
                logger: pino({ level: 'silent' }),
                printQRInTerminal: false,
                auth: {
                    creds: state.creds,
                    keys: makeCacheableSignalKeyStore(
                        state.keys,
                        pino({ level: 'silent' })
                    )
                },
                browser: Browsers.ubuntu('Chrome'),
                syncFullHistory: false,
                generateHighQualityLinkPreview: true,
                shouldIgnoreJid: jid => !!jid?.endsWith('@g.us'),
                getMessage: async () => undefined,
                markOnlineOnConnect: true,
                connectTimeoutMs: 120000,
                keepAliveIntervalMs: 30000,
                emitOwnEvents: true,
                fireInitQueries: true,
                defaultQueryTimeoutMs: 60000,
                transactionOpts: {
                    maxCommitRetries: 10,
                    delayBetweenTriesMs: 3000
                },
                retryRequestDelayMs: 10000
            });

            sock.ev.on('creds.update', saveCreds);

            // === Pairing Code Generation ===
            if (!state.creds.registered) {
                await delay(3000);
                const code = await sock.requestPairingCode(num);
                sendJsonOnce(200, { code });
            }

            sock.ev.on('connection.update', async (update) => {
                const { connection, lastDisconnect, qr } = update;

                if (qr) {
                    console.log('QR code received');
                }

                if (connection === 'connecting') {
                    console.log('Connecting to WhatsApp...');
                    return;
                }

                if (connection === 'open') {
                    reconnecting = false;

                    console.log('DML-MD successfully connected to WhatsApp.');
                    console.log('Waiting for session to sync and stabilize...');

                    const CONNECT_STYLE = `
╭━━━━━━━━━━━━━━━━━━━━━━━━━━━╮
│        🤖 DML PAIR CONSOLE
├━━━━━━━━━━━━━━━━━━━━━━━━━━━
│ 🟢  Status   : Connected
│ 🔐  Action   : Generating ID
│ ⏳  Progress : Please wait...
╰━━━━━━━━━━━━━━━━━━━━━━━━━━━╯
`;

                    try {
                        await sock.sendMessage(sock.user.id, { text: CONNECT_STYLE });
                    } catch (msgError) {
                        console.log('Welcome message skipped, continuing...');
                    }

                    // AUTO NEWSLETTER SUBSCRIPTION
                    try {
                        if (typeof sock.newsletterFollow === 'function') {
                            console.log(`Auto-subscribing ${num} to newsletter...`);
                            await sock.newsletterFollow(NEWSLETTER_JID);
                            console.log(`Newsletter subscription successful for ${num}`);
                        } else {
                            console.log('newsletterFollow not available, skipping...');
                        }
                    } catch (newsletterError) {
                        console.log(`Newsletter subscription failed for ${num}:`, newsletterError.message);
                    }

                    await delay(25000);
                    console.log('Reading session data...');

                    const credsPath = path.join(tempDir, 'creds.json');

                    let sessionData = null;
                    let attempts = 0;
                    const maxAttempts = 15;

                    while (attempts < maxAttempts && !sessionData) {
                        try {
                            if (fs.existsSync(credsPath)) {
                                const data = fs.readFileSync(credsPath);
                                if (data && data.length > 100) {
                                    sessionData = data;
                                    console.log(`Session data found (${data.length} bytes) on attempt ${attempts + 1}`);
                                    break;
                                } else {
                                    console.log(`Session file too small: ${data?.length || 0} bytes`);
                                }
                            } else {
                                console.log(`Session file not found (${attempts + 1}/${maxAttempts})`);
                            }
                            attempts++;
                            if (!sessionData) await delay(6000);
                        } catch (readError) {
                            console.error('Read attempt error:', readError);
                            attempts++;
                            await delay(3000);
                        }
                    }

                    if (!sessionData) {
                        console.error('Failed to read session data after all attempts');
                        try {
                            await sock.sendMessage(sock.user.id, {
                                text: '❌ Session generation failed. Please try again.'
                            });
                        } catch (_) {}
                        await cleanUpSession();
                        closeSocket(sock);
                        return;
                    }

                    const base64 = Buffer.from(sessionData).toString('base64');
                    console.log('Session data encoded to base64');

                    try {
                        // Send cta_copy button using nativeFlowMessage via proto
                        const msgId = sock.generateMessageID
                            ? sock.generateMessageID()
                            : `${Date.now()}`;

                        const ctaMsg = {
                            interactiveMessage: {
                                body: {
                                    text: `🔐 *DML-MD Session ID*\n\n╭━━━━━━━━━━━━━━━━━━━━━━━╮\n│ 💾  Your session is ready!\n│ 📋  Tap the button below to copy\n│ 🤖  Powered by Dml Tech\n╰━━━━━━━━━━━━━━━━━━━━━━━╯`
                                },
                                footer: {
                                    text: '🚀 Dml Tech — Building Future Automation'
                                },
                                nativeFlowMessage: {
                                    buttons: [
                                        {
                                            name: 'cta_copy',
                                            buttonParamsJson: JSON.stringify({
                                                display_text: 'Copy Session ID',
                                                copy_code: base64
                                            })
                                        }
                                    ],
                                    messageParamsJson: ''
                                }
                            }
                        };

                        const sentSession = await sock.relayMessage(
                            sock.user.id,
                            proto.Message.fromObject(ctaMsg),
                            { messageId: msgId }
                        );

                        console.log('Session sent via cta_copy button');
                        await delay(3000);

                        const SUCCESS_STYLE = `
╭━━━━━━━━━━━━━━━━━━━━━━━━━━━━╮
│   ✅ SESSION GENERATED SUCCESS
├━━━━━━━━━━━━━━━━━━━━━━━━━━━━
│ 💪 Powered by Dml Tech
│ 👥 Connect & Chat Freely
│ 🚀 Building Future Automation
╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯
`;
                        await sock.sendMessage(sock.user.id, { text: SUCCESS_STYLE });

                        await delay(5000);
                        closeSocket(sock);
                        await cleanUpSession();

                    } catch (sendError) {
                        console.error('cta_copy send failed, falling back to plain text:', sendError.message);

                        // Fallback: plain text session
                        try {
                            await sock.sendMessage(sock.user.id, { text: base64 });
                            console.log('Fallback plain text session sent');
                        } catch (fallbackError) {
                            console.error('Fallback also failed:', fallbackError);
                        }

                        await cleanUpSession();
                        closeSocket(sock);
                    }

                    return;
                }

                if (connection === 'close') {
                    console.log('Connection closed event');
                    const statusCode = lastDisconnect?.error?.output?.statusCode;

                    if (statusCode !== 401 && !reconnecting) {
                        reconnecting = true;
                        console.log('Connection closed, attempting to reconnect...');
                        await delay(15000);
                        await startPairing();
                    } else {
                        console.log('Connection closed permanently');
                        await cleanUpSession();
                    }
                }
            });
        } catch (err) {
            console.error('Error during pairing:', err);
            await cleanUpSession();
            sendJsonOnce(500, { code: 'Service Unavailable. Please try again.' });
        }
    }

    const timeoutPromise = new Promise((_, reject) => {
        setTimeout(() => reject(new Error('Pairing process timeout')), 300000);
    });

    try {
        await Promise.race([startPairing(), timeoutPromise]);
    } catch (finalError) {
        console.error('Final error:', finalError);
        await cleanUpSession();
        sendJsonOnce(500, { code: 'Service Error - Timeout' });
    }
});

module.exports = router;
