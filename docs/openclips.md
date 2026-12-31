# How OpenCapture and OpenClips connect

OpenCapture shows the console; [OpenClips](https://github.com/SharkyCodeAndMore/OpenClips) saves the clips and makes the recordings. The two apps talk through local files and a command-line flag. No network or services are involved.

File names and keys (`estado.json`, `--guardar`, etc.) are in Spanish because both apps already use them; they are part of the contract and stay as they are.

## 1. OpenCapture status

While it is open, OpenCapture writes `%APPDATA%\OpenCapture\estado.json` and updates it whenever something changes. It deletes it when it closes.

```json
{
 "app": "OpenCapture",
 "version": "0.7.3",
 "pid": 12345,
 "exe": "C:\\Users\\...\\AppData\\Local\\Programs\\opencapture\\OpenCapture.exe",
 "windows": [
  { "hwnd": 1050402, "slot": 1, "live": true, "game": "Pokémon FireRed", "audio": "Digital Audio Interface (UGREEN 25773)", "fullscreen": false }
 ]
}
```

- `pid`: main process. Electron's audio comes from a child process, so to record the app's audio you need to include this `pid`'s process tree.
- `windows`: one entry per window (there can be several capture cards).
  - `hwnd`: the Windows window handle, in decimal.
  - `live`: the console signal is coming through in that window. With the console off or asleep, the capture card sends a still "No Signal" image. OpenCapture recognizes the UGREEN 25773 one (black background with the label in the middle) within 2 seconds; with other capture cards, it counts as no signal after 20 seconds of a completely still picture and digital silence. It goes back to `true` as soon as anything moves or makes a sound.
  - `game`: name of the last preset chosen in that window. Empty if none was ever chosen.
  - `audio`: name of the capture card audio device that window uses, as Windows shows it (since OpenCapture 0.7.3). Empty if there is no audio. It lets OpenClips record the game sound straight from the capture card, at full level, no matter what volume the user picked for listening in OpenCapture. Chromium sometimes adds the USB id in parentheses at the end, like ` (3188:1000)`; strip it before comparing with the Windows device names. The name is in the Windows language, so it can be translated (for example `Interfaz de sonido digital (UGREEN 25773)` on a Spanish system).
  - `fullscreen`: the window is in full screen.

If the `pid` no longer exists, the file is left over from a session that closed badly and must be ignored.

## 2. Where OpenClips is

OpenClips writes `%APPDATA%\OpenClips\app.json` when it starts:

```json
{ "app": "OpenClips", "version": "0.4.0", "exe": "C:\\Users\\...\\OpenClips\\OpenClips.exe", "grabar": true }
```

`grabar` is there only in versions that understand the recording orders of section 4.

OpenCapture uses it to know whether OpenClips is installed and where. If `exe` points to a file that no longer exists, OpenClips counts as not installed. Without `app.json`, it tries `%USERPROFILE%\OpenClips\OpenClips.exe`.

## 3. Saving a clip from OpenCapture

`OpenClips.exe --guardar` asks the copy that is already running to save a clip, just like its own key. If none is running, it does nothing and exits.

It exists since OpenClips 0.4.0; in older versions that flag opens the Settings. That is why OpenCapture reads `version` in `app.json` and only uses it with 0.4.0 or later. Without `app.json`, or with an older version, it tells the user to update OpenClips.

OpenCapture uses it with `C` and `F9`.

## 4. Recording from OpenCapture

The record button and `R` record with OpenClips, so OpenCapture doesn't turn on its own encoder.

- `OpenClips.exe --grabar` starts a recording of the OpenCapture window. If one is already running, it does nothing. If OpenClips doesn't see the window yet, it tries for about 10 seconds and then shows its own notice.
- `OpenClips.exe --detener` ends the recording of the console. If there is none, it does nothing.

Both return at once: `0` means the order was delivered and `3` that OpenClips isn't open. `0` doesn't confirm that it is recording; the status file does. They are only sent when `app.json` has `"grabar": true`, because older versions would open their Settings.

While it is open, OpenClips writes `%APPDATA%\OpenClips\estado.json`:

```json
{ "app": "OpenClips", "pid": 1234, "hwnd": 1050402, "recording": "no", "paused": false }
```

- `hwnd`: the window it is capturing, the same value as in OpenCapture's `estado.json`. `0` is none, or the desktop.
- `recording`: `no`, `yes` or `saving` (finishing the file).
- `paused`: the window is minimized and the recording is paused.

If the `pid` no longer exists, the file is ignored. If it is read while being written, it is read again.

What OpenCapture does with it:

- The button follows `recording` only when `hwnd` is that window, so it also changes when the recording starts or ends with the OpenClips key. With `saving`, it is disabled.
- If OpenClips is recording another window, nothing is sent and the user is told.
- If OpenClips is closed, OpenCapture runs its .exe, waits up to 15 seconds for `estado.json` and sends `--grabar` again. The clip key opens it too, although there is nothing to save yet.
- If OpenClips isn't installed, doesn't open or is an older version, OpenCapture records by itself and says so. A recording always ends with the app that started it.
- If the capture card disconnects, it sends `--detener`. When the signal returns, it sends `--grabar` once OpenClips has finished the previous file and reports that window again. OpenClips only looks at the window in front, so with another app in front it resumes on returning to OpenCapture. It doesn't resume a recording the user stopped.
- Closing the window sends `--detener`. Changing the language or updating asks to stop the recording first.
- OpenClips records what the window shows: OpenCapture hides its red recording mark and holds the update notice until the end.
- On Windows, the control bar and the notices are in a separate see-through window owned by the main one (`src/hud.js`), so they stay out of the video. It never takes the focus. While Settings, the presets or another menu are open, they go back to the main window. `hwnd` is always the main window.
- The window is recorded at the size it has. If a recording asked from OpenCapture starts outside full screen, OpenCapture offers to switch.

## 5. Each app leads to the other

- OpenCapture, in **Settings > Record**: opens OpenClips if it is installed, or links to its download page.
- OpenClips: suggests OpenCapture for console gaming and opens it if it is installed (`%LOCALAPPDATA%\Programs\opencapture\OpenCapture.exe`), or links to https://github.com/SharkyCodeAndMore/OpenCapture/releases/latest.
