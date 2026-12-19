// Crea una clave nueva para el almacenamiento de imágenes de OpenCapture.
// Uso: node crear-clave.js https://opencapture-imagenes.TU-SUBDOMINIO.workers.dev
// Escribe "OpenCapture imagenes Discord.json" (para importar en OpenCapture) en Documentos
// y muestra la huella que va en el secreto TOKEN_HASH del Worker. La clave no se muestra.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const os = require('os');

const url = (process.argv[2] || '').replace(/\/+$/, '');
if (!/^https:\/\//.test(url)) {
  console.error('Indica la dirección del Worker, por ejemplo: node crear-clave.js https://opencapture-imagenes.mi-cuenta.workers.dev');
  process.exit(1);
}
const token = crypto.randomBytes(32).toString('base64url');
const hash = crypto.createHash('sha256').update(token).digest('hex');
const docs = path.join(os.homedir(), 'Documents');
const file = path.join(fs.existsSync(docs) ? docs : os.homedir(), 'OpenCapture imagenes Discord.json');
fs.writeFileSync(file, JSON.stringify({ url, token }, null, 2), { mode: 0o600 });
console.log('Archivo para importar en OpenCapture:', file);
console.log('TOKEN_HASH:', hash);
