import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { validateArticle } from '../src/editorial-model.js';

const fail = (status, message) => Object.assign(new Error(message), { status });
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers } });
const validRepo = value => /^[\w.-]+\/[\w.-]+$/.test(value || '');
const username = value => /^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i.test(value || '');
export function seal(value, secret) {
  const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', createHash('sha256').update(secret).digest(), iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(value)), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url');
}
export function unseal(value, secret) {
  try {
    const data = Buffer.from(value || '', 'base64url');
    const cipher = createDecipheriv('aes-256-gcm', createHash('sha256').update(secret).digest(), data.subarray(0, 12));
    cipher.setAuthTag(data.subarray(12, 28));
    const session = JSON.parse(Buffer.concat([cipher.update(data.subarray(28)), cipher.final()]));
    return session.exp > Date.now() ? session : null;
  } catch { return null; }
}
export function createEditorialHandler(env, fetcher = fetch) {
  const origin = (() => { try { return new URL(env.EDITOR_ORIGIN).origin; } catch { return ''; } })();
  const ready = origin.startsWith('https:') && validRepo(env.PUBLIC_REPO) && username(env.EDITOR_OWNER) && env.SESSION_SECRET?.length >= 32 && env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET;
  const cookies = request => Object.fromEntries((request.headers.get('cookie') || '').split(';').map(part => part.trim().split(/=(.*)/s).slice(0, 2)));
  const cookie = (name, value, age) => `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}`;
  const redirect = (url, setCookie) => new Response(null, { status: 302, headers: { location: url, 'cache-control': 'no-store', ...(setCookie ? { 'set-cookie': setCookie } : {}) } });
  async function github(token, path, options = {}) {
    const response = await fetcher(`https://api.github.com${path}`, {
      ...options, headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'content-type': 'application/json', 'X-GitHub-Api-Version': '2022-11-28' }, signal: AbortSignal.timeout(20000)
    });
    if (response.status === 404 && options.optional) return null;
    if (!response.ok) throw fail([409, 422].includes(response.status) ? 409 : 502, [409, 422].includes(response.status) ? 'Hay cambios de otra persona. Recarga la noticia antes de volver a guardar.' : 'No se pudo completar la operación en GitHub. Comprueba el acceso y vuelve a intentarlo.');
    return response.status === 204 ? {} : response.json();
  }
  const contentsPath = (repo, path) => `/repos/${repo}/contents/${path}`;
  async function read(token, repo, path) {
    const value = await github(token, contentsPath(repo, path), { optional: true });
    if (!value) return null;
    const blob = value.content ? value : await github(token, `/repos/${repo}/git/blobs/${value.sha}`);
    return { value: JSON.parse(Buffer.from(blob.content, 'base64').toString('utf8')), sha: value.sha };
  }
  async function write(token, repo, path, value, sha, message) {
    const result = await github(token, contentsPath(repo, path), { method: 'PUT', body: JSON.stringify({ message, content: Buffer.from(JSON.stringify(value, null, 2) + '\n').toString('base64'), ...(sha ? { sha } : {}) }) });
    return result.content.sha;
  }
  async function members(token) {
    const settings = await read(token, env.PUBLIC_REPO, 'config/editorial-access.json');
    return { users: [env.EDITOR_OWNER.toLowerCase(), ...(settings?.value.users || []).filter(name => username(name) && name.toLowerCase() !== env.EDITOR_OWNER.toLowerCase()).slice(0, 1).map(name => name.toLowerCase())], sha: settings?.sha };
  }
  async function repositories(token) {
    const pub = await github(token, `/repos/${env.PUBLIC_REPO}`);
    if (pub.private || !pub.permissions?.push) throw fail(403, 'Tu cuenta necesita permiso de escritura en el repositorio público de la filial.');
    return { pub };
  }
  async function body(request) {
    const raw = await request.text();
    if (Buffer.byteLength(raw) > 4000000) throw fail(413, 'La imagen es demasiado grande. Elige otra o redúcela.');
    try { return JSON.parse(raw); } catch { throw fail(400, 'No se ha podido leer el contenido enviado.'); }
  }
  function imageData(data) {
    if (!data) return null;
    const match = data.match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/);
    if (!match) throw fail(400, 'Usa una imagen PNG, JPG o WebP.');
    const buffer = Buffer.from(match[2], 'base64');
    const hex = buffer.subarray(0, 12).toString('hex');
    if (buffer.length > 2000000 || !(match[1] === 'png' && hex.startsWith('89504e470d0a1a0a') || match[1] === 'jpeg' && hex.startsWith('ffd8ff') || match[1] === 'webp' && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP')) throw fail(400, 'La imagen no es válida o supera 2 MB.');
    return { content: match[2], ext: match[1] === 'jpeg' ? 'jpg' : match[1] };
  }
  async function publicCommit(token, repo, files, message, metadata) {
    const ref = await github(token, `/repos/${repo}/git/ref/heads/${metadata.default_branch}`);
    const parent = await github(token, `/repos/${repo}/git/commits/${ref.object.sha}`);
    const tree = [];
    for (const file of files) {
      if (Object.hasOwn(file, 'expectedSha')) {
        const snapshot = await github(token, `${contentsPath(repo, file.path)}?ref=${ref.object.sha}`, { optional: true });
        if ((snapshot?.sha || null) !== file.expectedSha) throw fail(409, 'La noticia cambió mientras la preparabas. Recarga antes de continuar.');
      }
      if (file.sha === null) { tree.push({ path: file.path, mode: '100644', type: 'blob', sha: null }); continue; }
      const blob = await github(token, `/repos/${repo}/git/blobs`, { method: 'POST', body: JSON.stringify({ content: file.content, encoding: file.encoding || 'utf-8' }) });
      tree.push({ path: file.path, mode: '100644', type: 'blob', sha: blob.sha });
    }
    const newTree = await github(token, `/repos/${repo}/git/trees`, { method: 'POST', body: JSON.stringify({ base_tree: parent.tree.sha, tree }) });
    const commit = await github(token, `/repos/${repo}/git/commits`, { method: 'POST', body: JSON.stringify({ message, tree: newTree.sha, parents: [ref.object.sha] }) });
    await github(token, `/repos/${repo}/git/refs/heads/${metadata.default_branch}`, { method: 'PATCH', body: JSON.stringify({ sha: commit.sha, force: false }) });
    return commit.sha;
  }
  return async request => {
    try {
      const url = new URL(request.url), route = url.pathname.replace(/^\/api\/editorial/, '') || '/';
      if (route === '/health' && request.method === 'GET') return json({ configured: Boolean(ready), privateDrafts: false });
      if (!ready) return json({ error: 'La publicación aún no está conectada. Puedes seguir guardando borradores en este dispositivo.' }, 503);
      if (url.origin !== origin) throw fail(403, 'Este acceso debe realizarse desde el panel configurado.');
      if (route === '/login' && request.method === 'GET') {
        const state = randomBytes(24).toString('hex');
        const auth = new URL('https://github.com/login/oauth/authorize');
        auth.search = new URLSearchParams({ client_id: env.GITHUB_CLIENT_ID, redirect_uri: `${origin}/api/editorial/callback`, scope: 'public_repo', state }).toString();
        return redirect(auth.href, cookie('editor_state', seal({ state, exp: Date.now() + 600000 }, env.SESSION_SECRET), 600));
      }
      if (route === '/callback' && request.method === 'GET') {
        const saved = unseal(cookies(request).editor_state, env.SESSION_SECRET), state = url.searchParams.get('state') || '';
        if (!saved || saved.state.length !== state.length || !timingSafeEqual(Buffer.from(saved.state), Buffer.from(state)) || !url.searchParams.get('code')) throw fail(403, 'El acceso ha caducado. Vuelve a pulsar Entrar.');
        const response = await fetcher('https://github.com/login/oauth/access_token', { method: 'POST', headers: { accept: 'application/json', 'content-type': 'application/json' }, body: JSON.stringify({ client_id: env.GITHUB_CLIENT_ID, client_secret: env.GITHUB_CLIENT_SECRET, code: url.searchParams.get('code'), redirect_uri: `${origin}/api/editorial/callback` }), signal: AbortSignal.timeout(20000) });
        const result = await response.json();
        if (!response.ok || !result.access_token) throw fail(403, 'No se pudo autorizar la cuenta. Vuelve a entrar.');
        const user = await github(result.access_token, '/user');
        await repositories(result.access_token);
        if (!(await members(result.access_token)).users.includes(user.login.toLowerCase())) throw fail(403, 'Esta cuenta no está autorizada para publicar.');
        const headers = new Headers({ location: `${origin}/publicar/`, 'cache-control': 'no-store' });
        headers.append('set-cookie', cookie('editor_state', '', 0));
        headers.append('set-cookie', cookie('editor_session', seal({ token: result.access_token, login: user.login.toLowerCase(), exp: Date.now() + 28800000 }, env.SESSION_SECRET), 28800));
        return new Response(null, { status: 302, headers });
      }
      if (!['GET', 'POST', 'PUT', 'DELETE'].includes(request.method)) throw fail(405, 'Acción no admitida.');
      if (request.method !== 'GET' && request.headers.get('origin') !== origin) throw fail(403, 'La petición no procede de este panel.');
      if (route === '/logout' && request.method === 'POST') return json({ ok: true }, 200, { 'set-cookie': cookie('editor_session', '', 0) });
      const session = unseal(cookies(request).editor_session, env.SESSION_SECRET);
      if (!session) throw fail(401, 'Entra con tu cuenta para publicar.');
      const metadata = await repositories(session.token), access = await members(session.token);
      if (!access.users.includes(session.login)) throw fail(403, 'Tu acceso al panel ha sido retirado.');
      const token = session.token, repo = env.PUBLIC_REPO;
      if (route === '/session' && request.method === 'GET') return json({ login: session.login, localDrafts: true, owner: session.login === env.EDITOR_OWNER.toLowerCase(), members: access.users, publicHistory: true });
      const config = await read(token, repo, 'config/site.json');
      if (route === '/settings' && request.method === 'GET') return json({ config: config.value, revision: config.sha, members: access.users });
      if (route === '/settings' && request.method === 'PUT') {
        if (session.login !== env.EDITOR_OWNER.toLowerCase()) throw fail(403, 'Solo la persona responsable puede cambiar la configuración.');
        const input = await body(request);
        if (input.revision !== config.sha) throw fail(409, 'La configuración cambió. Recárgala antes de guardar.');
        const next = { ...config.value };
        for (const key of ['name', 'shortName', 'description']) next[key] = String(input.config[key] || '').trim().slice(0, key === 'description' ? 240 : 100);
        if (!next.name || !next.shortName) throw fail(400, 'Completa el nombre del sindicato.');
        next.theme = { ...config.value.theme };
        for (const key of ['primary', 'ink', 'paper', 'accent']) {
          const value = input.config.theme?.[key];
          if (value !== undefined) { if (!/^#[a-f\d]{6}$/i.test(value)) throw fail(400, 'Selecciona un color válido.'); next.theme[key] = value; }
        }
        if (!Array.isArray(input.config.feeds) || input.config.feeds.length > 10) throw fail(400, 'Puedes configurar hasta diez fuentes RSS.');
        next.feeds = input.config.feeds.map(feed => {
          const url = new URL(feed.url); if (url.protocol !== 'https:' || url.username || url.password) throw fail(400, 'Las fuentes deben usar enlaces HTTPS.');
          return { name: String(feed.name).slice(0, 100), url: url.href, type: feed.type === 'sb-html' ? 'sb-html' : 'rss', enabled: Boolean(feed.enabled), limit: 24 };
        });
        next.publishing = { ...next.publishing, editorUrl: `${origin}/publicar/` };
        const logo = imageData(input.config.logoData);
        let revision;
        if (logo) {
          next.logo = `/images/editorial/logo.${logo.ext}`;
          await publicCommit(token, repo, [{ path: `static${next.logo}`, content: logo.content, encoding: 'base64' }, { path: 'config/site.json', content: JSON.stringify(next, null, 2) + '\n', expectedSha: config.sha }], 'Actualizar configuración y logotipo de la filial', metadata.pub);
          revision = (await read(token, repo, 'config/site.json')).sha;
        } else revision = await write(token, repo, 'config/site.json', next, config.sha, 'Actualizar configuración de la filial');
        return json({ revision });
      }
      if (route === '/members' && request.method === 'PUT') {
        if (session.login !== env.EDITOR_OWNER.toLowerCase()) throw fail(403, 'Solo la persona responsable puede autorizar otra cuenta.');
        const input = await body(request), name = String(input.login || '').trim().toLowerCase();
        if (name && (!username(name) || name === session.login)) throw fail(400, 'Introduce la cuenta de GitHub de la segunda persona.');
        // Repository invitations are managed in GitHub; panel access is a separate allowlist.
        await write(token, env.PUBLIC_REPO, 'config/editorial-access.json', { users: name ? [name] : [] }, access.sha, 'Actualizar acceso al panel editorial');
        return json({ members: [env.EDITOR_OWNER.toLowerCase(), ...(name ? [name] : [])], note: 'La segunda persona necesita también acceso de escritura a el repositorio público. Retirar acceso aquí no retira sus permisos en GitHub.' });
      }
      if (route === '/articles' && request.method === 'GET') {
        const list = async (targetRepo, dir) => {
          const files = await github(token, contentsPath(targetRepo, dir), { optional: true }) || [];
          const articles = [];
          for (let i = 0; i < files.length; i += 5) articles.push(...await Promise.all(files.slice(i, i + 5).filter(file => /^[a-z0-9-]+\.json$/.test(file.name)).map(async file => { const result = await read(token, targetRepo, `${dir}/${file.name}`); return { ...result.value, revision: result.sha }; })));
          return articles;
        };
        const published = await list(repo, 'content/editorial');
        return json({ drafts: [], published });
      }
      const match = route.match(/^\/(publish|withdraw)\/([a-z0-9][a-z0-9-]{0,79})$/);
      if (match) {
        const [, action, id] = match, input = await body(request);
        const publicPath = `content/editorial/${id}.json`;
        if (['publish', 'withdraw'].includes(action) && request.method === 'POST') {
          const current = await read(token, repo, publicPath);
          if ((current?.sha || null) !== (input.publicRevision || null)) throw fail(409, 'La versión publicada cambió. Recarga antes de continuar.');
          if (action === 'withdraw') {
            if (!current) throw fail(404, 'Esta noticia no está publicada.');
            const commit = await publicCommit(token, repo, [{ path: publicPath, sha: null, expectedSha: current.sha }], `Retirar noticia ${id}`, metadata.pub);
            return json({ commit, status: 'pending', historyRemains: true });
          }
          if (input.acknowledgePublicHistory !== true) throw fail(400, 'Confirma que entiendes que la publicación quedará en el historial público.');
          const taxonomy = await read(token, repo, 'config/taxonomy.json');
          let article; try { article = validateArticle({ ...input.article, id }, taxonomy.value.categories.map(item => item.code), true); } catch (error) { throw fail(400, error.message); }
          // Stable, unique slug; editing the title never changes an existing URL.
          article.slug = current?.value.slug || (id.length < 60 ? `${article.slug.slice(0, 79 - id.length)}-${id}` : id);
          const image = imageData(input.article.imageData), files = [];
          for (const attachment of article.attachments) {
            const original = input.article.attachments.find(item => item.name === attachment.name);
            const embedded = imageData(original.data);
            if (!embedded || !attachment.alt.trim()) throw fail(400, 'Revisa la descripción y el archivo de las imágenes interiores.');
            const path = `/images/editorial/${id}-${attachment.name}`;
            files.push({ path: `static${path}`, content: embedded.content, encoding: 'base64' });
            article.body = article.body.replaceAll(`](media/${attachment.name})`, `](${path})`);
          }
          if (/\]\(media\//.test(article.body)) throw fail(400, 'Falta una imagen del artículo. Importa el ZIP completo.');
          article.attachments = [];
          if (image) { article.image = `/images/editorial/${id}.${image.ext}`; files.push({ path: `static${article.image}`, content: image.content, encoding: 'base64' }); }
          const social = imageData(input.article.socialImageData);
          if (social) { article.socialImage = `/images/editorial/${id}-social.${social.ext}`; files.push({ path: `static${article.socialImage}`, content: social.content, encoding: 'base64' }); }
          article.status = 'published';
          files.push({ path: publicPath, content: JSON.stringify(article, null, 2) + '\n', expectedSha: current?.sha || null });
          const commit = await publicCommit(token, repo, files, `Publicar noticia ${id}`, metadata.pub);
          return json({ commit, status: 'pending', url: `${config.value.baseUrl.replace(/\/$/, '')}/noticias/${article.slug}/` });
        }
      }
      if (route === '/deployment' && request.method === 'GET') {
        const sha = url.searchParams.get('commit');
        if (!/^[a-f0-9]{40}$/.test(sha || '')) throw fail(400, 'No se reconoce la publicación.');
        const runs = await github(token, `/repos/${repo}/actions/workflows/pages.yml/runs?head_sha=${sha}&per_page=5`);
        const run = runs.workflow_runs?.[0];
        return json({ status: !run ? 'pending' : run.status !== 'completed' ? 'pending' : run.conclusion === 'success' ? 'published' : 'failed', url: run?.html_url });
      }
      throw fail(404, 'No se reconoce esta acción.');
    } catch (error) {
      return json({ error: error.status ? error.message : 'No se ha podido completar la operación. Tu borrador local sigue disponible.' }, error.status || 500);
    }
  };
}
