import { parseFeed, fetchFeedText, MAX_FEED_BYTES } from './feed-import.js';
import { slugify, escapeHTML as esc, safeImage, validateArticle, articleMarkdown, shareLinks } from './editorial-model.js';
import { exportPackage, importPackage, exportJSON, importJSON, importMarkdown, exportXML } from './article-package.js';
import { renderBody, markdownFromEditor } from './editorial-render.js';
import { local, prepareImage, socialCard, download, dataBlob } from './editorial-storage.js';

const $ = selector => document.querySelector(selector), panel = $('#editor-panel');
const writerOnly = panel.dataset.mode === 'writer', form = $('#publisher'), editor = $('#article-body');
const root = new URL('../', import.meta.url), field = name => form.elements.namedItem(name);
let article, session = null, config = {}, sources = [], settingsRevision, published = [], busy = false, autoSave, pendingInstall;
let saveQueue = Promise.resolve(), settingsLogo = '';
const status = text => { $('#editor-status').textContent = text; };
const initialDate = () => { const date = new Date(); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`; };
const blank = () => ({ id: crypto.randomUUID(), title: '', summary: '', body: '', tags: [], date: initialDate(), category: '', author: writerOnly ? '' : config.name || '', image: '', imageAlt: '', imageData: '', socialImageData: '', publicRevision: null });
function capture() {
  const data = Object.fromEntries(new FormData(form));
  return { ...article, ...data, body: markdownFromEditor(editor), tags: [...new Set(data.tags.split(',').map(slugify).filter(Boolean))].slice(0, 12), updatedAt: new Date().toISOString() };
}
function fill(next) {
  clearTimeout(autoSave); article = { ...blank(), ...next };
  for (const name of ['title', 'summary', 'date', 'category', 'author', 'image', 'imageAlt']) field(name).value = article[name] || '';
  field('tags').value = (article.tags || []).join(', '); editor.innerHTML = renderBody(article.body || '', article.attachments || []);
  $('#compose-heading').textContent = article.title ? 'Editar noticia' : 'Nueva noticia';
  $('#save-status').textContent = article.updatedAt ? 'Borrador recuperado de este dispositivo' : 'Sin cambios';
  $('#source-credit').hidden = !article.sourceUrl;
  $('#source-credit').textContent = article.sourceUrl ? `Fuente: ${article.sourceName || article.sourceUrl}. Se conservará su enlace al publicar.` : '';
  updateImage(); suggestTags();
}
function updateImage() {
  const preview = $('#image-preview'), source = article.imageData || (!writerOnly ? safeImage(field('image').value) : '');
  preview.hidden = !source; if (source) preview.src = source; else preview.removeAttribute('src');
}
function tab(name) {
  for (const item of ['articles', 'compose', 'sources', 'settings']) $(`#tab-${item}`).hidden = item !== name;
  document.querySelectorAll('[data-tab]').forEach(button => { if (button.dataset.tab === name) button.setAttribute('aria-current', 'page'); else button.removeAttribute('aria-current'); });
  $('#article-preview').hidden = true; $('#publication-result').hidden = true;
}
async function saveDraft(announce = false) {
  const snapshot = capture();
  if (!snapshot.title && !snapshot.body && !snapshot.imageData && !snapshot.summary) return;
  saveQueue = saveQueue.catch(() => {}).then(async () => {
    await local('put', snapshot);
    if (article.id === snapshot.id) { article.updatedAt = snapshot.updatedAt; $('#save-status').textContent = `Guardado en este dispositivo a las ${new Date(snapshot.updatedAt).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })}`; }
    if (announce) status('Borrador guardado solo en este dispositivo. Descarga el ZIP para llevarlo a otro.');
  });
  return saveQueue;
}
function changed() { $('#save-status').textContent = 'Guardando en este dispositivo…'; clearTimeout(autoSave); autoSave = setTimeout(() => saveDraft().catch(error => { $('#save-status').textContent = 'No se pudo guardar'; status(error.message); }), 500); }
async function api(path, options = {}) {
  const response = await fetch(`/api/editorial${path}`, { credentials: 'same-origin', ...options, headers: { 'content-type': 'application/json' }, ...(options.body ? { body: JSON.stringify(options.body) } : {}) });
  let result; try { result = await response.json(); } catch { throw new Error('La publicación no está conectada en esta instalación. El borrador sigue en tu dispositivo.'); }
  if (!response.ok) throw new Error(result.error || 'No se pudo completar la operación.'); return result;
}
async function perform(button, action) {
  if (busy) return; busy = true;
  const controls = [...panel.querySelectorAll('button')], disabled = controls.map(control => control.disabled);
  controls.forEach(control => { control.disabled = true; }); panel.setAttribute('aria-busy', 'true');
  try { await action(); } catch (error) { status(error.message); }
  finally { controls.forEach((control, index) => { control.disabled = disabled[index]; }); panel.removeAttribute('aria-busy'); busy = false; }
}
const filename = ext => `${slugify(field('title').value) || 'borrador'}.${ext}`;
const card = () => socialCard(capture(), $('#share-card'), config);
async function listArticles() {
  const drafts = (await local('getAll')).sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  const list = $('#article-list'); list.replaceChildren();
  for (const [label, items, isPublished] of [['Borradores de este dispositivo', drafts, false], ['Publicadas desde este panel', published, true]]) {
    if (!items.length) continue;
    const heading = document.createElement('h3'); heading.textContent = label; list.append(heading);
    for (const item of items) {
      const row = document.createElement('div'); row.className = 'editor-row';
      row.innerHTML = `<div><h3>${esc(item.title || 'Sin título')}</h3><p>${esc(item.summary || 'Continúa escribiendo tu noticia.')}</p><small>${isPublished ? 'Publicada' : 'Borrador local'} · ${esc(item.date || '')}</small></div><div class="editor-row-actions"><button type="button">${isPublished ? 'Preparar corrección' : 'Continuar'}</button><button type="button">${isPublished ? 'Retirar de la web' : 'Eliminar borrador'}</button></div>`;
      const buttons = row.querySelectorAll('button');
      buttons[0].addEventListener('click', () => perform(buttons[0], async () => { await saveDraft(); fill({ ...item, publicRevision: isPublished ? item.revision : item.publicRevision }); tab('compose'); field('title').focus(); }));
      buttons[1].addEventListener('click', () => perform(buttons[1], async () => {
        if (!confirm(isPublished ? '¿Retirar esta noticia? Sus versiones anteriores permanecerán en el historial público de GitHub.' : '¿Eliminar este borrador del dispositivo? Descarga un ZIP primero si quieres conservarlo.')) return;
        if (isPublished) { const result = await api(`/withdraw/${item.id}`, { method: 'POST', body: { publicRevision: item.revision } }); showPublication(result, '', true); }
        else { await local('delete', item.id); if (article.id === item.id) fill(blank()); await listArticles(); status('Borrador eliminado de este dispositivo.'); }
      })); list.append(row);
    }
  }
  if (!drafts.length && !published.length) list.innerHTML = '<p>Aún no hay noticias. Empieza una nueva o importa el artículo que hayas preparado en el redactor.</p>';
}
function suggestTags() {
  const selected = new Set(field('tags').value.split(',').map(slugify));
  const candidates = [...new Set([field('category').value, 'convenio', 'jornada', 'salarios', 'prevencion', 'permisos', ...(article.tags || [])])].filter(Boolean).filter(tag => !selected.has(tag));
  const target = $('#tag-suggestions'); target.replaceChildren();
  for (const tag of candidates.slice(0, 7)) { const button = document.createElement('button'); button.type = 'button'; button.textContent = `Añadir ${tag}`; button.addEventListener('click', () => { const tags = field('tags').value.split(',').map(slugify).filter(Boolean); if (tags.length >= 12) return status('Ya tienes doce palabras clave. Quita alguna antes de añadir otra.'); field('tags').value = [...new Set([...tags, tag])].join(', '); changed(); suggestTags(); }); target.append(button); }
}
async function importFile(file) {
  if (!file) return; if (file.size > 12000000) throw new Error('El archivo supera 12 MB.'); let next;
  if (/\.zip$/i.test(file.name)) next = await importPackage(await file.arrayBuffer());
  else if (/\.md$/i.test(file.name)) next = importMarkdown(await file.text());
  else if (/\.xml$/i.test(file.name)) {
    const text = await file.text(); if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw new Error('Este XML contiene declaraciones no admitidas.');
    const doc = new DOMParser().parseFromString(text, 'application/xml'), data = doc.getElementsByTagNameNS('urn:sindical:article:1', 'package')[0];
    if (doc.querySelector('parsererror') || !data) throw new Error('Importa un XML exportado por el redactor.'); next = importJSON(data.textContent);
  } else next = importJSON(await file.text());
  if ([...await local('getAll'), ...published].some(item => item.id === next.id)) next.id = crypto.randomUUID();
  await saveDraft(); fill({ ...next, publicRevision: null, status: 'draft' }); await saveDraft(); tab('compose');
  status('Artículo importado como borrador local. Revísalo antes de publicarlo.'); field('title').focus();
}
async function preview() {
  await saveDraft(); const data = capture(), image = data.imageData || (!writerOnly ? safeImage(data.image) : '');
  $('#md-preview').innerHTML = `<h2>${esc(data.title || 'Sin título')}</h2><p>${esc(data.summary)}</p>${image ? `<img src="${esc(image)}" alt="${esc(data.imageAlt)}">` : ''}${renderBody(data.body, data.attachments || [])}${data.sourceUrl ? `<p>Fuente: <a href="${esc(data.sourceUrl)}" target="_blank" rel="noopener noreferrer">${esc(data.sourceName || data.sourceUrl)}</a></p>` : ''}`;
  $('#article-preview').hidden = false; $('#article-preview').focus(); await card();
}

// Publication and settings use only this origin. The anonymous writer never calls them.
function renderSources() {
  const query = $('#source-search').value.toLocaleLowerCase('es'), target = $('#source-list'); target.replaceChildren();
  const items = sources.filter(item => `${item.title} ${item.source}`.toLocaleLowerCase('es').includes(query));
  for (const item of items.slice(0, 80)) {
    const row = document.createElement('div'); row.className = 'editor-row';
    row.innerHTML = `<div><small>${esc(item.source)} · ${esc(String(item.date).slice(0, 10))}</small><h3>${esc(item.title)}</h3><p>${esc(item.summary)}</p><a href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">Leer original</a></div><button type="button">${writerOnly ? 'Usar como base' : 'Preparar publicación'}</button>`;
    row.querySelector('button').addEventListener('click', event => perform(event.target, async () => {
      if ([...published, ...await local('getAll')].some(article => article.sourceUrl === item.url)) return status('Esta noticia ya tiene un borrador o publicación. Búscala en Mis noticias para evitar duplicados.');
      await saveDraft(); fill({ ...blank(), title: item.title, summary: String(item.summary).slice(0, 240), body: `${$('#feed-content-mode').value === 'full' && item.fullText ? item.fullText : item.summary}\n\n[Leer la noticia original](${item.url})`, sourceUrl: item.url, sourceName: item.source });
      await saveDraft(); tab('compose'); status('Borrador preparado con enlace a la fuente. Revisa el texto, el tema y los permisos antes de compartirlo o publicarlo.');
    })); target.append(row);
  }
  if (!items.length) target.innerHTML = writerOnly ? '<p>Pega una fuente o abre un RSS descargado para elegir una noticia.</p>' : '<p>No hay noticias disponibles. Revisa las fuentes configuradas o espera a la próxima actualización.</p>';
}
function renderFeeds(feeds) {
  const target = $('#feed-fields'); target.replaceChildren();
  for (const feed of feeds) {
    const row = document.createElement('div'); row.className = 'feed-field'; row.dataset.type = feed.type || 'rss';
    row.innerHTML = `<label>Nombre de la fuente<input data-feed="name" value="${esc(feed.name)}" required></label><label>Dirección RSS<input data-feed="url" type="url" value="${esc(feed.url)}" required></label><label><input data-feed="enabled" type="checkbox" ${feed.enabled ? 'checked' : ''}> Fuente activa</label><button type="button">Quitar fuente</button>`;
    row.querySelector('button').addEventListener('click', () => row.remove()); target.append(row);
  }
}
const feeds = () => [...$('#feed-fields').children].map(row => ({ name: row.querySelector('[data-feed=name]').value, url: row.querySelector('[data-feed=url]').value, enabled: row.querySelector('[data-feed=enabled]').checked, type: row.dataset.type }));
async function setupSettings() {
  const response = await api('/settings'); config = response.config; settingsRevision = response.revision;
  for (const name of ['name', 'shortName', 'description']) $('#settings-form').elements[name].value = config[name] || '';
  for (const key of ['primary','paper']) $('#settings-form').elements[key].value = config.theme?.[key] || (key === 'primary' ? '#a51d2d' : '#f7f3ea');
  renderFeeds(config.feeds || []); $('#members-panel').hidden = !session.owner; $('#members-list').textContent = `Responsable: ${response.members[0]}`;
  $('#second-member').value = response.members[1] || '';
  $('#settings-form').querySelectorAll('input,textarea,button').forEach(element => { element.disabled = !session.owner; });
  $('#settings-access').textContent = session.owner ? 'Estos datos y los nombres de las cuentas autorizadas quedarán en el historial público al guardarlos.' : 'Los cambios de configuración los hace la persona responsable.';
}
function sharing(title, url) {
  const links = shareLinks(title, url), target = $('#publication-sharing');
  target.innerHTML = `<div class="share-actions"><a class="button" href="${esc(links.whatsapp)}" target="_blank" rel="noopener noreferrer">Compartir por WhatsApp</a><a class="button secondary" href="${esc(links.email)}">Enviar por correo</a><button type="button" id="copy-public-link">Copiar enlace</button>${navigator.share ? '<button type="button" id="native-share">Compartir…</button>' : ''}</div><p><a href="${esc(url)}" target="_blank" rel="noopener noreferrer">Abrir noticia publicada</a></p><button type="button" id="published-card">Descargar imagen para compartir</button>`;
  $('#copy-public-link').addEventListener('click', async () => { try { await navigator.clipboard.writeText(url); status('Enlace copiado.'); } catch { status(`Copia este enlace: ${url}`); } });
  $('#native-share')?.addEventListener('click', () => navigator.share({ title, url }).catch(error => { if (error.name !== 'AbortError') status('Usa WhatsApp, correo o copia el enlace.'); }));
  $('#published-card').addEventListener('click', () => perform($('#published-card'), async () => download(dataBlob(await card()), filename('png')))); target.hidden = false;
}
async function showPublication(result, title, withdrawing = false) {
  $('#publication-result').hidden = false; $('#publication-result').focus(); $('#publication-sharing').hidden = true;
  $('#publication-heading').textContent = withdrawing ? 'Retirando la noticia…' : 'Publicando tu noticia…';
  $('#publication-message').textContent = 'Cambio guardado en GitHub. Esperando a que la web se actualice. Puedes seguir trabajando.'; let attempts = 0;
  async function poll() {
    try {
      const deployment = await api(`/deployment?commit=${result.commit}`);
      if (deployment.status === 'published') {
        $('#publication-heading').textContent = withdrawing ? 'La noticia se ha retirado' : 'Tu noticia ya está publicada';
        $('#publication-message').textContent = withdrawing ? 'Las versiones anteriores siguen en el historial público.' : 'Ya puedes compartirla con la plantilla.';
        if (!withdrawing) sharing(title, result.url); published = (await api('/articles')).published; await listArticles(); return;
      }
      if (deployment.status === 'failed') { $('#publication-heading').textContent = 'La web no pudo actualizarse'; $('#publication-message').textContent = 'El cambio está en GitHub, pero el despliegue falló. Avisa a quien instaló la web; tu borrador local sigue disponible.'; return; }
      if (++attempts < 40) setTimeout(poll, 8000); else $('#publication-message').textContent = 'La actualización sigue pendiente. Comprueba la web más tarde; todavía no confirmamos la publicación.';
    } catch (error) { $('#publication-message').textContent = `${error.message} Comprueba la web antes de compartir.`; }
  }
  setTimeout(poll, 4000);
}

form.addEventListener('submit', event => { event.preventDefault(); if (!session) return status('La publicación no está conectada o no has entrado. Descarga el ZIP y entrégalo a la persona que publica.'); if (form.reportValidity()) $('#publish-confirm').showModal(); });
$('#publish-confirm').addEventListener('close', () => {
  if ($('#publish-confirm').returnValue !== 'publish') return;
  perform($('#publish-article'), async () => {
    await saveDraft(); const data = capture(); data.socialImageData = await card();
    const result = await api(`/publish/${data.id}`, { method: 'POST', body: { article: data, publicRevision: data.publicRevision || null, acknowledgePublicHistory: true } });
    article = { ...data, publication: result }; await local('put', article); showPublication(result, data.title);
  });
});
for (const button of panel.querySelectorAll('[data-tab]')) button.addEventListener('click', () => perform(button, async () => { await saveDraft(); const name = button.dataset.tab; if (name === 'articles') await listArticles(); if (name === 'settings' && session) await setupSettings(); tab(name); }));
$('#new-article').addEventListener('click', () => perform($('#new-article'), async () => { await saveDraft(); fill(blank()); tab('compose'); field('title').focus(); }));
$('#save-draft').addEventListener('click', () => perform($('#save-draft'), () => saveDraft(true)));
$('#preview-article').addEventListener('click', () => perform($('#preview-article'), preview));
$('#close-preview').addEventListener('click', () => { $('#article-preview').hidden = true; editor.focus(); });
$('#image-upload').addEventListener('change', event => perform(event.target, async () => { if (!event.target.files[0]) return; article.imageData = await prepareImage(event.target.files[0]); field('image').value = ''; updateImage(); await saveDraft(); status('Imagen preparada y guardada en este dispositivo.'); }));
$('#remove-image').addEventListener('click', () => { article.imageData = ''; field('image').value = ''; $('#image-upload').value = ''; updateImage(); changed(); });
for (const id of ['import-draft', 'import-main']) $(`#${id}`).addEventListener('change', event => perform(event.target, async () => { await importFile(event.target.files[0]); event.target.value = ''; }));
$('#export-zip').addEventListener('click', () => perform($('#export-zip'), async () => { await saveDraft(); const data = capture(); data.socialImageData = await card(); download(exportPackage(data), filename('zip')); status('ZIP descargado con texto, datos e imágenes subidas. Puedes importarlo en otra instalación. Las imágenes de enlaces externos no se incluyen.'); }));
$('#download-md').addEventListener('click', () => { download(new Blob([articleMarkdown({ ...validateArticle(capture()), status: 'draft' })], { type: 'text/markdown;charset=utf-8' }), filename('md')); status('Markdown descargado sin imágenes adjuntas. Usa el ZIP para trasladarlo todo.'); });
$('#download-draft').addEventListener('click', () => download(new Blob([exportJSON(capture())], { type: 'application/feed+json' }), filename('json')));
$('#download-xml').addEventListener('click', () => download(new Blob([exportXML(capture())], { type: 'application/rss+xml' }), filename('xml')));
$('#download-card').addEventListener('click', () => perform($('#download-card'), async () => download(dataBlob(await card()), filename('png'))));
form.addEventListener('input', () => { changed(); suggestTags(); }); editor.addEventListener('input', changed); field('image').addEventListener('change', updateImage);
editor.addEventListener('paste', event => { event.preventDefault(); document.execCommand('insertText', false, event.clipboardData.getData('text/plain')); changed(); }); editor.addEventListener('drop', event => event.preventDefault());
for (const button of panel.querySelectorAll('[data-format]')) {
  button.addEventListener('mousedown', event => event.preventDefault());
  button.addEventListener('click', () => { editor.focus(); const command = button.dataset.format; if (command === 'link') { const value = prompt('Pega el enlace completo (https://…)'); if (!value) return; try { const url = new URL(value); if (!['https:', 'http:'].includes(url.protocol)) throw new Error(); document.execCommand('createLink', false, url.href); } catch { return status('Introduce un enlace que empiece por https:// o http://.'); } } else if (command === 'heading') document.execCommand('formatBlock', false, 'h2'); else document.execCommand(command, false); changed(); });
}
$('#source-search').addEventListener('input', renderSources);
$('#add-feed').addEventListener('click', () => { const current = feeds(); if (current.length >= 10) return status('Puedes añadir hasta diez fuentes.'); renderFeeds([...current, { name: '', url: '', enabled: true }]); });
$('#settings-form').addEventListener('submit', event => { event.preventDefault(); if (!session) return status('Entra con la cuenta responsable para cambiar la configuración.'); perform(event.submitter, async () => { const next = Object.fromEntries(new FormData(event.target)); next.feeds = feeds(); next.theme = {primary:next.primary,paper:next.paper}; next.logoData = settingsLogo; const result = await api('/settings', { method: 'PUT', body: { config: next, revision: settingsRevision } }); settingsRevision = result.revision; settingsLogo = ''; status('Configuración guardada. La web y las noticias RSS se actualizarán en el siguiente despliegue.'); }); });
$('#save-member').addEventListener('click', () => perform($('#save-member'), async () => { const result = await api('/members', { method: 'PUT', body: { login: $('#second-member').value } }); $('#members-list').textContent = `Personas autorizadas: ${result.members.join(', ')}`; status(result.note); }));
$('#logout').addEventListener('click', () => perform($('#logout'), async () => { await api('/logout', { method: 'POST' }); location.reload(); }));
window.addEventListener('beforeunload', event => { if ($('#save-status').textContent.startsWith('Guardando')) { event.preventDefault(); event.returnValue = ''; } });
window.addEventListener('beforeinstallprompt', event => { if (!writerOnly) return; event.preventDefault(); pendingInstall = event; $('#install-writer').hidden = false; });
$('#install-writer').addEventListener('click', async () => { if (pendingInstall) { await pendingInstall.prompt(); pendingInstall = null; $('#install-writer').hidden = true; } });

async function start() {
  fill(blank());
  if (writerOnly) {
    panel.querySelector('[data-tab=settings]').hidden = true; $('#publish-article').hidden = true;
    $('#connection-status').textContent = 'Redactor sin cuenta. Tu texto y tus imágenes no se envían a ningún servidor. Guarda un ZIP para trasladar el artículo.'; $('#account').hidden = true;
    if (location.protocol === 'file:') { $('#offline-status').textContent = 'Este archivo contiene el redactor completo y funciona sin conexión. Guarda tus artículos en ZIP como copia de seguridad.'; }
    else if ('serviceWorker' in navigator) {
      try { await navigator.serviceWorker.register('./sw.js'); await navigator.serviceWorker.ready; $('#offline-status').textContent = 'Redactor preparado para abrirse sin conexión en este navegador. Puedes añadirlo a la pantalla de inicio.'; }
      catch { $('#offline-status').textContent = 'No se pudo preparar el modo sin conexión. Descarga tu artículo y vuelve a abrir esta página con conexión.'; }
    } else $('#offline-status').textContent = 'Este navegador no admite instalación sin conexión. Puedes descargar tus artículos igualmente.';
  } else {
    const results = await Promise.allSettled([fetch(new URL('site-config.json', root)).then(response => response.json()), fetch(new URL('external-news.json', root)).then(response => response.json()), api('/health')]);
    if (results[0].status === 'fulfilled') config = results[0].value; if (results[1].status === 'fulfilled') sources = results[1].value;
    const connected = results[2].status === 'fulfilled' && results[2].value.configured;
    $('#connection-status').textContent = connected ? 'Los borradores se quedan en tu dispositivo. Entra cuando quieras publicar en la web de tu filial.' : 'Publicación sin conectar. Puedes preparar e importar artículos y descargar un ZIP. Pide a la persona responsable que conecte la publicación.';
    if (!connected && config.publishing?.editorUrl && new URL(config.publishing.editorUrl).origin !== location.origin) { const link = document.createElement('a'); link.href = config.publishing.editorUrl; link.textContent = ' Abrir el panel de publicación de esta filial'; $('#connection-status').append(link); }
    $('#login').hidden = !connected;
    if (connected) { try { session = await api('/session'); $('#login').hidden = true; $('#logout').hidden = false; $('#connection-status').textContent = `Has entrado como ${session.login}. Los borradores siguen solo en tu dispositivo; publicar envía la noticia al historial público.`; published = (await api('/articles')).published; } catch (error) { if (!error.message.startsWith('Entra con')) status(error.message); } }
    renderSources(); if (!session) $('#settings-form').querySelectorAll('input,textarea,button').forEach(control => { control.disabled = true; });
  }
  if (writerOnly) renderSources();
  await listArticles();
}
start().catch(error => status(error.message));

$('#insert-photo').addEventListener('click', () => $('#inline-upload').click());
$('#inline-upload').addEventListener('change', event => perform(event.target, async () => {
  const file = event.target.files[0]; if (!file) return;
  if ((article.attachments || []).length >= 20) throw new Error('Puedes adjuntar hasta veinte imágenes interiores.');
  const alt = prompt('Describe brevemente la foto para quienes no pueden verla.'); if (!alt?.trim()) return status('Añade una descripción antes de insertar la foto.');
  const data = await prepareImage(file), name = `${crypto.randomUUID()}.jpg`;
  article.attachments = [...article.attachments || [], { name, alt: alt.trim(), data }];
  const figure = document.createElement('figure'), image = document.createElement('img'); image.src = data; image.alt = alt.trim(); image.dataset.asset = name; figure.append(image); editor.append(figure, document.createElement('p'));
  event.target.value = ''; await saveDraft(); status('Foto añadida al final del texto. Se incluirá en el ZIP.');
}));

$('#settings-logo').addEventListener('change', event => perform(event.target, async () => { if (!event.target.files[0]) return; settingsLogo = await prepareImage(event.target.files[0]); status('Logotipo preparado. Pulsa Guardar configuración para publicarlo.'); }));

$('#feed-import-form').addEventListener('submit', event => {
  event.preventDefault();
  perform(event.submitter, async () => {
    $('#feed-import-status').textContent = 'Leyendo la fuente…';
    try {
      const address = $('#feed-address').value.trim();
      sources = parseFeed(await fetchFeedText(address), address); renderSources();
      $('#feed-import-status').textContent = `${sources.length} noticias disponibles. Elige una para preparar un borrador.`;
    } catch (error) {
      $('#feed-import-status').textContent = error instanceof TypeError || error.name === 'TimeoutError' ? 'No se pudo leer directamente. Puede faltar conexión o la web puede bloquear el acceso. Descarga el archivo RSS y ábrelo con el botón de abajo.' : error.message;
    }
  });
});
$('#feed-file').addEventListener('change', event => perform(event.target, async () => {
  const file = event.target.files[0]; if (!file) return;
  if (file.size > MAX_FEED_BYTES) throw new Error('El archivo RSS supera 2 MB.');
  sources = parseFeed(await file.text(), $('#feed-address').value.trim()); renderSources();
  $('#feed-import-status').textContent = `${sources.length} noticias leídas del archivo, sin conexión con la fuente.`;
  event.target.value = '';
}));
