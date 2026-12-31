// The whole trailer: node store/video/make.js es [en fr]
// Three parts of the picture at the same time, joined at the end with the music at the loudness video sites expect.
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const out = path.join(__dirname, 'out'), LENGTH = 40, FPS = 60, PARTS = 3;
const run = (cmd, args) => new Promise((ok, no) => { const p = spawn(cmd, args, { cwd: path.join(__dirname, '../..'), stdio: ['ignore', 'inherit', 'inherit'] }); p.on('exit', (code) => (code ? no(new Error(`${path.basename(cmd)} ended with ${code}`)) : ok())); });
const electron = (...args) => run(require('electron'), [path.join(__dirname, 'render.js'), ...args]);
(async () => {
  const wav = path.join(out, 'music.wav');
  await electron('music', wav);
  for (const lang of process.argv.slice(2).length ? process.argv.slice(2) : ['es']) {
    const parts = Array.from({ length: PARTS }, (_, i) => path.join(out, `part-${lang}-${i}.mp4`)), step = LENGTH * FPS / PARTS;
    await Promise.all(parts.map((file, i) => electron('video', lang, file, String(i * step), String((i + 1) * step))));
    const list = path.join(out, `parts-${lang}.txt`), file = path.join(out, `OpenCapture-trailer-${lang}.mp4`);
    fs.writeFileSync(list, parts.map((p) => `file '${p.replaceAll('\\', '/')}'`).join('\n'));
    await run('ffmpeg', ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-i', wav, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-af', 'loudnorm=I=-14:TP=-1.2:LRA=11,aresample=48000', '-c:a', 'aac', '-b:a', '320k', '-t', String(LENGTH), '-movflags', '+faststart', file]);
    for (const p of [...parts, list]) fs.rmSync(p, { force: true });
    console.log(file);
  }
})().catch((err) => { console.error(err.message); process.exit(1); });
