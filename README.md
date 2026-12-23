# OpenCapture

App de escritorio para ver y escuchar una consola en la PC a través de una capturadora de video USB, con poca latencia. Pensada para Nintendo Switch y Switch 2, pero funciona con cualquier consola o fuente HDMI que la capturadora entregue como cámara y micrófono (UVC).

Proyecto personal, sin relación con Nintendo ni con ningún fabricante de capturadoras.

## Funciones

- **Video y audio en vivo** de la capturadora, con control de volumen y pantalla completa.
- **Clips con [OpenClips](https://github.com/SharkyCodeAndMore/OpenClips):** OpenCapture ya no tiene búfer propio. OpenClips (otra app gratuita) graba la ventana en segundo plano, separa el audio y guarda cada juego en su carpeta con el nombre del preajuste. `C` / `F9` le piden el clip. Ver [docs/openclips.md](docs/openclips.md).
- **Grabación** continua a MP4 (H.264 + AAC), codificada con la tarjeta gráfica cuando está disponible. Aguanta fallas: si se cierra la app o se va la luz, lo grabado se recupera al volver a abrirla; si se desconecta la capturadora, se guarda y sigue grabando al volver la señal; si el disco se llena, se detiene a tiempo y conserva lo grabado.
- **Capturas de pantalla** en PNG a resolución completa.
- **Color y luz:** rango de la señal (completo o limitado), exposición, altas luces, medios tonos, sombras, contraste, intensidad, saturación, temperatura y matiz, procesados en la tarjeta gráfica. Preajustes con nombre y comparación con el original (mantener V).
- **Galería de preajustes** al abrir la app: mosaicos con nombre e ícono (imagen propia o ícono con color); se elige con flechas y Enter, y se abre con G.
- **Estado en Discord:** muestra "Jugando a OpenCapture" con el nombre del preajuste (se puede apagar en Ajustes). Opcionalmente, también la imagen del preajuste si conectas tu propio almacenamiento de imágenes (ver [tools/discord-images-worker](tools/discord-images-worker/LEEME.md)).
- **Varias ventanas**, cada una con su propia capturadora, para ver más de una consola a la vez.
- **Resolución y cuadros por segundo** configurables, hasta lo que soporte la capturadora (opciones hasta 4K y 120 fps).
- **Idiomas:** español, inglés y francés. Sigue el idioma de Windows o se elige en Ajustes > Idioma.
- **Acerca de:** versión, enlaces al código, a reportar problemas y a la licencia (Ajustes > Acerca de OpenCapture).

Los archivos se guardan en `Videos\OpenCapture`, en las carpetas `Grabaciones` y `Capturas`. Los clips van en la carpeta que tengas configurada en OpenClips.

## Atajos de teclado

| Tecla | Acción |
|---|---|
| `F` / `F11` | Pantalla completa |
| `Esc` | Salir de pantalla completa o cerrar paneles |
| `M` | Silenciar |
| `↑` / `↓` | Subir o bajar volumen |
| `S` / `F12` | Captura de pantalla |
| `C` / `F9` | Guardar clip con OpenClips |
| `R` | Iniciar o detener grabación |
| `Ctrl+N` | Nueva ventana para otra capturadora |
| `O` | Abrir la carpeta de archivos |
| `A` | Ajustes |
| `G` | Galería de preajustes |
| `V` (mantener) | Ver la imagen original, sin corrección de color |
| `H` | Ayuda de atajos |

## Requisitos

- Windows 10 u 11 (Linux está previsto, aún sin probar).
- Una capturadora de video USB compatible con UVC.
- [Node.js](https://nodejs.org) 20 o superior para ejecutarla desde el código.

Una capturadora solo puede usarla un programa a la vez: si OBS u otra app la tiene abierta, hay que cerrarla primero.

## Ejecutar desde el código

```bash
npm install
npm start
```

En Windows también se puede abrir con `Abrir OpenCapture.bat` después de `npm install`.

## Crear el instalador

```bash
npm run dist
```

Genera `dist\OpenCapture Setup <versión>.exe`. El instalador no está firmado, así que Windows SmartScreen puede mostrar una advertencia al ejecutarlo.

## Estructura

| Ruta | Contenido |
|---|---|
| `src/main.js` | Proceso principal de Electron: ventanas, archivos y reparto de capturadoras |
| `src/renderer.js` | Interfaz, dispositivos, audio y atajos |
| `src/recorder.js` | Codificación con WebCodecs, búfer de repetición y grabación |
| `src/assets/icons.woff2` | Material Symbols reducida a los iconos que usa la app |
| `tools/subset-icons.py` | Regenera la fuente de iconos al agregar uno nuevo |

## Prueba automática

Con un dispositivo simulado, sin capturadora conectada:

```bash
SV_SELFTEST=fake SV_OUT=./salida-prueba npm start
```

Abre la app, graba unos segundos, toma una captura y se cierra. `SV_WINDOWS=2` abre dos ventanas.

## Licencia

[MIT](LICENSE)

## Créditos

- [Electron](https://www.electronjs.org)
- [mp4-muxer](https://github.com/Vanilagy/mp4-muxer)
- [Material Symbols](https://fonts.google.com/icons) de Google (licencia Apache 2.0)
