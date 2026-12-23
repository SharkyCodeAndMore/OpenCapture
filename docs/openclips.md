# How OpenCapture and OpenClips connect

OpenCapture shows the console; [OpenClips](https://github.com/SharkyCodeAndMore/OpenClips) saves the clips. The two apps talk through local files and a command-line flag. No network or services are involved.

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
{ "app": "OpenClips", "version": "0.4.0", "exe": "C:\\Users\\...\\OpenClips\\OpenClips.exe" }
```

OpenCapture uses it to know whether OpenClips is installed and where. If `exe` points to a file that no longer exists, OpenClips counts as not installed. Without `app.json`, it tries `%USERPROFILE%\OpenClips\OpenClips.exe`.

## 3. Saving a clip from OpenCapture

`OpenClips.exe --guardar` asks the copy that is already running to save a clip, just like its own key. If none is running, it does nothing and exits.

It exists since OpenClips 0.4.0; in older versions that flag opens the Settings. That is why OpenCapture reads `version` in `app.json` and only uses it with 0.4.0 or later. Without `app.json`, or with an older version, it tells the user to update OpenClips.

OpenCapture uses it with `C` and `F9`.

## 4. Each app leads to the other

- OpenCapture, in **Settings > Clips**: opens OpenClips if it is installed, or links to its download page.
- OpenClips: suggests OpenCapture for console gaming and opens it if it is installed (`%LOCALAPPDATA%\Programs\opencapture\OpenCapture.exe`), or links to https://github.com/SharkyCodeAndMore/OpenCapture/releases/latest.
