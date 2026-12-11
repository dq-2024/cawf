import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import http from 'node:http';
import { snapshot } from './snapshot.mjs';
import { previewRegistry } from './preview.mjs';

const assets = new Map([
  ['/', ['index.html', 'text/html']], ['/app.js', ['app.js', 'text/javascript']],
  ['/refresh.mjs', ['refresh.mjs', 'text/javascript']], ['/style.css', ['style.css', 'text/css']],
  ['/catalog.mjs', ['catalog.mjs', 'text/javascript']], ['/reader.mjs', ['reader.mjs', 'text/javascript']],
]);

export async function start(root, opts) {
  const port = Number(opts.port ?? 0);
  const previews = previewRegistry();
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('端口必须在 0–65535 之间');
  const server = http.createServer(async (req, res) => {
    // 只接受本机名称访问，防止 DNS 重绑定：其他域名即使解析到 127.0.0.1 也会被拒绝。
    const port = server.address().port;
    const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    const send = (code, type, body) => { res.writeHead(code, { 'Content-Type': `${type}; charset=utf-8` }); res.end(body); };
    const host = req.headers.host;
    const preview = /^\/preview\/([a-f0-9]{32})\/([^?]+)(?:\?.*)?$/.exec(req.url);
    const sandbox = preview && req.headers.origin === 'null';
    if (!hosts.includes(host) || (!sandbox && req.headers.origin && req.headers.origin !== `http://${host}`)) return send(403, 'text/plain', '仅限本机面板');
    if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return send(405, 'text/plain', '只读'); }
    try {
      if (req.url === '/api/snapshot') {
        previews.reset();
        return send(200, 'application/json', JSON.stringify(snapshot(root, opts.offline, previews)));
      }
      if (preview) {
        const [, id, encoded] = preview;
        const asset = previews.read(id, decodeURIComponent(encoded));
        if (!asset) return send(404, 'text/plain', '原型文件不存在');
        const base = `http://${host}/preview/${id}/`;
        res.setHeader('Content-Security-Policy', `sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline' ${base}; style-src 'unsafe-inline' ${base}; img-src data: ${base}; font-src ${base}; connect-src ${base}; frame-ancestors 'self'; base-uri 'none'; form-action 'none'`);
        if (sandbox) res.setHeader('Access-Control-Allow-Origin', 'null');
        return send(200, asset.type, asset.body);
      }
      const asset = assets.get(req.url);
      if (!asset) return send(404, 'text/plain', '未找到');
      send(200, asset[1], await readFile(new URL(`./${asset[0]}`, import.meta.url)));
    } catch (e) { send(500, 'application/json', JSON.stringify({ error: e.message })); }
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', resolve); });
  const url = `http://127.0.0.1:${server.address().port}/`;
  if (!opts['no-open']) {
    const opener = spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [url], { stdio: 'ignore', detached: true });
    opener.on('error', () => {}); // 无桌面时仍可使用终端输出的地址。
    opener.unref();
  }
  return { url };
}
