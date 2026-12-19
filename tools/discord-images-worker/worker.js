// Almacenamiento de imágenes de preajustes de OpenCapture para mostrarlas en Discord.
// Cloudflare Worker + R2. Cada quien lo despliega en su propia cuenta (ver LEEME.md).
//
//   PUT /i/<huella>.png   sube una imagen PNG (requiere "Authorization: Bearer <clave>")
//                         <huella> = primeros 32 caracteres hex del SHA-256 de la imagen.
//                         Responde { "url": "https://.../i/<huella>.png" }.
//   GET /i/<huella>.png   devuelve la imagen (pública, para que Discord la pueda mostrar).
//
// La clave no se guarda aquí: el Worker solo conoce su huella SHA-256 (secreto TOKEN_HASH).

const MAX_BYTES = 1024 * 1024;
const NAME = /^\/i\/([a-f0-9]{32})\.png$/;

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha256 = async (data) => hex(await crypto.subtle.digest('SHA-256', data));
const json = (obj, status = 200) => new Response(JSON.stringify(obj), {
  status, headers: { 'content-type': 'application/json; charset=utf-8' },
});

async function authorized(req, env) {
  const auth = req.headers.get('authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!token || !env.TOKEN_HASH) return false;
  const got = await sha256(new TextEncoder().encode(token));
  const want = env.TOKEN_HASH.toLowerCase();
  let diff = got.length ^ want.length;
  for (let i = 0; i < Math.min(got.length, want.length); i++) diff |= got.charCodeAt(i) ^ want.charCodeAt(i);
  return diff === 0;
}

const isPng = (buf) => {
  const b = new Uint8Array(buf, 0, Math.min(8, buf.byteLength));
  return [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v);
};

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const m = url.pathname.match(NAME);

    if (req.method === 'GET' || req.method === 'HEAD') {
      if (url.pathname === '/') return new Response('OpenCapture: imágenes de preajustes para Discord.');
      if (!m) return new Response('No encontrada', { status: 404 });
      const obj = await env.IMAGES.get(`${m[1]}.png`);
      if (!obj) return new Response('No encontrada', { status: 404 });
      return new Response(req.method === 'HEAD' ? null : obj.body, {
        headers: {
          'content-type': 'image/png',
          'cache-control': 'public, max-age=31536000, immutable',
          etag: obj.httpEtag,
        },
      });
    }

    if (req.method === 'PUT') {
      if (!m) return json({ error: 'Nombre de imagen inválido' }, 400);
      if (!(await authorized(req, env))) return json({ error: 'Clave incorrecta' }, 401);
      if (Number(req.headers.get('content-length') || 0) > MAX_BYTES) return json({ error: 'Imagen demasiado grande' }, 413);
      const body = await req.arrayBuffer();
      if (body.byteLength > MAX_BYTES) return json({ error: 'Imagen demasiado grande' }, 413);
      if (!isPng(body)) return json({ error: 'Solo se aceptan imágenes PNG' }, 415);
      // El nombre debe coincidir con el contenido: así nadie puede reemplazar una imagen existente por otra.
      if ((await sha256(body)).slice(0, 32) !== m[1]) return json({ error: 'La huella no coincide con la imagen' }, 400);
      if (!(await env.IMAGES.head(`${m[1]}.png`))) {
        await env.IMAGES.put(`${m[1]}.png`, body, { httpMetadata: { contentType: 'image/png' } });
      }
      return json({ url: `${url.origin}/i/${m[1]}.png` });
    }

    return new Response('Método no permitido', { status: 405, headers: { allow: 'GET, HEAD, PUT' } });
  },
};
