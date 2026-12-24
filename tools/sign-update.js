// Signs the installer named in latest.yml and writes the signature there.
// "npm run dist" runs it after building, so an installer never comes out unsigned.
// Usage: node tools/sign-update.js [folder]   (dist by default)
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { KEY_FILE } = require('./update-key-path');
const { PUBLIC_KEY, signedText, hashFileSync, checkSignature } = require('../src/updatesign');

function fail(msg) { console.error('Not signed: ' + msg); process.exit(1); }

const dir = path.resolve(process.argv[2] || path.join(__dirname, '..', 'dist'));
const yml = path.join(dir, 'latest.yml');
if (!fs.existsSync(KEY_FILE)) fail(`the private key is missing (${KEY_FILE}). Restore it from your backup; do not create a new one.`);
const key = crypto.createPrivateKey(fs.readFileSync(KEY_FILE));
if (crypto.createPublicKey(key).export({ format: 'der', type: 'spki' }).toString('base64') !== PUBLIC_KEY) {
  fail('this key does not match the public key inside the app (src/updatesign.js).');
}
const text = fs.readFileSync(yml, 'utf8').replace(/^signature:.*\r?\n?/m, '');
const version = (text.match(/^version: (.+?)\r?$/m) || [])[1];
const name = (text.match(/^path: (.+?)\r?$/m) || [])[1];
const listed = (text.match(/^sha512: (.+?)\r?$/m) || [])[1];
if (!version || !name || !listed) fail('latest.yml is not as expected.');
const sha512 = hashFileSync(path.join(dir, path.basename(name)));
if (Buffer.from(sha512, 'hex').toString('base64') !== listed) fail('the installer does not match latest.yml.');
const signature = crypto.sign(null, signedText(version, sha512), key).toString('base64');
const bad = checkSignature(version, sha512, signature);
if (bad) fail(bad);
fs.writeFileSync(yml, text.replace(/\n*$/, '\n') + `signature: ${signature}\n`);
console.log(`Signed ${name} (version ${version}).`);
