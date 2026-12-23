# Conexión entre OpenCapture y OpenClips

OpenCapture muestra la consola; [OpenClips](https://github.com/SharkyCodeAndMore/OpenClips) guarda los clips. Las dos apps se comunican con archivos locales y una orden por línea de comandos. No hay red ni servicios de por medio.

## 1. Estado de OpenCapture

Mientras está abierta, OpenCapture escribe `%APPDATA%\OpenCapture\estado.json` y lo actualiza cuando algo cambia. Al cerrarse lo borra.

```json
{
 "app": "OpenCapture",
 "version": "0.7.0",
 "pid": 12345,
 "exe": "C:\\Users\\...\\AppData\\Local\\Programs\\opencapture\\OpenCapture.exe",
 "windows": [
  { "hwnd": 1050402, "slot": 1, "live": true, "game": "Pokémon Rojo Fuego", "audio": "Interfaz de sonido digital (UGREEN 25773)", "fullscreen": false }
 ]
}
```

- `pid`: proceso principal. El audio de Electron sale de un proceso hijo, así que para grabar el audio hay que incluir el árbol de procesos de este `pid`.
- `windows`: una entrada por ventana (puede haber varias capturadoras).
  - `hwnd`: identificador de la ventana en Windows, en decimal.
  - `live`: hay señal de la consola en esa ventana. Con la consola apagada o en reposo, la capturadora manda una imagen fija de "No Signal". OpenCapture reconoce la de la UGREEN 25773 (fondo negro con el letrero al centro) en 2 segundos; con otras capturadoras, la toma como sin señal tras 20 segundos de imagen totalmente quieta y silencio digital. Vuelve a `true` en cuanto algo se mueve o suena.
  - `game`: nombre del último preajuste elegido en esa ventana. Vacío si nunca se eligió uno.
  - `audio`: nombre del dispositivo de audio de la capturadora que usa esa ventana, tal como lo muestra Windows (desde OpenCapture 0.7.3). Vacío si no hay audio. Sirve para grabar el sonido del juego directo de la capturadora, a nivel completo, sin que importe el volumen que el usuario eligió para escuchar en OpenCapture. Chromium a veces agrega al final el identificador USB entre paréntesis, como ` (3188:1000)`; conviene quitarlo antes de compararlo con los nombres de Windows.
  - `fullscreen`: la ventana está en pantalla completa.

Si el `pid` ya no existe, el archivo quedó de una sesión que se cerró mal y se debe ignorar.

## 2. Ubicación de OpenClips

OpenClips escribe `%APPDATA%\OpenClips\app.json` al arrancar:

```json
{ "app": "OpenClips", "version": "0.2.0", "exe": "C:\\Users\\...\\OpenClips\\OpenClips.exe" }
```

OpenCapture lo usa para saber si OpenClips está instalada y dónde. Si no existe, prueba `%USERPROFILE%\OpenClips\OpenClips.exe`.

## 3. Guardar un clip desde OpenCapture

`OpenClips.exe --guardar` le pide a la copia que ya está abierta que guarde un clip, igual que su tecla. Si no hay ninguna abierta, no hace nada y termina.

Existe desde OpenClips 0.4.0; en versiones anteriores esa orden abre los Ajustes. Por eso OpenCapture lee `version` en `app.json` y solo la usa con 0.4.0 o posterior. Sin `app.json`, o con una versión menor, avisa que hay que actualizar OpenClips.

OpenCapture lo usa con `C` y `F9`.

## 4. Cada app lleva a la otra

- OpenCapture, en **Ajustes > Clips**: abre OpenClips si está instalada o lleva a su página de descargas.
- OpenClips: sugiere OpenCapture para jugar en consola y la abre si está instalada (`%LOCALAPPDATA%\Programs\opencapture\OpenCapture.exe`), o lleva a https://github.com/SharkyCodeAndMore/OpenCapture/releases/latest.
