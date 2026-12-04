import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exportPackage, importPackage, exportJSON, importJSON, zipFiles, importMarkdown, makeFeed, exportXML, raster } from '../src/article-package.js';
import { validateArticle, shareLinks } from '../src/editorial-model.js';
import { renderBody } from '../src/editorial-render.js';
import { createEditorialHandler, seal, unseal } from '../server/editorial.js';
import { configureInstance } from './configure-instance.mjs';
import { parseFeed, fetchFeedText, MAX_FEED_BYTES } from '../src/feed-import.js';

const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
const article = { id: '649a8c52-7092-419b-b17e-52763556a201', title: 'Jornada y conciliación', slug: 'jornada-y-conciliacion', summary: 'Información para la plantilla.', author: 'Sección sindical', category: 'jornada', date: '2026-12-04', body: '## Acuerdo\n\nTexto **destacado**.\n\n- Primer punto\n- Segundo punto', tags: ['jornada', 'convenio'], imageData: png, imageAlt: 'Asamblea de la plantilla', sourceUrl: 'https://sindicato.example/noticia', sourceName: 'Sindicato' };

test('ZIP preserves article, provenance and raster images; no credentials or public revision travel', async () => {
  const zip = exportPackage({ ...article, token: 'SECRET', publicRevision: 'old', socialImageData: png, status: 'published' });
  const restored = await importPackage(await zip.arrayBuffer());
  for (const key of ['title','body','summary','sourceUrl','sourceName','imageData']) assert.equal(restored[key], article[key]);
  assert.equal(restored.socialImageData, png); assert.equal(restored.status, 'draft');
  assert.equal(restored.token, undefined); assert.equal(restored.publicRevision, undefined);
});
test('JSON Feed export is versioned, lossless for text and embedded images', () => {
  const feed = JSON.parse(exportJSON(article));
  assert.equal(feed.version, 'https://jsonfeed.org/version/1.1'); assert.equal(feed.items[0].content_text, article.body);
  assert.equal(importJSON(JSON.stringify(feed)).imageData, png);
  assert.equal(importJSON(JSON.stringify(feed)).body, article.body);
  assert.throws(() => importJSON(JSON.stringify({ ...feed, version: 'unsupported' })), /compatible/);
  feed.items[0]._sindical.version = 2; assert.throws(() => importJSON(JSON.stringify(feed)), /compatible/);
});
test('ZIP rejects traversal, duplicate/unknown paths, corrupt CRC and missing files', async () => {
  const badPath = await zipFiles({ '../secret': 'bad', 'feed.json': JSON.stringify(makeFeed(article)) }).arrayBuffer();
  await assert.rejects(() => importPackage(badPath), /rutas/);
  const corrupt = new Uint8Array(await exportPackage(article).arrayBuffer()); corrupt[50] ^= 1;
  await assert.rejects(() => importPackage(corrupt.buffer), /dañado|rutas|ZIP/);
  const missing = await zipFiles({ 'feed.json': JSON.stringify(makeFeed(article, { imageData: { path: 'media/featured.png', mime: 'image/png' } })) }).arrayBuffer();
  await assert.rejects(() => importPackage(missing), /imagen/);
});
test('unsafe image formats, XSS, invalid dates and missing topic are rejected or escaped', () => {
  assert.throws(() => raster('data:image/svg+xml;base64,PHN2Zz4='), /admitida/);
  assert.throws(() => validateArticle({ ...article, date: '2026-02-31' }, ['jornada'], true), /fecha/);
  assert.throws(() => validateArticle({ ...article, category: 'unknown' }, ['jornada'], true), /tema/);
  assert.throws(() => validateArticle({ ...article, id: '../escape' }), /identificador/);
  assert.throws(() => validateArticle({ ...article, sourceUrl: 'javascript:alert(1)' }), /enlace/);
  assert.ok(!renderBody('<img src=x onerror=alert(1)>').includes('<img'));
  assert.ok(!renderBody('[bad](javascript:alert(1))').includes('<a'));
});
test('Markdown import never imports executable metadata; XML is valid escaped text', () => {
  const restored = importMarkdown('---\ntitle: Hola\nstatus: published\nauthor: Una persona\ntags: [jornada, convenio]\n---\n\nTexto');
  assert.equal(restored.status, 'draft'); assert.equal(restored.title, 'Hola');
  assert.equal(importMarkdown('Texto sin cabecera').body, 'Texto sin cabecera');
  assert.ok(exportXML({ ...article, title: '<script>&' }).includes('&lt;script&gt;&amp;'));
});
test('sharing opens WhatsApp or the configured mail client with encoded content', () => {
  const links = shareLinks('Salarios & permisos', 'https://example.org/a?x=1&y=2');
  assert.equal(new URL(links.whatsapp).searchParams.get('text'), 'Salarios & permisos\nhttps://example.org/a?x=1&y=2');
  assert.ok(links.email.startsWith('mailto:?subject=Salarios%20%26%20permisos&body='));
});
test('installation derives Pages paths safely and keeps secrets outside public configuration', () => {
  const config = configureInstance({ links: {}, theme: {}, feeds: [] }, { GITHUB_REPOSITORY: 'filial/noticias', SITE_NAME: 'Filial de prueba', RSS_URL: 'https://sindicato.example/feed/', SESSION_SECRET: 'not-public' });
  assert.equal(config.baseUrl, 'https://filial.github.io/noticias'); assert.equal(config.basePath, '/noticias');
  assert.equal(config.name, 'Filial de prueba'); assert.equal(config.SESSION_SECRET, undefined);
  assert.equal(config.feeds[0].url, 'https://sindicato.example/feed/');
  assert.equal(configureInstance(config, { GITHUB_REPOSITORY: 'filial/filial.github.io', SITE_NAME: 'Filial' }).basePath, '');
  assert.throws(() => configureInstance(config, { GITHUB_REPOSITORY: 'filial/noticias', SITE_NAME: 'Filial', RSS_URL: 'javascript:alert(1)' }), /HTTPS/);
});
test('JSON Feed import preserves supplied text, provenance and deduplicates valid links', () => {
  const items = parseFeed(JSON.stringify({version:'https://jsonfeed.org/version/1.1', title:'Sindicato',items:[
    {title:'Jornada',url:'/noticia',content_text:'Texto completo con 1 < 2 y 3 > 2.',summary:'Resumen'},
    {title:'Duplicada',url:'/noticia',content_text:'Otra copia'},
    {title:'Sin enlace',content_text:'No se importa'},
    {title:'Peligrosa',url:'javascript:alert(1)',content_text:'No se importa'}
  ]}), 'https://sindicato.example/feed/');
  assert.equal(items.length,1); assert.equal(items[0].url,'https://sindicato.example/noticia');
  assert.equal(items[0].fullText,'Texto completo con 1 < 2 y 3 > 2.');assert.equal(items[0].source,'Sindicato');
  assert.equal(parseFeed(JSON.stringify({version:'https://jsonfeed.org/version/1.1',title:'Fuente',items:[{title:'Archivo local',url:'https://sindicato.example/articulo',content_text:'Texto'}]}))[0].title,'Archivo local');
  assert.throws(()=>parseFeed('{bad'),/JSON/);
  assert.throws(()=>parseFeed(JSON.stringify({version:'wrong',items:[]})),/reconoce/);
  assert.throws(()=>parseFeed('x'.repeat(MAX_FEED_BYTES+1)),/2 MB/);
});
test('RSS download is explicit, omits credentials/referrer and enforces a streaming size limit', async () => {
  let call;
  const result=await fetchFeedText('https://sindicato.example/feed/',async (url,options)=>{call={url,options};return new Response('RSS de prueba');});
  assert.equal(result,'RSS de prueba');assert.equal(call.options.credentials,'omit');assert.equal(call.options.referrerPolicy,'no-referrer');
  await assert.rejects(()=>fetchFeedText('http://sindicato.example/feed/'),/https/);
  await assert.rejects(()=>fetchFeedText('https://user:pass@sindicato.example/feed/'),/https/);
  await assert.rejects(()=>fetchFeedText('https://sindicato.example/feed/',async()=>new Response('x'.repeat(MAX_FEED_BYTES+1))),/2 MB/);
});

const env = { EDITOR_ORIGIN: 'https://editor.example', PUBLIC_REPO: 'owner/site', EDITOR_OWNER: 'owner', SESSION_SECRET: 'a'.repeat(48), GITHUB_CLIENT_ID: 'client', GITHUB_CLIENT_SECRET: 'secret' };
const request = (path, options = {}) => new Request(`${env.EDITOR_ORIGIN}/api/editorial${path}`, options);
test('sessions are encrypted, authenticated and expire; changing secret revokes access', () => {
  const value = seal({ token: 'PRIVATE_TOKEN', login: 'owner', exp: Date.now() + 10000 }, env.SESSION_SECRET);
  assert.ok(!value.includes('PRIVATE_TOKEN')); assert.equal(unseal(value, env.SESSION_SECRET).login, 'owner');
  assert.equal(unseal(value, 'different'), null); assert.equal(unseal(value.slice(0, -4) + 'abcd', env.SESSION_SECRET), null);
  assert.equal(unseal(seal({ exp: 1 }, env.SESSION_SECRET), env.SESSION_SECRET), null);
});
test('unconfigured service makes no GitHub request and does not accept drafts', async () => {
  const handler = createEditorialHandler({}, () => { throw new Error('must not fetch'); });
  assert.deepEqual(await (await handler(request('/health'))).json(), { configured: false, privateDrafts: false });
  assert.equal((await handler(request('/drafts/abc', { method: 'PUT', body: '{}' }))).status, 503);
});
test('publication requires session, exact origin and an allowed user', async () => {
  const handler = createEditorialHandler(env, () => { throw new Error('must not fetch'); });
  assert.equal((await handler(request('/session'))).status, 401);
  assert.equal((await handler(request('/publish/test', { method: 'POST', headers: { origin: 'https://evil.example' }, body: '{}' }))).status, 403);
  assert.equal((await handler(new Request('https://evil.example/api/editorial/session'))).status, 403);
  assert.equal((await handler(request('/callback?code=x&state=y'))).status, 403);
  const login = await handler(request('/login')); assert.equal(login.status, 302);
  assert.equal(new URL(login.headers.get('location')).searchParams.get('scope'), 'public_repo');
  assert.match(login.headers.get('set-cookie'), /HttpOnly; Secure; SameSite=Lax/);
});
test('OAuth callback binds state and returns an encrypted session without exposing the token', async () => {
  const fetcher = async url => {
    const path = new URL(url).pathname;
    if (path === '/login/oauth/access_token') return Response.json({ access_token: 'oauth-private-token' });
    if (path === '/user') return Response.json({ login: 'owner' });
    if (path === '/repos/owner/site') return Response.json({ private: false, permissions: { push: true } });
    if (path.endsWith('/config/editorial-access.json')) return new Response('', { status: 404 });
    throw new Error('Unexpected request');
  };
  const handler = createEditorialHandler(env, fetcher), login = await handler(request('/login'));
  const state = new URL(login.headers.get('location')).searchParams.get('state');
  const stateCookie = login.headers.get('set-cookie').split(';')[0];
  const result = await handler(request(`/callback?code=one-use-code&state=${state}`, { headers: { cookie: stateCookie } }));
  assert.equal(result.status, 302); assert.equal(result.headers.get('location'), 'https://editor.example/publicar/');
  const cookies = result.headers.get('set-cookie'); assert.ok(!cookies.includes('oauth-private-token'));
  assert.match(cookies, /editor_session=/); assert.match(cookies, /HttpOnly; Secure; SameSite=Lax/);
  assert.equal((await handler(request('/callback?code=x&state=wrong', { headers: { cookie: stateCookie } }))).status, 403);
});
test('deployment status waits for Pages rather than claiming that a commit is already public', async () => {
  const cookie = `editor_session=${seal({ token: 'test', login: 'owner', exp: Date.now() + 10000 }, env.SESSION_SECRET)}`;
  for (const [run, expected] of [[null, 'pending'], [{ status: 'in_progress' }, 'pending'], [{ status: 'completed', conclusion: 'failure' }, 'failed'], [{ status: 'completed', conclusion: 'success' }, 'published']]) {
    const handler = createEditorialHandler(env, async url => {
      const path = new URL(url).pathname;
      if (path === '/repos/owner/site') return Response.json({ private: false, permissions: { push: true } });
      if (path.endsWith('/config/editorial-access.json')) return new Response('', { status: 404 });
      if (path.endsWith('/config/site.json')) return Response.json({ sha: 'config', content: Buffer.from('{"baseUrl":"https://site.example"}').toString('base64') });
      if (path.endsWith('/actions/workflows/pages.yml/runs')) return Response.json({ workflow_runs: run ? [run] : [] });
      throw new Error('Unexpected request');
    });
    const response = await handler(request(`/deployment?commit=${'a'.repeat(40)}`, { headers: { cookie } }));
    assert.equal(response.status, 200); assert.equal((await response.json()).status, expected);
  }
});

function fixture({ user = 'owner', privateRepo = false, conflict = false, existing = null, snapshotConflict = false } = {}) {
  const calls = [], writes = [];
  const response = value => new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } });
  const fetcher = async (url, options = {}) => {
    const path = new URL(url).pathname, query = new URL(url).search; calls.push({ path, method: options.method || 'GET' });
    if (options.body) writes.push({ path, body: JSON.parse(options.body) });
    if (path === '/repos/owner/site') return response({ private: privateRepo, permissions: { push: true }, default_branch: 'main' });
    if (path.endsWith('/contents/config/editorial-access.json')) return new Response('', { status: 404 });
    if (path.endsWith('/contents/config/site.json')) return response({ sha: 'config-sha', content: Buffer.from(JSON.stringify({ baseUrl: 'https://site.example', feeds: [] })).toString('base64') });
    if (path.endsWith('/contents/config/taxonomy.json')) return response({ sha: 'taxonomy', content: Buffer.from(JSON.stringify({ categories: [{ code: 'jornada' }] })).toString('base64') });
    if (path.includes('/contents/content/editorial/')) {
      const current = query.includes('ref=') && snapshotConflict ? { sha: 'changed', value: article } : existing;
      return current ? response({ sha: current.sha, content: Buffer.from(JSON.stringify(current.value)).toString('base64') }) : new Response('', { status: 404 });
    }
    if (path.includes('/git/ref/heads/')) return response({ object: { sha: 'parent' } });
    if (path.endsWith('/git/commits/parent')) return response({ tree: { sha: 'base-tree' } });
    if (path.endsWith('/git/blobs')) return response({ sha: 'blob' });
    if (path.endsWith('/git/trees')) return response({ sha: 'tree' });
    if (path.endsWith('/git/commits')) return response({ sha: 'a'.repeat(40) });
    if (path.includes('/git/refs/heads/')) return conflict ? new Response('{}', { status: 422 }) : response({});
    throw new Error(`Unexpected request: ${path}`);
  };
  const cookie = `editor_session=${seal({ token: 'test-token', login: user, exp: Date.now() + 10000 }, env.SESSION_SECRET)}`;
  const publish = body => createEditorialHandler(env, fetcher)(request(`/publish/${article.id}`, { method: 'POST', headers: { origin: env.EDITOR_ORIGIN, cookie }, body: JSON.stringify(body) }));
  return { calls, writes, publish };
}
test('publishing commits only validated public fields and raster assets, atomically', async () => {
  const f = fixture(); const response = await f.publish({ article: { ...article, token: 'SECRET', socialImageData: png }, acknowledgePublicHistory: true });
  assert.equal(response.status, 200); const result = await response.json(); assert.equal(result.status, 'pending');
  const content = f.writes.filter(call => call.path.endsWith('/git/blobs')).map(call => call.body).find(body => body.encoding === 'utf-8');
  const saved = JSON.parse(content.content); assert.equal(saved.status, 'published'); assert.equal(saved.token, undefined); assert.equal(saved.imageData, undefined);
  assert.equal(saved.sourceUrl, article.sourceUrl); assert.ok(saved.socialImage.endsWith('-social.png')); assert.ok(saved.slug.length <= 80);
  assert.equal(f.writes.filter(call => call.path.endsWith('/git/commits')).length, 1);
  assert.equal(f.writes.find(call => call.path.includes('/git/refs/heads/')).body.force, false);
});
test('publication blocks unacknowledged history, unauthorized accounts, private target and stale revisions', async () => {
  assert.equal((await fixture().publish({ article })).status, 400);
  assert.equal((await fixture({ user: 'intruder' }).publish({ article, acknowledgePublicHistory: true })).status, 403);
  assert.equal((await fixture({ privateRepo: true }).publish({ article, acknowledgePublicHistory: true })).status, 403);
  assert.equal((await fixture({ existing: { sha: 'new', value: article } }).publish({ article, publicRevision: 'old', acknowledgePublicHistory: true })).status, 409);
  const race = fixture({ snapshotConflict: true }); assert.equal((await race.publish({ article, acknowledgePublicHistory: true })).status, 409);
  assert.ok(!race.writes.some(call => call.path.includes('/git/refs/')));
  assert.equal((await fixture({ conflict: true }).publish({ article, acknowledgePublicHistory: true })).status, 409);
});

test('portable package preserves multiple inline images and public commit resolves their paths', async () => {
  const attachment = {name:'inside.jpg',alt:'Foto interior',data:png};
  const input={...article,body:'![Foto interior](media/inside.jpg)',attachments:[attachment]};
  const restored=await importPackage(await exportPackage(input).arrayBuffer());
  assert.equal(restored.attachments[0].data,png);assert.equal(restored.body,input.body);
  const f=fixture();assert.equal((await f.publish({article:input,acknowledgePublicHistory:true})).status,200);
  const saved=JSON.parse(f.writes.filter(call=>call.path.endsWith('/git/blobs')).find(call=>call.body.encoding==='utf-8').body.content);
  assert.ok(saved.body.includes('/images/editorial/'));assert.ok(!saved.body.includes('](media/'));assert.deepEqual(saved.attachments,[]);
});
