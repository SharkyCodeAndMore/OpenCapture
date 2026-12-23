# Preset image on Discord

OpenCapture shows "Playing OpenCapture" on Discord with your preset name. If you also want **the preset image** to show (for example the game's cover), you need a place on the internet to store those images, because Discord only shows images that are online.

This folder contains that storage, ready for **your own Cloudflare account** (Workers + R2). The free plan is more than enough. It is optional: without it, Discord shows the OpenCapture icon.

How it works:

- The app turns the preset image into a PNG, uploads it to your storage and gives Discord the link.
- Each image is named after its content: if you change the image, the link changes and Discord updates.
- Only you can upload images, because it takes your key. The storage keeps a fingerprint of the key, never the key itself.
- The images are public to anyone with the link (that is how Discord can show them).

There are two ways to set it up.

## Option 1: with Claude Code or another coding assistant

If you use Claude Code or a similar assistant that can run commands on your PC, copy this text and paste it there:

```text
I want OpenCapture to show my presets' images on Discord. Set up the image storage from https://github.com/SharkyCodeAndMore/OpenCapture/tree/main/tools/discord-images-worker in MY Cloudflare account, following its README.md (option 2, by hand):

1. Download that folder (or the repository) into a temporary folder.
2. Before creating anything, check which Cloudflare account you are signed in to (npx wrangler whoami) and confirm with me that it is mine.
3. Create the R2 bucket "opencapture-imagenes" and publish the Worker with npx wrangler deploy.
4. Run node crear-clave.js with the address deploy gave you, and store the fingerprint it prints in the TOKEN_HASH secret (npx wrangler secret put TOKEN_HASH).
5. Don't show me the key. When you finish, tell me where the file "OpenCapture imagenes Discord.json" ended up.

Then I'll import it in OpenCapture: Settings > Discord > Import connection.
```

When it finishes, continue with [Connect OpenCapture](#connect-opencapture).

## Option 2: by hand

You need:

- A [Cloudflare](https://dash.cloudflare.com/sign-up) account (free) with **R2** turned on. R2 is turned on in the Cloudflare dashboard, under **R2 Object Storage**. It asks for a card, but OpenCapture's use fits in the free tier.
- [Node.js](https://nodejs.org) installed (version 20 or later).

Steps:

1. **Download the repository.** On https://github.com/SharkyCodeAndMore/OpenCapture click **Code > Download ZIP** and unzip it. Or use `git clone https://github.com/SharkyCodeAndMore/OpenCapture.git`.

2. **Open a terminal in this folder** (`tools/discord-images-worker`). On Windows: open the folder in File Explorer, type `cmd` in the address bar and press Enter.

3. **Sign in to Cloudflare.** A browser window opens for you to authorize it.

   ```bash
   npx wrangler login
   npx wrangler whoami
   ```

   `whoami` tells you which account you are signed in to. If you have several, make sure it is yours.

4. **Create the storage and publish the Worker.**

   ```bash
   npx wrangler r2 bucket create opencapture-imagenes
   npx wrangler deploy
   ```

   `deploy` shows your storage address, for example `https://opencapture-imagenes.your-account.workers.dev`.

5. **Create your key.** Use the address from the previous step:

   ```bash
   node crear-clave.js https://opencapture-imagenes.your-account.workers.dev
   ```

   It creates the file `OpenCapture imagenes Discord.json` in your Documents folder and prints a **TOKEN_HASH**.

6. **Store the fingerprint in Cloudflare.** When asked, paste the TOKEN_HASH from the previous step:

   ```bash
   npx wrangler secret put TOKEN_HASH
   ```

## Connect OpenCapture

1. In OpenCapture open **Settings** (A key) and scroll down to **Discord**.
2. Click **Import connection** and choose `Documents\OpenCapture imagenes Discord.json`.
3. When it says "Connected", the key is stored encrypted on your PC. **Delete the file** from Documents.

Done: when you choose a preset, Discord shows its image with the OpenCapture icon in the corner. If "Show Playing OpenCapture" is off, nothing is uploaded.

If you lose the connection (for example after reinstalling Windows), repeat steps 5 and 6 to create a new key and import it again.

## Common problems

- **Discord still shows the OpenCapture icon:** check in Settings that it says "Connected", and that the preset was chosen from the gallery (if you move a control, it becomes "Custom adjustment" and has no image).
- **`wrangler r2 bucket create` fails:** R2 is not turned on in your account. Turn it on in the Cloudflare dashboard.
- **"Wrong key"** (or "Clave incorrecta" on Workers deployed before this guide was translated): the stored TOKEN_HASH doesn't match the file you imported. Repeat steps 5 and 6 and import the new file.

## Using another service

Any server works if it:

- accepts `PUT <address>/i/<fingerprint>.png` with `Authorization: Bearer <key>` and the PNG image as the body, where `<fingerprint>` is the first 32 hex characters of the image's SHA-256,
- answers `{ "url": "<public link to the image>" }`,
- and serves that image over HTTPS without a key.

The connection file is a JSON with `{ "url": "<address>", "token": "<key>" }`.

The names `opencapture-imagenes`, `crear-clave.js` and `OpenCapture imagenes Discord.json` are kept as they are so existing setups keep working.
