export const MAX_FEED_BYTES = 2_000_000;
export function feedAddress(value, base) {
  if (typeof value !== 'string' || !value.trim()) return '';
  try { const url = new URL(value, base || undefined); return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : ''; } catch { return ''; }
}
function feedPlainText(value = '') {
  const text = String(value).slice(0, 200000);
  // Template contents are inert: no images, scripts or frames are loaded.
  if (typeof document !== 'undefined') {
    const template = document.createElement('template');
    template.innerHTML = text;
    template.content.querySelectorAll('script,style,iframe,object,embed,noscript,svg,math').forEach(element => element.remove());
    template.content.querySelectorAll('p,div,br,li,h1,h2,h3,h4,blockquote').forEach(element => { element.before(document.createTextNode('\n')); element.after(document.createTextNode('\n')); });
    return template.content.textContent.replace(/[ \t]+/g, ' ').replace(/\n\s*\n/g, '\n\n').trim().slice(0, 80000);
  }
  return text.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80000);
}
export function parseFeed(text, address = '') {
  if (new TextEncoder().encode(text).length > MAX_FEED_BYTES) throw new Error('La fuente supera 2 MB. Descarga una versión más pequeña.');
  const unique = new Set();
  const normalize = (items, source) => items.map(item => {
    const url = feedAddress(item.url, address);
    if (!url || unique.has(url)) return null;
    unique.add(url);
    const plain = value => String(value || '').trim().slice(0, 80000);
    const summary = (item.plainSummary ? plain(item.summary || item.text) : feedPlainText(item.summary || item.text)).slice(0, 240);
    return { title: feedPlainText(item.title).replace(/\s+/g, ' ').slice(0, 180) || 'Noticia sin título', summary, fullText: item.plainText ? plain(item.text) : feedPlainText(item.text), source: feedPlainText(source).slice(0, 100) || 'Fuente importada', url, date: String(item.date || '').slice(0, 100) };
  }).filter(Boolean).slice(0, 100);
  let items;
  if (text.trimStart().startsWith('{')) {
    let feed; try { feed = JSON.parse(text); } catch { throw new Error('El archivo JSON de la fuente no es válido.'); }
    if (!['https://jsonfeed.org/version/1', 'https://jsonfeed.org/version/1.1'].includes(feed.version) || !Array.isArray(feed.items)) throw new Error('No se reconoce esta fuente JSON Feed.');
    items = normalize(feed.items.slice(0, 500).map(item => ({ title: item.title, url: item.url || item.external_url, summary: item.summary, plainSummary: Boolean(item.summary), plainText: Boolean(item.content_text || !item.content_html), text: item.content_text || item.content_html || item.summary || '', date: item.date_published })), feed.title);
  } else {
    if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw new Error('La fuente contiene declaraciones XML no admitidas.');
    const xml = new DOMParser().parseFromString(text, 'application/xml');
    if (xml.querySelector('parsererror')) throw new Error('El archivo RSS o Atom está incompleto o no es válido.');
    const root = xml.documentElement, child = (node, name) => [...node.children].find(element => element.localName === name);
    const value = (node, name) => child(node, name)?.textContent || '';
    if (root.localName === 'rss' || root.localName === 'RDF') {
      const channel = child(root, 'channel');
      if (!channel) throw new Error('La fuente RSS no contiene un canal válido.');
      const entries = root.localName === 'RDF' ? [...root.children].filter(element => element.localName === 'item') : [...channel.children].filter(element => element.localName === 'item');
      items = normalize(entries.slice(0, 500).map(item => ({ title: value(item, 'title'), url: value(item, 'link') || (child(item, 'guid')?.getAttribute('isPermaLink') !== 'false' ? value(item, 'guid') : ''), summary: value(item, 'description'), text: value(item, 'encoded') || value(item, 'description'), date: value(item, 'pubDate') || value(item, 'date') })), value(channel, 'title'));
    } else if (root.localName === 'feed' && root.namespaceURI === 'http://www.w3.org/2005/Atom') {
      items = normalize([...root.children].filter(element => element.localName === 'entry').slice(0, 500).map(item => {
        const links = [...item.children].filter(element => element.localName === 'link');
        const link = links.find(element => !element.getAttribute('rel') || element.getAttribute('rel') === 'alternate');
        return { title: value(item, 'title'), url: link?.getAttribute('href'), summary: value(item, 'summary'), text: value(item, 'content') || value(item, 'summary'), date: value(item, 'published') || value(item, 'updated') };
      }), value(root, 'title'));
    } else throw new Error('Este archivo no es RSS, Atom ni JSON Feed. Pega la dirección de la fuente, no la de una página de noticias.');
  }
  if (!items.length) throw new Error('No se encontraron noticias con enlace válido en esta fuente.');
  return items;
}
export async function fetchFeedText(address, fetcher = fetch) {
  const url = feedAddress(address);
  if (!url || !url.startsWith('https:')) throw new Error('Pega una dirección RSS completa que empiece por https://.');
  const response = await fetcher(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(15000), headers: { accept: 'application/rss+xml, application/atom+xml, application/feed+json, application/xml, text/xml, application/json' } });
  if (!response.ok) throw new Error('La fuente no ha respondido correctamente. Prueba descargando su archivo RSS.');
  if (Number(response.headers.get('content-length')) > MAX_FEED_BYTES) throw new Error('La fuente supera 2 MB.');
  const reader = response.body.getReader(), chunks = []; let size = 0;
  try {
    while (true) { const result = await reader.read(); if (result.done) break; size += result.value.byteLength; if (size > MAX_FEED_BYTES) { await reader.cancel(); throw new Error('La fuente supera 2 MB.'); } chunks.push(result.value); }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size); let offset = 0; for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}
