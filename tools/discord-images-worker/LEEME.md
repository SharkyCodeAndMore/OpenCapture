# Imagen del preajuste en Discord

OpenCapture muestra en Discord "Jugando a OpenCapture" con el nombre de tu preajuste. Si además quieres que salga **la imagen del preajuste** (por ejemplo la portada del juego), necesitas un lugar en internet donde guardar esas imágenes, porque Discord solo muestra imágenes que estén en línea.

Esta carpeta trae ese almacenamiento, listo para **tu propia cuenta de Cloudflare** (Workers + R2). Con el plan gratuito sobra. Es opcional: sin él, Discord muestra el ícono de OpenCapture.

Cómo funciona:

- La app convierte la imagen del preajuste a PNG, la sube a tu almacenamiento y le pasa el enlace a Discord.
- El nombre de cada imagen sale de su contenido: si cambias la imagen, cambia el enlace y Discord se actualiza.
- Solo tú puedes subir imágenes, porque hace falta tu clave. El almacenamiento guarda la huella de la clave, nunca la clave.
- Las imágenes quedan públicas para quien tenga el enlace (así las puede ver Discord).

Hay dos formas de montarlo.

## Opción 1: con Claude Code u otro asistente de programación

Si usas Claude Code o un asistente parecido que pueda ejecutar comandos en tu PC, copia este texto y pégaselo:

```text
Quiero que OpenCapture muestre en Discord la imagen de mis preajustes. Monta en MI cuenta de Cloudflare el almacenamiento de imágenes de https://github.com/SharkyCodeAndMore/OpenCapture/tree/main/tools/discord-images-worker siguiendo su LEEME.md (opción 2, a mano):

1. Descarga esa carpeta (o el repositorio) en una carpeta temporal.
2. Antes de crear nada, revisa con qué cuenta de Cloudflare estás conectado (npx wrangler whoami) y confírmame que es la mía.
3. Crea el bucket R2 "opencapture-imagenes" y publica el Worker con npx wrangler deploy.
4. Ejecuta node crear-clave.js con la dirección que dio deploy, y guarda la huella que muestra en el secreto TOKEN_HASH (npx wrangler secret put TOKEN_HASH).
5. No me muestres la clave. Al terminar, dime dónde quedó el archivo "OpenCapture imagenes Discord.json".

Después yo lo importo en OpenCapture: Ajustes > Discord > Importar conexión.
```

Cuando termine, sigue con [Conectar OpenCapture](#conectar-opencapture).

## Opción 2: a mano

Necesitas:

- Una cuenta de [Cloudflare](https://dash.cloudflare.com/sign-up) (gratis) con **R2** activado. R2 se activa en el panel de Cloudflare, en **R2 Object Storage**. Pide una tarjeta, pero el uso de OpenCapture cabe en el nivel gratuito.
- [Node.js](https://nodejs.org) instalado (versión 20 o superior).

Pasos:

1. **Descarga el repositorio.** En https://github.com/SharkyCodeAndMore/OpenCapture da clic en **Code > Download ZIP** y descomprímelo. O usa `git clone https://github.com/SharkyCodeAndMore/OpenCapture.git`.

2. **Abre una terminal en esta carpeta** (`tools/discord-images-worker`). En Windows: abre la carpeta en el Explorador, escribe `cmd` en la barra de dirección y presiona Enter.

3. **Inicia sesión en Cloudflare.** Se abre el navegador para que autorices.

   ```bash
   npx wrangler login
   npx wrangler whoami
   ```

   `whoami` dice con qué cuenta quedaste conectado. Si tienes varias, asegúrate de que sea la tuya.

4. **Crea el almacenamiento y publica el Worker.**

   ```bash
   npx wrangler r2 bucket create opencapture-imagenes
   npx wrangler deploy
   ```

   `deploy` muestra la dirección de tu almacenamiento, por ejemplo `https://opencapture-imagenes.tu-cuenta.workers.dev`.

5. **Crea tu clave.** Usa la dirección del paso anterior:

   ```bash
   node crear-clave.js https://opencapture-imagenes.tu-cuenta.workers.dev
   ```

   Crea el archivo `OpenCapture imagenes Discord.json` en tu carpeta Documentos y muestra un **TOKEN_HASH**.

6. **Guarda la huella en Cloudflare.** Cuando lo pida, pega el TOKEN_HASH del paso anterior:

   ```bash
   npx wrangler secret put TOKEN_HASH
   ```

## Conectar OpenCapture

1. En OpenCapture abre **Ajustes** (tecla A) y baja a **Discord**.
2. Clic en **Importar conexión** y elige `Documentos\OpenCapture imagenes Discord.json`.
3. Cuando diga "Conectado", la clave queda guardada cifrada en tu PC. **Borra el archivo** de Documentos.

Listo: al elegir un preajuste, Discord muestra su imagen con el ícono de OpenCapture en la esquina. Si "Mostrar Jugando a OpenCapture" está apagado, no se sube nada.

Si pierdes la conexión (por ejemplo al reinstalar Windows), repite los pasos 5 y 6 para crear una clave nueva e impórtala otra vez.

## Problemas comunes

- **Discord sigue mostrando el ícono de OpenCapture:** revisa en Ajustes que diga "Conectado", y que el preajuste esté elegido desde la galería (si mueves un control, pasa a "Ajuste personalizado" y no lleva imagen).
- **`wrangler r2 bucket create` falla:** R2 no está activado en tu cuenta. Actívalo en el panel de Cloudflare.
- **"Clave incorrecta":** el TOKEN_HASH guardado no corresponde al archivo que importaste. Repite los pasos 5 y 6 e importa el archivo nuevo.

## Usar otro servicio

Sirve cualquier servidor que:

- acepte `PUT <dirección>/i/<huella>.png` con `Authorization: Bearer <clave>` y la imagen PNG en el cuerpo, donde `<huella>` son los primeros 32 caracteres hex del SHA-256 de la imagen,
- responda `{ "url": "<enlace público a la imagen>" }`,
- y sirva esa imagen por HTTPS sin pedir clave.

El archivo de conexión es un JSON con `{ "url": "<dirección>", "token": "<clave>" }`.
