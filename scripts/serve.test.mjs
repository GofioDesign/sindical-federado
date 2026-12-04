import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { mkdtemp, mkdir, writeFile, symlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createPreviewServer } from './serve.mjs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

test('CLI starts on IPv4 loopback and honors PORT', async t => {
  const child = spawn(process.execPath, [fileURLToPath(new URL('./serve.mjs', import.meta.url))], {
    env: { ...process.env, PORT: '0' }, stdio: ['ignore', 'pipe', 'pipe']
  });
  t.after(async () => {
    const exited = once(child, 'exit');
    child.kill();
    await exited;
  });
  const output = await Promise.race([
    once(child.stdout, 'data').then(([chunk]) => chunk.toString()),
    once(child, 'exit').then(([code]) => { throw new Error(`CLI exited: ${code}`); })
  ]);
  assert.match(output, /^http:\/\/127\.0\.0\.1:[1-9]\d*\s*$/);
});

// http.request preserves raw traversal paths that fetch/URL would normalize.
function request(server, path, method = 'GET') {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: server.address().port, path, method }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString() }));
    });
    req.on('error', reject);
    req.end();
  });
}

test('preview confines raw HTTP requests to its real document root', async t => {
  const base = await mkdtemp(join(tmpdir(), 'preview space-'));
  const root = join(base, 'dist');
  await mkdir(join(root, 'nested'), { recursive: true });
  await mkdir(join(base, 'dist-private'));
  await writeFile(join(base, 'secret.txt'), 'SECRET');
  await writeFile(join(base, 'dist-private', 'index.html'), 'SECRET');
  await writeFile(join(root, 'index.html'), 'HOME');
  await writeFile(join(root, 'nested', 'index.html'), 'NESTED');
  await writeFile(join(root, 'hello world.txt'), 'SPACE');
  await writeFile(join(root, 'á.txt'), 'UNICODE');
  await writeFile(join(root, 'app.js'), 'SCRIPT');
  await writeFile(join(root, 'data.json'), '{}');
  await writeFile(join(root, 'image.png'), Buffer.from([0, 1, 2]));
  await mkdir(join(root, 'empty'));
  const server = createPreviewServer(root).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await rm(base, { recursive: true, force: true });
  });

  await t.test('preserves root, base prefix, directories, query strings, encodings and MIME', async () => {
    for (const [path, body] of [
      ['/', 'HOME'], ['/sindical-federado', 'HOME'], ['/sindical-federado/', 'HOME'],
      ['/nested', 'NESTED'], ['/nested/', 'NESTED'], ['/sindical-federado/nested/?q=%ZZ', 'NESTED'],
      ['/hello%20world.txt', 'SPACE'], ['/%C3%A1.txt', 'UNICODE'], ['/app.js?cache=1', 'SCRIPT']
    ]) {
      const response = await request(server, path);
      assert.equal(response.status, 200, path);
      assert.equal(response.body, body, path);
    }
    assert.equal((await request(server, '/')).headers['content-type'], 'text/html; charset=utf-8');
    assert.equal((await request(server, '/app.js')).headers['content-type'], 'text/javascript');
    assert.equal((await request(server, '/data.json')).headers['content-type'], 'application/json');
    assert.equal((await request(server, '/image.png')).headers['content-type'], 'application/octet-stream');
    assert.equal((await request(server, '/', 'HEAD')).body, '');
    for (const path of ['/missing', '/empty/', '/sindical-federado-other/']) {
      assert.equal((await request(server, path)).status, 404, path);
    }
  });

  await t.test('rejects traversal before normalization and never decodes twice', async () => {
    for (const path of [
      '/../secret.txt', '/%2e%2e/secret.txt', '/.%2e/secret.txt', '/%2e%2e%2fsecret.txt',
      '/nested/../../secret.txt', '/sindical-federado/../secret.txt',
      '/sindical-federado/%2e%2e/secret.txt', '/../dist-private/index.html',
      '/%252e%252e%252fsecret.txt'
    ]) {
      const response = await request(server, path);
      assert.equal(response.status, 404, path);
      assert.ok(!response.body.includes('SECRET'), path);
    }
  });

  await t.test('malformed paths return 400 and server stays healthy', async () => {
    for (const path of ['/%', '/%ZZ', '/%C0%AF', '/%E0%A4%A', '/%00', '/%0a', '/..%5csecret.txt', '/C:%5csecret.txt', '//host/secret.txt', 'http://host/secret.txt', '/file.txt%3Astream']) {
      assert.equal((await request(server, path)).status, 400, path);
      assert.equal((await request(server, '/')).status, 200);
    }
  });

  await t.test('external directory links and prefix siblings are blocked; internal links work', async () => {
    // Junctions exercise Windows reparse points without Developer Mode privileges.
    const type = process.platform === 'win32' ? 'junction' : 'dir';
    await symlink(join(base, 'dist-private'), join(root, 'escape-dir'), type);
    await symlink(join(root, 'nested'), join(root, 'inside-dir'), type);
    for (const path of ['/escape-dir', '/escape-dir/', '/escape-dir/index.html', '/sindical-federado/escape-dir/']) {
      assert.equal((await request(server, path)).status, 404, path);
    }
    assert.equal((await request(server, '/inside-dir/')).body, 'NESTED');
  });

  await t.test('file and directory-index symlinks are confined', async t => {
    try {
      await symlink(join(base, 'secret.txt'), join(root, 'escape-file.txt'), 'file');
    } catch (error) {
      if (process.platform !== 'win32' || error.code !== 'EPERM') throw error;
      t.skip('Windows requires Developer Mode or symlink privileges for file links; directory junction tests still run.');
      return;
    }
    await mkdir(join(root, 'index-escape'));
    await symlink(join(base, 'secret.txt'), join(root, 'index-escape', 'index.html'), 'file');
    await symlink(join(root, 'app.js'), join(root, 'inside-file.js'), 'file');
    await symlink(join(base, 'nonexistent'), join(root, 'broken'), 'file');
    for (const path of ['/escape-file.txt', '/index-escape/', '/broken']) {
      assert.equal((await request(server, path)).status, 404, path);
    }
    assert.equal((await request(server, '/inside-file.js')).body, 'SCRIPT');
  });
});
