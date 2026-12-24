// Update signatures (Ed25519).
//
// Every installer is signed when it is built, with a private key that only the author has
// (tools/sign-update.js). The app carries the public key and installs nothing without a valid signature.
// The signed text includes the app, the version and the installer's SHA-512, so an old installer
// can't be announced as a new version, and an installer of another app doesn't work here.

const crypto = require('crypto');
const fs = require('fs');

const PUBLIC_KEY = 'MCowBQYDK2VwAyEAc5SaZQ2k0KLPZfPwXomr6t+ayevnrHqvniVc/8bFvmM=';

function signedText(version, sha512) {
  return Buffer.from(`OpenCapture update v1\nversion: ${version}\nsha512: ${sha512}\n`, 'utf8');
}

function hashFile(file) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha512');
    fs.createReadStream(file, { highWaterMark: 2 ** 20 })
      .on('error', reject)
      .on('data', (d) => hash.update(d))
      .on('end', () => resolve(hash.digest('hex')));
  });
}

function hashFileSync(file) {
  const hash = crypto.createHash('sha512');
  const buf = Buffer.allocUnsafe(4 * 2 ** 20);
  const fd = fs.openSync(file, 'r');
  try {
    for (let n; (n = fs.readSync(fd, buf, 0, buf.length, null)) > 0;) hash.update(buf.subarray(0, n));
  } finally { fs.closeSync(fd); }
  return hash.digest('hex');
}

// Returns '' if the signature is good, or the reason why it isn't.
function checkSignature(version, sha512, signature) {
  if (typeof version !== 'string' || !version) return 'no version';
  if (typeof signature !== 'string' || !signature) return 'no signature';
  const bytes = Buffer.from(signature, 'base64');
  if (bytes.length !== 64) return 'malformed signature';
  const key = crypto.createPublicKey({ key: Buffer.from(PUBLIC_KEY, 'base64'), format: 'der', type: 'spki' });
  return crypto.verify(null, signedText(version, sha512), key, bytes) ? '' : 'the signature does not match this file and version';
}

module.exports = { PUBLIC_KEY, signedText, hashFile, hashFileSync, checkSignature };
