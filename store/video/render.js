// Turns the trailer into files. Usage (from the project folder, needs FFmpeg):
//   npx electron store/video/render.js video es out.mp4        the whole video, 1080p at 60 fps
//   npx electron store/video/render.js stills es folder 1.5 7   pictures of those seconds
const { app, BrowserWindow } = require('electron');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const [mode, lang, target, ...times] = process.argv.slice(process.argv.findIndex((a) => a.endsWith('render.js')) + 1);
app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { backgroundThrottling: false } });
  await win.loadFile(path.join(__dirname, 'trailer.html'), { search: 'render' });
  const js = (code) => win.webContents.executeJavaScript(code);
  await js('ready.then(() => 0)');
  const shot = async (t, type) => Buffer.from(await js(`frame(${t}, '${lang}'), document.querySelector('canvas').toDataURL('${type}', 0.96).split(',')[1]`), 'base64');
  if (mode === 'stills') {
    fs.mkdirSync(target, { recursive: true });
    for (const t of times) fs.writeFileSync(path.join(target, `${lang}-${t}.png`), await shot(Number(t), 'image/png'));
    return app.quit();
  }
  const fps = 60, total = 30 * fps, from = Number(times[0] || 0), to = Number(times[1] || total);
  // What Microsoft asks for: H.264 High, 2 B frames, closed GOP of half the frame rate, 4:2:0, fast start.
  const ff = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(fps), '-i', '-', '-c:v', 'libx264', '-profile:v', 'high', '-preset', 'medium', '-crf', '14', '-maxrate', '50M', '-bufsize', '50M', '-bf', '2', '-g', String(fps / 2), '-flags', '+cgop', '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', target], { stdio: ['pipe', 'inherit', 'inherit'] });
  const done = new Promise((r) => ff.on('exit', r));
  for (let i = from; i < to; i++) if (!ff.stdin.write(await shot(i / fps, 'image/jpeg'))) await new Promise((r) => ff.stdin.once('drain', r));
  ff.stdin.end();
  app.exit(await done);
});
