// Creates the key that signs OpenCapture updates (once). Never replaces an existing one.
// The private key stays outside the project; only the public key goes in src/updatesign.js.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { KEY_FILE } = require('./update-key-path');

if (fs.existsSync(KEY_FILE)) { console.error(`There is already a key in ${KEY_FILE}. Nothing was changed.`); process.exit(1); }
const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
const pub = publicKey.export({ format: 'der', type: 'spki' }).toString('base64');
fs.mkdirSync(path.dirname(KEY_FILE), { recursive: true });
fs.writeFileSync(KEY_FILE, privateKey.export({ format: 'pem', type: 'pkcs8' }), { flag: 'wx', mode: 0o600 });
fs.writeFileSync(KEY_FILE + '.pub', pub + '\n', { flag: 'wx' });
console.log(`Private key saved in ${KEY_FILE}. Back it up: without it, installed apps can't be updated.`);
console.log(`Public key for src/updatesign.js: ${pub}`);
