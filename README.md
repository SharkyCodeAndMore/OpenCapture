# OpenCapture

Desktop app to watch and hear a game console on your PC through a USB video capture card, with low latency. Built with the Nintendo Switch and Switch 2 in mind, but it works with any console or HDMI source that the capture card exposes as a camera and microphone (UVC).

Personal project, not affiliated with Nintendo or any capture card maker.

**[Download the latest version](https://github.com/SharkyCodeAndMore/OpenCapture/releases/latest)** (Windows 10 or 11).

![OpenCapture showing a Nintendo Switch game, with the control bar at the bottom](docs/screenshots/main.jpg)

## Features

- **Live video and audio** from the capture card, with volume control and full screen.
- **Clips with [OpenClips](https://github.com/SharkyCodeAndMore/OpenClips):** OpenClips (another free app) records the window in the background, keeps the game audio on its own track and saves each game in its own folder, named after the preset. `C` / `F9` ask it for a clip. See [docs/openclips.md](docs/openclips.md).
- **Recording** with one key. If you have OpenClips, it does the recording (it opens by itself if it was closed), and the quality and folder are chosen there. Without it, OpenCapture records by itself, to MP4 (H.264 + AAC), encoded on the graphics card when available. Its own recorder survives failures: if the app closes or the power goes out, the recording is recovered the next time you open it; if the capture card disconnects, it saves what it has and keeps recording when the signal returns; if the disk fills up, it stops in time and keeps what was recorded.
- **Clean videos:** the control bar and the notices float over the picture and stay out of recordings, clips and screen sharing. Menus such as Settings do show if you open them while recording.
- **Screenshots** as full-resolution PNG.
- **Color and light:** signal range (full or limited), exposure, highlights, midtones, shadows, contrast, vibrance, saturation, temperature and tint, processed on the graphics card. Named presets and a before/after comparison (hold V).
- **Preset gallery** when the app opens: tiles with a name and an icon (your own image or an icon with a color). Pick with the arrows and Enter; open it any time with G.
- **Discord status:** shows "Playing OpenCapture" with the preset name (can be turned off in Settings). Optionally, also the preset image, if you connect your own image storage (see [tools/discord-images-worker](tools/discord-images-worker/README.md)).
- **Console off detection:** when only the capture card's "No Signal" screen is showing, the app reports no signal, so OpenClips stops recording and Discord shows "No signal".
- **Multiple windows**, each with its own capture card, to watch more than one console at a time.
- **Resolution and frame rate** settings, up to what the capture card supports (options up to 4K and 120 fps).
- **Languages:** English, Spanish and French. Follows the Windows language, or choose it in Settings > General.
- **One-click updates:** a Windows notification and an in-app notice when a new version is ready; "Update now" closes the app, updates it and opens it again.

## Screenshots

| | |
|---|---|
| ![Preset gallery shown when the app opens](docs/screenshots/gallery.jpg) | ![Preset editor with name, icon and background color](docs/screenshots/editor.jpg) |
| **Preset gallery:** pick the game's preset when the app opens. | **Preset editor:** your own image or an icon with a color. |
| ![Settings panel with the color and light controls](docs/screenshots/settings.jpg) | ![Update notice with Update now, What's new and Later](docs/screenshots/update.jpg) |
| **Color and light** controls, saved per preset. | **One-click updates** when a new version is ready. |

Files are saved in `Videos\OpenCapture`, in the `Grabaciones` (recordings), `Capturas` (screenshots) and `Preajustes` (pictures of your presets) folders. Clips and recordings made by OpenClips go to the folder set in OpenClips.

## Keyboard shortcuts

| Key | Action |
|---|---|
| `F` / `F11` | Full screen |
| `Esc` | Exit full screen or close panels |
| `M` | Mute |
| `↑` / `↓` | Volume up or down |
| `S` / `F12` | Screenshot |
| `C` / `F9` | Save a clip with OpenClips |
| `R` | Start or stop recording (with OpenClips if it is open) |
| `Ctrl+N` | New window for another capture card |
| `O` | Open the files folder |
| `A` | Settings |
| `L` | Color and light |
| `G` | Preset gallery |
| `V` (hold) | See the original picture, without color correction |
| `H` | Shortcut help |

## Requirements

- Windows 10 or 11 (Linux is planned, not tested yet).
- A UVC-compatible USB video capture card.
- [Node.js](https://nodejs.org) 20 or later to run it from source.

Only one program can use a capture card at a time: if OBS or another app has it open, close it first.

## Tested with

- Windows 11, a UGREEN 25773 capture card and a Nintendo Switch OLED.
- The capture card on a Thunderbolt / USB4 port, and on a regular USB 3.0 (5 Gbps) port through a USB-C to USB-A adapter.

Other UVC capture cards should work too, but they haven't been tried. If yours does or doesn't, [open an issue](https://github.com/SharkyCodeAndMore/OpenCapture/issues) and it will be added here.

## If something goes wrong

- **Your PC stutters or typing lags while the capture card is plugged in:** it is very likely disconnecting and reconnecting by itself because of a bad USB-C to USB-A adapter or cable. It happened to us, even with OpenCapture closed, and a new 5 Gbps adapter fixed it. Try another adapter or cable, or plug the capture card straight into a USB-C port. OpenCapture shows a notice when it sees this happen.
- **Low resolution or frame rate:** use a USB 3.0 port (usually blue, or marked 5G or SS) or faster. A charging-only or USB 2.0 cable or adapter also slows the capture card down.
- **"The capture card is busy":** close the other app that is using it. If there is none, unplug the capture card and plug it back in.

## Run from source

```bash
npm install
npm start
```

On Windows you can also open it with `Start OpenCapture.bat` after `npm install`.

## Build the installer

```bash
npm run dist
```

Creates `dist\OpenCapture-Setup-<version>.exe` and the files for automatic updates (`latest.yml` and the `.blockmap`), and signs the update with the private key in `~/.tauri/opencapture.key`. Without that key the build fails. The installer is not signed, so Windows SmartScreen may show a warning when you run it.

## Update the screenshots

The README screenshots come from the app itself, over game pictures of your choice (PNGs saved with `S`). List them in a JSON file; `crop` is the square used for the preset tile (x, y, size):

```json
[{ "name": "Game", "image": "C:/path/to/game.png", "crop": [420, 0, 1080] }]
```

Then, in PowerShell:

```powershell
$env:SV_SELFTEST='shots'; $env:SV_LANG='en'; $env:SV_OUT="$env:TEMP\oc-shots"; $env:SV_SHOTS='C:\path\to\shots.json'; npx electron .
```

It saves `main`, `gallery`, `editor`, `settings`, `shortcuts`, `about` and `update` as PNG in that folder, then closes.

## Publish a version

```powershell
npm run release -- notes.md
```

It checks that everything is committed and pushed, that the installer is signed for this exact version, and then creates the GitHub release with the three files. The app only installs updates signed with its key (Ed25519, `src/updatesign.js`), so never upload the files by hand.

To try a version before publishing it, `npm run dist:test` builds a separate app, OCe Claude Test, with its own settings and files. It never updates and is never published.

For Microsoft Store, `npm run dist:store` builds an unsigned package in `dist-store/`, to upload in Partner Center. The texts and pictures of the listing are in `store/`.

## Project structure

| Path | Contents |
|---|---|
| `src/main.js` | Electron main process: windows, files, capture card sharing, Discord, updates, OpenClips link |
| `src/renderer.js` | Interface, devices, audio, presets, "No Signal" detection and shortcuts |
| `src/recorder.js` | WebCodecs encoding and recording (fragmented MP4) |
| `src/remux.js` | Turns a fragmented recording into a regular MP4, also used to recover interrupted recordings |
| `src/updatesign.js` | Checks the signature of updates; carries the public key |
| `src/themes.js` | Reads, checks and installs themes and the person's pictures, in the folder shared with OpenRack and OpenClips |
| `src/presetimages.js` | Keeps the pictures of the presets as files |
| `src/look.js`, `src/appearance.js` | Turn a theme into the colors of the app, and the Appearance section of Settings |
| `src/color.js` | Color and light correction (WebGL2) |
| `src/discord.js` | Discord Rich Presence |
| `src/i18n.js` | Translations (Spanish is the source text; English and French rows) |
| `src/assets/icons.woff2` | Material Symbols, reduced to the icons the app uses |
| `tools/subset-icons.py` | Rebuilds the icon font after adding an icon |
| `tools/discord-images-worker` | Optional image storage for Discord (Cloudflare Worker + R2) |
| `docs/openclips.md` | How OpenCapture and OpenClips talk to each other |

## Themes

Settings > Appearance changes the look of the app. Six themes come with it, and a `.opentheme` file adds more. The same file works in OpenRack and OpenClips: the three apps read the folder `%APPDATA%\OpenThemes`. The format is described in [OpenRack's docs/themes.md](https://github.com/SharkyCodeAndMore/OpenRack/blob/main/docs/themes.md).

Backgrounds and characters only show in the preset gallery and the waiting screen, never with the console picture. `npm test` checks the reader against the rules of the format.

## Automated test

With a simulated device, no capture card needed:

```bash
SV_SELFTEST=fake SV_OUT=./test-output npm start
```

It opens the app, records a few seconds, takes a screenshot and closes. Other options:

- `SV_WINDOWS=2` opens two windows.
- `SV_RECORD_SECONDS=900` sets the length of the test recording, and `SV_FAKE_FPS=60` the frame rate of the fake camera.
- `SV_LANG=en` or `fr` runs it in another language and reports any text without a translation.
- `npm run test:presets` checks the pictures of the presets, and `npm run test:hud` the floating controls and the notice for a capture card that keeps disconnecting (Windows only).
- `npm run test:openclips` checks the record button against a pretend OpenClips (Windows only). It never touches the real one.
- `SV_SELFTEST` also accepts `gallery`, `editor`, `tutorial`, `about`, `banner`, `updated`, `disconnect`, `crash` and `close` to test other screens and failure recovery. `hold` leaves the window open, to drive it from outside. `SV_THEMES` sets the themes folder; tests never use the real one.

## License

[MIT](LICENSE)

## Credits

- [Electron](https://www.electronjs.org)
- [mp4-muxer](https://github.com/Vanilagy/mp4-muxer)
- [electron-updater](https://www.electron.build/auto-update)
- [Material Symbols](https://fonts.google.com/icons) by Google (Apache 2.0 license)
