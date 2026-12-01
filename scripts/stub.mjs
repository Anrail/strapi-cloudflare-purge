// Usage: node scripts/stub.mjs [port]
//   POST /zones/:zone/purge_cache   plays Cloudflare
//   POST /frontend/purge            plays the frontend's own purge endpoint
//   POST /control  {"cloudflare": 403, "frontend": 500}   sets the status each side answers (200 = healthy)
import { createServer } from 'node:http';

const port = Number(process.argv[2] ?? 8788);
const answer = { cloudflare: 200, frontend: 200 };

const read = (req) =>
  new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => resolve(raw));
  });

createServer(async (req, res) => {
  const raw = await read(req);
  const auth = req.headers.authorization ? 'Bearer ***' : 'none';
  console.log(`${new Date().toISOString()} ${req.method} ${req.url} auth=${auth} body=${raw}`);
  const send = (status, body) => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  };

  if (req.url === '/control') {
    Object.assign(answer, JSON.parse(raw || '{}'));
    return send(200, answer);
  }
  if (req.url === '/frontend/purge') {
    return send(answer.frontend, { success: answer.frontend === 200 });
  }
  if (/^\/zones\/[^/]+\/purge_cache$/.test(req.url ?? '')) {
    const ok = answer.cloudflare === 200;
    return send(answer.cloudflare, { success: ok, errors: ok ? [] : [{ code: answer.cloudflare, message: 'stubbed failure' }], result: ok ? { id: 'stub' } : null });
  }
  send(404, { error: 'not found' });
}).listen(port, '127.0.0.1', () => console.log(`stub listening on http://127.0.0.1:${port}`));
