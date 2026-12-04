export const slugify = value => String(value).toLocaleLowerCase('es').normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);
export const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function safeImage(value = '') {
  if (/^\/images\/[a-zA-Z0-9/_.,-]+$/.test(value) && !value.includes('..')) return value;
  try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password ? url.href : ''; } catch { return ''; }
}
export function validateArticle(input, categories = [], publishing = false) {
  const text = (key, max) => String(input[key] ?? '').replace(/\r/g, '').slice(0, max);
  const article = {
    id: text('id', 80), slug: text('slug', 80) || slugify(input.title || ''), title: text('title', 180).replace(/\n/g, ' '),
    summary: text('summary', 240).replace(/\n/g, ' '), author: text('author', 100).replace(/\n/g, ' '),
    date: text('date', 10), category: text('category', 80), body: text('body', 80000),
    tags: [...new Set((Array.isArray(input.tags) ? input.tags : []).map(slugify).filter(Boolean))].slice(0, 12),
    image: safeImage(text('image', 2000)), socialImage: safeImage(text('socialImage', 2000)), imageAlt: text('imageAlt', 240).replace(/\n/g, ' '),
    sourceUrl: '', sourceName: text('sourceName', 100).replace(/\n/g, ' '), status: 'draft',
    attachments: (Array.isArray(input.attachments) ? input.attachments : []).slice(0, 20).map(item => ({ name: String(item.name || ''), alt: String(item.alt || '').slice(0, 240) }))
  };
  if (article.attachments.some(item => !/^[a-z0-9-]+\.(?:jpg|png|webp)$/.test(item.name)) || new Set(article.attachments.map(item => item.name)).size !== article.attachments.length) throw new Error('Las imágenes interiores no tienen nombres válidos.');
  if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(article.id)) throw new Error('La noticia no tiene un identificador válido.');
  if (input.sourceUrl) { const url = new URL(input.sourceUrl); if (!['https:', 'http:'].includes(url.protocol)) throw new Error('El enlace de origen no es válido.'); article.sourceUrl = url.href; }
  if (publishing) {
    if (!article.title.trim() || !article.summary.trim() || !article.body.trim()) throw new Error('Completa título, resumen y texto antes de publicar.');
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(article.slug)) throw new Error('El título necesita al menos una letra o un número.');
    const date = new Date(`${article.date}T12:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(article.date) || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== article.date) throw new Error('Revisa la fecha.');
    if (!categories.includes(article.category)) throw new Error('Selecciona un tema de la lista.');
    if ((article.image || input.imageData) && !article.imageAlt.trim()) throw new Error('Describe brevemente la imagen para quienes no pueden verla.');
  }
  return article;
}
export function articleMarkdown(article) {
  const fields = ['title', 'slug', 'date', 'summary', 'author', 'status', 'category', 'image', 'imageAlt'];
  return `---\n${fields.map(key => `${key}: ${String(article[key] || '').replace(/[\r\n]/g, ' ')}`).join('\n')}\ntags: [${article.tags.join(', ')}]\n---\n\n${article.body}\n`;
}
export function shareLinks(title, url) {
  const text = `${title}\n${url}`;
  return { whatsapp: `https://wa.me/?text=${encodeURIComponent(text)}`, email: `mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(text)}` };
}
