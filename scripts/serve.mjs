import http from 'node:http';
import { open, realpath, stat } from 'node:fs/promises';
import { constants } from 'node:fs';
import { extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../dist/', import.meta.url));
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.xml': 'application/xml', '.json': 'application/json', '.txt': 'text/plain' };

function confined(root, target) {
  const path = relative(root, target);
  return path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path);
}

function requestPath(url) {
  // Decode once, before checking segments. Do not normalize away traversal.
  if (!url?.startsWith('/') || url.startsWith('//')) throw new URIError();
  const path = decodeURIComponent(url.split('?')[0]);
  // Backslashes, drive names/ADS and control characters are unsafe on Windows.
  if (/[\\:\x00-\x1f\x7f#]/.test(path)) throw new URIError();
  if (path.split('/').includes('..')) return null;
  return path.replace(/^\/sindical-federado(?=\/|$)/, '');
}

export function createPreviewServer(directory = root) {
  const absoluteRoot = resolve(directory);
  return http.createServer(async (req, res) => {
    let handle;
    try {
      const pathname = requestPath(req.url);
      if (pathname === null) {
        res.writeHead(404);
        return res.end('No encontrado');
      }
      const candidate = resolve(absoluteRoot, `.${pathname || '/'}`);
      if (!confined(absoluteRoot, candidate)) throw new Error('Outside root');
      const canonicalRoot = await realpath(absoluteRoot);
      let file = await realpath(candidate);
      if (!confined(canonicalRoot, file)) throw new Error('Outside root');
      if ((await stat(file)).isDirectory()) {
        file = await realpath(join(file, 'index.html'));
        if (!confined(canonicalRoot, file)) throw new Error('Outside root');
      }
      // Open the checked canonical path; do not follow a replaced final symlink.
      handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW || 0));
      if (!(await handle.stat()).isFile()) throw new Error('Not a regular file');
      const body = await handle.readFile();
      res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream' });
      res.end(body);
    } catch (error) {
      res.writeHead(error instanceof URIError ? 400 : 404);
      res.end(error instanceof URIError ? 'Ruta no válida' : 'No encontrado');
    } finally {
      await handle?.close();
    }
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 4173);
  const server = createPreviewServer();
  server.listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${server.address().port}`));
}
