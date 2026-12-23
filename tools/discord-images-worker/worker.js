// Image storage for OpenCapture presets, so Discord can show them.
// Cloudflare Worker + R2. Everyone deploys it to their own account (see README.md).
//
//   PUT /i/<fingerprint>.png   uploads a PNG image (needs "Authorization: Bearer <key>")
//                              <fingerprint> = first 32 hex characters of the image's SHA-256.
//                              Answers { "url": "https://.../i/<fingerprint>.png" }.
//   GET /i/<fingerprint>.png   returns the image (public, so Discord can show it).
//
// The key is not stored here: the Worker only knows its SHA-256 fingerprint (TOKEN_HASH secret).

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
      if (url.pathname === '/') return new Response('OpenCapture: preset images for Discord.');
      if (!m) return new Response('Not found', { status: 404 });
      const obj = await env.IMAGES.get(`${m[1]}.png`);
      if (!obj) return new Response('Not found', { status: 404 });
      return new Response(req.method === 'HEAD' ? null : obj.body, {
        headers: {
          'content-type': 'image/png',
          'cache-control': 'public, max-age=31536000, immutable',
          etag: obj.httpEtag,
        },
      });
    }

    if (req.method === 'PUT') {
      if (!m) return json({ error: 'Invalid image name' }, 400);
      if (!(await authorized(req, env))) return json({ error: 'Wrong key' }, 401);
      if (Number(req.headers.get('content-length') || 0) > MAX_BYTES) return json({ error: 'Image too large' }, 413);
      const body = await req.arrayBuffer();
      if (body.byteLength > MAX_BYTES) return json({ error: 'Image too large' }, 413);
      if (!isPng(body)) return json({ error: 'Only PNG images are accepted' }, 415);
      // The name must match the content, so nobody can replace an existing image with a different one.
      if ((await sha256(body)).slice(0, 32) !== m[1]) return json({ error: 'The fingerprint does not match the image' }, 400);
      if (!(await env.IMAGES.head(`${m[1]}.png`))) {
        await env.IMAGES.put(`${m[1]}.png`, body, { httpMetadata: { contentType: 'image/png' } });
      }
      return json({ url: `${url.origin}/i/${m[1]}.png` });
    }

    return new Response('Method not allowed', { status: 405, headers: { allow: 'GET, HEAD, PUT' } });
  },
};
