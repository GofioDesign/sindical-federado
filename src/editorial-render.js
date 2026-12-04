import { escapeHTML as esc } from './editorial-model.js';
const inline = value => esc(value).replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>').replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/\*([^*]+)\*/g, '<em>$1</em>').replace(/`([^`]+)`/g, '<code>$1</code>');
export function renderBody(text, attachments = []) {
  const html = []; let list = [];
  const flush = () => { if (list.length) { html.push(`<ul>${list.map(item => `<li>${inline(item)}</li>`).join('')}</ul>`); list = []; } };
  for (const line of String(text).split('\n')) {
    const item = line.match(/^[-*]\s+(.+)$/);
    if (item) { list.push(item[1]); continue; }
    flush(); if (!line.trim()) continue;
    const picture = line.match(/^!\[([^\]]*)\]\(media\/([a-z0-9-]+\.(?:jpg|png|webp))\)$/);
    if (picture) { const image = attachments.find(item => item.name === picture[2]); if (image?.data && /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(image.data)) html.push(`<figure><img src="${esc(image.data)}" alt="${esc(image.alt || picture[1])}" data-asset="${esc(image.name)}"></figure>`); else html.push(`<p>Imagen adjunta: ${esc(picture[2])}</p>`); continue; }
    const heading = line.match(/^(#{2,3})\s+(.+)$/);
    html.push(heading ? `<h${heading[1].length}>${inline(heading[2])}</h${heading[1].length}>` : `<p>${inline(line)}</p>`);
  }
  flush(); return html.join('');
}
export function markdownFromEditor(node) {
  const visit = element => {
    if (element.nodeType === 3) return element.textContent;
    if (element.nodeType !== 1) return '';
    const tag = element.tagName.toLowerCase(), text = [...element.childNodes].map(visit).join('');
    if (tag === 'br') return '\n';
    if (tag === 'img' && /^[a-z0-9-]+\.(?:jpg|png|webp)$/.test(element.dataset.asset || '')) return `\n![${element.alt.replace(/[\[\]\r\n]/g, '')}](media/${element.dataset.asset})\n`;
    if (['strong', 'b'].includes(tag)) return `**${text}**`;
    if (['em', 'i'].includes(tag)) return `*${text}*`;
    if (tag === 'a') { try { const url = new URL(element.getAttribute('href')); if (['https:', 'http:'].includes(url.protocol)) return `[${text}](${url.href.replace(/[()]/g, c => encodeURIComponent(c))})`; } catch {} return text; }
    if (tag === 'h2' || tag === 'h3') return `\n${tag === 'h2' ? '##' : '###'} ${text}\n`;
    if (tag === 'li') return `- ${text.trim()}\n`;
    if (['p', 'div', 'ul', 'ol', 'blockquote'].includes(tag)) return `${text}\n`;
    return ['script', 'style', 'iframe', 'object'].includes(tag) ? '' : text;
  };
  return [...node.childNodes].map(visit).join('').replace(/\n{3,}/g, '\n\n').trim();
}
