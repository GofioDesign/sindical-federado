import { validateArticle, articleMarkdown } from './editorial-model.js';

const encoder = new TextEncoder(), decoder = new TextDecoder('utf-8', { fatal: true });
const MAX_FILE = 5_000_000, MAX_TOTAL = 12_000_000;
function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) { crc ^= byte; for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0); }
  return (crc ^ 0xffffffff) >>> 0;
}
function bytesToBase64(bytes) {
  let binary = ''; for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
}
function base64ToBytes(value) { return Uint8Array.from(atob(value), c => c.charCodeAt(0)); }
export function raster(data) {
  if (!data) return null;
  const match = data.match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/);
  if (!match) throw new Error('El paquete contiene una imagen no admitida. Usa PNG, JPG o WebP.');
  const bytes = base64ToBytes(match[2]);
  if (bytes.length > 2_000_000) throw new Error('Cada imagen debe ocupar menos de 2 MB.');
  const starts = (...signature) => signature.every((v, i) => bytes[i] === v);
  if (!(match[1] === 'png' && starts(137, 80, 78, 71, 13, 10, 26, 10) || match[1] === 'jpeg' && starts(255, 216, 255) || match[1] === 'webp' && decoder.decode(bytes.subarray(0, 4)) === 'RIFF' && decoder.decode(bytes.subarray(8, 12)) === 'WEBP')) throw new Error('La imagen no coincide con su formato.');
  return { bytes, mime: `image/${match[1]}`, ext: match[1] === 'jpeg' ? 'jpg' : match[1] };
}
export function makeFeed(article, assets = {}) {
  const clean = validateArticle(article);
  return {
    version: 'https://jsonfeed.org/version/1.1', title: clean.title || 'Borrador sin título',
    items: [{ id: `urn:uuid:${clean.id}`, title: clean.title, summary: clean.summary, content_text: clean.body,
      ...(clean.author ? { authors: [{ name: clean.author }] } : {}), tags: clean.tags,
      _sindical: { version: 1, article: clean, assets }
    }]
  };
}
function fromFeed(feed) {
  const extension = feed?.items?.[0]?._sindical;
  if (feed.version !== 'https://jsonfeed.org/version/1.1' || feed.items.length !== 1 || extension?.version !== 1) throw new Error('Este archivo no es un artículo portátil compatible (versión 1).');
  return { article: validateArticle(extension.article), assets: extension.assets || {} };
}
// ZIP STORE: standard ZIP, no third-party runtime, UTF-8 filenames and CRC checks.
export function zipFiles(files) {
  const local = [], central = []; let offset = 0, centralSize = 0;
  for (const [path, content] of Object.entries(files)) {
    const name = encoder.encode(path), bytes = typeof content === 'string' ? encoder.encode(content) : content;
    const crc = crc32(bytes), header = new Uint8Array(30 + name.length), view = new DataView(header.buffer);
    view.setUint32(0, 0x04034b50, true); view.setUint16(4, 20, true); view.setUint16(6, 0x800, true);
    view.setUint32(14, crc, true); view.setUint32(18, bytes.length, true); view.setUint32(22, bytes.length, true); view.setUint16(26, name.length, true); header.set(name, 30);
    const entry = new Uint8Array(46 + name.length), cv = new DataView(entry.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0x800, true);
    cv.setUint32(16, crc, true); cv.setUint32(20, bytes.length, true); cv.setUint32(24, bytes.length, true); cv.setUint16(28, name.length, true); cv.setUint32(42, offset, true); entry.set(name, 46);
    local.push(header, bytes); central.push(entry); offset += header.length + bytes.length; centralSize += entry.length;
  }
  const end = new Uint8Array(22), ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, central.length, true); ev.setUint16(10, central.length, true); ev.setUint32(12, centralSize, true); ev.setUint32(16, offset, true);
  return new Blob([...local, ...central, end], { type: 'application/zip' });
}
export async function unzipFiles(buffer) {
  const bytes = new Uint8Array(buffer), view = new DataView(buffer); let end = -1;
  if (bytes.length > MAX_TOTAL || bytes.length < 22) throw new Error('El ZIP no es válido o es demasiado grande.');
  for (let p = bytes.length - 22; p >= Math.max(0, bytes.length - 65557); p--) if (view.getUint32(p, true) === 0x06054b50 && p + 22 + view.getUint16(p + 20, true) === bytes.length) { end = p; break; }
  if (end < 0 || view.getUint16(end + 4, true) || view.getUint16(end + 6, true)) throw new Error('No se admiten ZIP divididos.');
  const count = view.getUint16(end + 10, true), files = {}; let p = view.getUint32(end + 16, true), total = 0;
  if (count > 30 || p > end) throw new Error('El ZIP contiene demasiados archivos o no es válido.');
  for (let i = 0; i < count; i++) {
    if (p + 46 > end || view.getUint32(p, true) !== 0x02014b50) throw new Error('El índice del ZIP está dañado.');
    const flags = view.getUint16(p + 8, true), method = view.getUint16(p + 10, true), crc = view.getUint32(p + 16, true), packed = view.getUint32(p + 20, true), size = view.getUint32(p + 24, true);
    const nameSize = view.getUint16(p + 28, true), extra = view.getUint16(p + 30, true), comment = view.getUint16(p + 32, true), position = view.getUint32(p + 42, true);
    if (p + 46 + nameSize + extra + comment > end) throw new Error('El índice del ZIP está incompleto.');
    const name = decoder.decode(bytes.subarray(p + 46, p + 46 + nameSize));
    if (!/^(?:feed\.json|article\.md|README\.txt|media\/[a-z0-9-]+\.(?:png|jpg|webp))$/.test(name) || Object.hasOwn(files, name)) throw new Error('El ZIP contiene rutas no admitidas o duplicadas.');
    total += size;
    if (flags & 1 || ![0, 8].includes(method) || size > MAX_FILE || total > MAX_TOTAL || position + 30 > p || view.getUint32(position, true) !== 0x04034b50) throw new Error('El ZIP está cifrado, es demasiado grande o no es compatible.');
    const start = position + 30 + view.getUint16(position + 26, true) + view.getUint16(position + 28, true);
    if (start + packed > view.getUint32(end + 16, true)) throw new Error('El ZIP está incompleto.');
    let data = bytes.slice(start, start + packed);
    if (method === 8) {
      if (typeof DecompressionStream === 'undefined') throw new Error('Este navegador no puede abrir ZIP comprimidos. Usa el ZIP original del redactor.');
      const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      const chunks = []; let length = 0;
      while (true) { const result = await reader.read(); if (result.done) break; length += result.value.length; if (length > size || length > MAX_FILE) { await reader.cancel(); throw new Error('El ZIP supera su tamaño declarado.'); } chunks.push(result.value); }
      data = new Uint8Array(length); let at = 0; for (const chunk of chunks) { data.set(chunk, at); at += chunk.length; }
    }
    if (data.length !== size || crc32(data) !== crc) throw new Error('Un archivo del ZIP está dañado.');
    files[name] = data; p += 46 + nameSize + extra + comment;
  }
  if (!files['feed.json']) throw new Error('Falta feed.json en el paquete.');
  return files;
}
export function exportPackage(article) {
  const files = {}, assets = {};
  const cleanAttachments = validateArticle(article).attachments;
  assets.attachments = cleanAttachments.map(item => {
    const original = article.attachments.find(source => source.name === item.name), image = raster(original.data);
    if (!image) throw new Error('Falta una imagen interior.');
    const path = `media/${item.name}`; files[path] = image.bytes;
    return { ...item, path, mime: image.mime };
  });
  for (const [field, name] of [['imageData', 'featured'], ['socialImageData', 'social']]) {
    const image = raster(article[field]);
    if (image) { const path = `media/${name}.${image.ext}`; files[path] = image.bytes; assets[field] = { path, mime: image.mime }; }
  }
  const portable = { ...article };
  if (assets.imageData) portable.image = '';
  files['feed.json'] = JSON.stringify(makeFeed(portable, assets), null, 2);
  files['article.md'] = articleMarkdown({ ...validateArticle(portable), image: assets.imageData?.path || portable.image, status: 'draft' });
  files['README.txt'] = 'Artículo portátil Sindical v1. Abre este ZIP en el redactor o en el panel de una filial. feed.json contiene los datos; article.md es una copia legible; media contiene las imágenes. Importar no publica el artículo. Las imágenes enlazadas a webs externas no están incluidas.\n';
  const zip = zipFiles(files);
  if (zip.size > MAX_TOTAL) throw new Error('El artículo completo supera 12 MB. Reduce el número o tamaño de las imágenes.');
  return zip;
}
export async function importPackage(buffer) {
  const files = await unzipFiles(buffer), { article, assets } = fromFeed(JSON.parse(decoder.decode(files['feed.json'])));
  for (const field of ['imageData', 'socialImageData']) {
    const asset = assets[field];
    if (!asset) continue;
    if (!/^media\/(?:featured|social)\.(?:png|jpg|webp)$/.test(asset.path) || !files[asset.path] || !['image/png', 'image/jpeg', 'image/webp'].includes(asset.mime)) throw new Error('Falta una imagen del paquete.');
    article[field] = `data:${asset.mime};base64,${bytesToBase64(files[asset.path])}`;
    raster(article[field]);
  }
  article.attachments = (assets.attachments || []).map(asset => {
    if (!/^media\/[a-z0-9-]+\.(?:png|jpg|webp)$/.test(asset.path) || !files[asset.path] || asset.path !== `media/${asset.name}`) throw new Error('Falta una imagen interior del paquete.');
    const data = `data:${asset.mime};base64,${bytesToBase64(files[asset.path])}`; raster(data);
    return { name: asset.name, alt: String(asset.alt || '').slice(0, 240), data };
  });
  return article;
}
export function exportJSON(article) {
  raster(article.imageData); raster(article.socialImageData);
  const attachments = validateArticle(article).attachments.map(item => { const data = article.attachments.find(source => source.name === item.name).data; raster(data); return { ...item, data }; });
  return JSON.stringify(makeFeed(article, { embedded: { imageData: article.imageData || '', socialImageData: article.socialImageData || '', attachments } }), null, 2);
}
export function importJSON(text) {
  if (text.length > MAX_TOTAL) throw new Error('El archivo es demasiado grande.');
  const { article, assets } = fromFeed(JSON.parse(text));
  for (const field of ['imageData', 'socialImageData']) { article[field] = assets.embedded?.[field] || ''; raster(article[field]); }
  article.attachments = (assets.embedded?.attachments || []).map(item => { raster(item.data); return { name: item.name, alt: item.alt, data: item.data }; });
  validateArticle(article);
  return article;
}
export function importMarkdown(text) {
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (!match) return validateArticle({ id: crypto.randomUUID(), title: '', body: text, date: new Date().toISOString().slice(0, 10) });
  const input = { id: crypto.randomUUID(), body: match[2] };
  for (const line of match[1].split(/\r?\n/)) { const field = line.match(/^(title|slug|date|summary|author|category|image|imageAlt|tags):\s*(.*)$/); if (field) input[field[1]] = field[1] === 'tags' ? field[2].replace(/^\[|\]$/g, '').split(',').map(s => s.trim()) : field[2]; }
  return validateArticle(input);
}
export function exportXML(article) {
  const esc = text => String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
  return `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:sindical="urn:sindical:article:1"><channel><title>${esc(article.title || 'Borrador')}</title><link>https://example.invalid/</link><description>Artículo portátil</description><item><guid isPermaLink="false">urn:uuid:${esc(article.id)}</guid><title>${esc(article.title)}</title><description>${esc(article.summary)}</description><sindical:package>${esc(exportJSON(article))}</sindical:package></item></channel></rss>`;
}
