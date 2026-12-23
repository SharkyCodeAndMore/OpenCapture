// Creates a new key for OpenCapture's image storage.
// Usage: node crear-clave.js https://opencapture-imagenes.YOUR-SUBDOMAIN.workers.dev
// Writes "OpenCapture imagenes Discord.json" (to import in OpenCapture) to Documents
// and prints the fingerprint that goes in the Worker's TOKEN_HASH secret. The key is not printed.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const os = require('os');

const url = (process.argv[2] || '').replace(/\/+$/, '');
if (!/^https:\/\//.test(url)) {
  console.error('Give the Worker address, for example: node crear-clave.js https://opencapture-imagenes.my-account.workers.dev');
  process.exit(1);
}
const token = crypto.randomBytes(32).toString('base64url');
const hash = crypto.createHash('sha256').update(token).digest('hex');
const docs = path.join(os.homedir(), 'Documents');
const file = path.join(fs.existsSync(docs) ? docs : os.homedir(), 'OpenCapture imagenes Discord.json');
fs.writeFileSync(file, JSON.stringify({ url, token }, null, 2), { mode: 0o600 });
console.log('File to import in OpenCapture:', file);
console.log('TOKEN_HASH:', hash);
