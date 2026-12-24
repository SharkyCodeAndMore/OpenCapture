// Publishes the version in package.json on GitHub. Usage: npm run release -- notes.md
// Stops if anything is missing, above all a valid signature for this exact version.
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { hashFileSync, checkSignature } = require('../src/updatesign');

const root = path.join(__dirname, '..');
const dist = path.join(root, 'dist');
const { version } = require('../package.json');
const run = (cmd, ...args) => execFileSync(cmd, args, { cwd: root, encoding: 'utf8' }).trim();
function fail(msg) { console.error('Not published: ' + msg); process.exit(1); }

const checkOnly = process.argv.includes('--check'); // only checks the files, publishes nothing
const notes = process.argv.slice(2).find((a) => !a.startsWith('--'));

const installer = path.join(dist, `OpenCapture-Setup-${version}.exe`);
const files = [installer, installer + '.blockmap', path.join(dist, 'latest.yml')];
for (const f of files) if (!fs.existsSync(f)) fail(`${path.basename(f)} is missing. Run "npm run dist".`);
const yml = fs.readFileSync(files[2], 'utf8');
const field = (name) => (yml.match(new RegExp(`^${name}: (.+?)\\r?$`, 'm')) || [])[1] || '';
if (field('version').replace(/'/g, '') !== version) fail(`latest.yml is for version ${field('version')}, not ${version}.`);
if (field('path') !== path.basename(installer)) fail('latest.yml names another installer.');
const sha512 = hashFileSync(installer);
if (Buffer.from(sha512, 'hex').toString('base64') !== field('sha512')) fail('the installer does not match latest.yml.');
const bad = checkSignature(version, sha512, field('signature'));
if (bad) fail(`${bad}. Run "npm run dist".`);
console.log(`Version ${version}: installer and signature are good.`);
if (checkOnly) process.exit(0);

if (!notes || !fs.existsSync(notes)) fail('give the file with the release notes: npm run release -- notes.md');
if (run('git', 'status', '--porcelain')) fail('there are changes without a commit.');
run('git', 'fetch', '-q', 'origin', 'main');
if (run('git', 'rev-parse', 'HEAD') !== run('git', 'rev-parse', 'origin/main')) fail('main is not in sync with GitHub.');
console.log(run('gh', 'release', 'create', `v${version}`, ...files, '--target', 'main', '--latest',
  '--title', `OpenCapture ${version}`, '--notes-file', path.resolve(notes)));
