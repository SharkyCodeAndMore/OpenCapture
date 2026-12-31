// Turns the trailer into files. From the project folder, with FFmpeg installed:
//   npx electron store/video/render.js covers                       covers of the made-up games
//   node store/video/film-ui.js                                     films the real app (needs the covers)
//   npx electron store/video/render.js music out/music.wav          the music and the sounds
//   npx electron store/video/render.js stills es folder 1.5 7       pictures of those seconds
//   npx electron store/video/render.js posters folder               the thumbnail and the wide picture of the Store
//   npx electron store/video/render.js games folder                 the games alone, for the screenshots
//   npx electron store/video/render.js video es part.mp4 [from to]  1080p at 60 fps, without sound (from and to, in frames)
//   node store/video/make.js es                                     all the parts at once, joined with the music
const { app, BrowserWindow } = require('electron');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const [mode, a, b, ...rest] = process.argv.slice(process.argv.findIndex((x) => x.endsWith('render.js')) + 1);
const save = (file, data) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, Buffer.from(data, 'base64')); };
app.commandLine.appendSwitch('force_high_performance_gpu');
app.setPath('userData', path.join(app.getPath('temp'), 'oc-trailer-' + process.pid));
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { backgroundThrottling: false } });
  win.webContents.on('console-message', (e) => { if (e.level === 'error') console.error(e.message); });
  await win.loadFile(path.join(__dirname, mode === 'music' ? 'music.html' : 'trailer.html'));
  const js = (code) => win.webContents.executeJavaScript(code);
  for (let i = 0; !(await js('window.ok')); i++) { if (i > 300) throw new Error('The page did not load'); await new Promise((r) => setTimeout(r, 100)); }
  if (mode === 'covers') for (const l of ['es', 'en', 'fr']) for (let i = 0; i < 4; i++) save(path.join(__dirname, `out/covers/${l}-${i}.webp`), await js(`cover(${i}, '${l}')`));
  else if (mode === 'posters') { save(path.join(a, 'trailer-thumbnail.png'), await js('poster(true)')); save(path.join(a, 'super-hero-1920x1080.png'), await js('poster(false)')); }
  else if (mode === 'music') save(a, await js('render()'));
  else if (mode === 'games') for (const [name, code] of Object.entries({ woods: "'woods', 0, { shot: 'side', from: 1.42, k: 0.4 }", neon: "'neon', 0, { shot: 'front', from: 2.6, k: 0.5 }", snow: "'snow', 0, { shot: 'low', from: 2.1, k: 0.6 }", orbit: "'orbit', 1.2, { shot: 'chase', from: 1, k: 0.8 }" })) save(path.join(a, name + '.png'), await js(`still(${code})`));
  else if (mode === 'stills') for (const t of rest) save(path.join(b, `${a}-${t}.jpg`), await js(`shot(${t}, '${a}')`));
  else if (mode === 'video') {
    const fps = 60, from = Number(rest[0] || 0), to = Number(rest[1] || (await js('LENGTH')) * fps);
    // What Microsoft asks for: H.264 High, 2 B frames, closed GOP of half the frame rate, 4:2:0, fast start.
    const ff = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(fps), '-i', '-', '-c:v', 'libx264', '-profile:v', 'high', '-preset', 'medium', '-crf', '16', '-maxrate', '50M', '-bufsize', '50M', '-bf', '2', '-g', String(fps / 2), '-flags', '+cgop', '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', b], { stdio: ['pipe', 'inherit', 'inherit'] });
    const done = new Promise((r) => ff.on('exit', r));
    for (let i = from; i < to; i++) if (!ff.stdin.write(Buffer.from(await js(`shot(${i / fps}, '${a}')`), 'base64'))) await new Promise((r) => ff.stdin.once('drain', r));
    ff.stdin.end();
    return app.exit(await done);
  }
  app.exit(0);
}).catch((err) => { console.error(err); app.exit(1); });
