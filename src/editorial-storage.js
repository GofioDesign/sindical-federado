let database;
export async function local(method, value) {
  database ||= new Promise((resolve, reject) => {
    const namespace = location.protocol === 'file:' ? 'offline' : new URL('../', import.meta.url).pathname;
    const request = indexedDB.open(`sindical-portable-writer:${namespace}`, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('drafts', { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error('Este navegador no permite guardar borradores. Descarga un ZIP antes de salir.'));
  });
  const db = await database;
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('drafts', method === 'getAll' ? 'readonly' : 'readwrite');
    const request = transaction.objectStore('drafts')[method](value);
    transaction.oncomplete = () => resolve(request.result);
    transaction.onerror = transaction.onabort = () => reject(new Error('No se pudo guardar en el dispositivo. Descarga un ZIP para conservar el artículo.'));
  });
}
export async function prepareImage(file) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 15000000) throw new Error('Elige una imagen PNG, JPG o WebP de menos de 15 MB.');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image(); image.src = url; await image.decode();
    if (image.width * image.height > 50000000) throw new Error('La imagen tiene demasiados píxeles. Redúcela antes de subirla.');
    const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas'); canvas.width = Math.round(image.width * scale); canvas.height = Math.round(image.height * scale);
    const ctx = canvas.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', .84);
  } finally { URL.revokeObjectURL(url); }
}
export async function socialCard(data, canvas, config = {}) {
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#f7f3ea'; ctx.fillRect(0, 0, 1200, 630);
  const primary = /^#[a-f\d]{6}$/i.test(config.theme?.primary || '') ? config.theme.primary : '#a51d2d';
  ctx.fillStyle = primary; ctx.fillRect(0, 0, 24, 630);
  ctx.fillStyle = '#17201d'; ctx.font = 'bold 28px system-ui';
  ctx.fillText((data.author || config.name || 'Información sindical').slice(0, 65), 64, 70, 1050);
  let textWidth = 1060;
  if (data.imageData) {
    const image = new Image(); image.src = data.imageData; await image.decode();
    const scale = Math.max(350 / image.width, 390 / image.height), w = image.width * scale, h = image.height * scale;
    ctx.save(); ctx.beginPath(); ctx.rect(790, 125, 350, 390); ctx.clip(); ctx.drawImage(image, 790 + (350 - w) / 2, 125 + (390 - h) / 2, w, h); ctx.restore(); textWidth = 660;
  }
  let lines = [], fontSize;
  for (fontSize of [64, 56, 48, 40]) {
    ctx.font = `bold ${fontSize}px system-ui`; lines = []; let current = '';
    for (const word of (data.title || 'Tu noticia').split(/\s+/)) {
      if (ctx.measureText(`${current} ${word}`).width > textWidth && current) { lines.push(current); current = ''; }
      for (const letter of `${current ? ' ' : ''}${word}`) { if (ctx.measureText(current + letter).width > textWidth && current) { lines.push(current); current = ''; } current += letter; }
    }
    if (current) lines.push(current);
    if (lines.length * fontSize * 1.18 <= 360) break;
  }
  ctx.fillStyle = '#17201d'; lines.slice(0, 7).forEach((line, index) => ctx.fillText(line, 64, 165 + index * fontSize * 1.18, textWidth));
  ctx.font = '24px system-ui'; ctx.fillStyle = primary; ctx.fillText(`${data.date || ''} · ${data.category || 'Actualidad sindical'}`, 64, 578, 1060);
  return canvas.toDataURL('image/png');
}
export function download(blob, name) {
  const url = URL.createObjectURL(blob), anchor = document.createElement('a');
  anchor.href = url; anchor.download = name; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 10000);
}
export function dataBlob(data) {
  const [header, encoded] = data.split(',');
  return new Blob([Uint8Array.from(atob(encoded), c => c.charCodeAt(0))], { type: header.match(/data:([^;]+)/)[1] });
}
