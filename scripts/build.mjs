import { readFile, writeFile, mkdir, rm, cp } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import { publisherHTML } from '../src/publisher-view.js';
import { validateArticle, articleMarkdown, safeImage, shareLinks } from '../src/editorial-model.js';
import { parseMarkdown } from './markdown.mjs';
import { loadArticles } from './markdown.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const readJson = async (path) => JSON.parse(await readFile(join(root, path), 'utf8'));
const readJsonOptional = async (path, fallback) => { try { return await readJson(path); } catch { return fallback; } };
const esc = (s='') => String(s).replace(/[&<>\"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const site = await readJson('config/site.json');
// Netlify hosts the publication panel at its origin root; canonical public URLs remain on Pages.
if (process.env.NETLIFY === 'true') site.basePath = '';
const urgent = await readJson('content/urgent.json');
const legacyNews = await readJson('content/news.json');
const markdownNews = (await loadArticles(root)).filter(article=>article.status==='published').map(article=>article.image?{...article,bodyHtml:`<figure class="featured-image"><img src="${esc(article.image)}" alt="${esc(article.imageAlt||'')}" loading="eager" style="max-width:100%;height:auto"></figure>${article.bodyHtml}`} : article);
const taxonomy = await readJson('config/taxonomy.json');
const editorialNews = [];
for (const name of (await readdir(join(root, 'content/editorial')).catch(() => [])).filter(name => /^[a-z0-9-]+\.json$/.test(name))) {
  const input = await readJson(`content/editorial/${name}`);
  if (input.status !== 'published') continue;
  const article = validateArticle(input, taxonomy.categories.map(item => item.code), true);
  article.status = 'published';
  const parsed = parseMarkdown(articleMarkdown(article), name, taxonomy.categories.map(item => item.code));
  const image = article.image.startsWith('/') ? `${site.basePath || ''}${article.image}` : article.image;
  editorialNews.push({ ...article, ...parsed, sourceUrl: article.sourceUrl, sourceName: article.sourceName, socialImage: safeImage(input.socialImage), bodyHtml: `${image ? `<figure><img src="${esc(image)}" alt="${esc(article.imageAlt)}" style="max-width:100%;height:auto"></figure>` : ''}${parsed.bodyHtml.replaceAll('src="/images/',`src="${site.basePath || ''}/images/`)}${article.sourceUrl ? `<p>Fuente: <a href="${esc(article.sourceUrl)}" rel="external noopener">${esc(article.sourceName || article.sourceUrl)}</a></p>` : ''}` });
}
const news = [...editorialNews,...legacyNews.map(item=>({...item,bodyText:(item.body||[]).join(' ')})),...markdownNews].sort((a,b)=>b.date.localeCompare(a.date));
const agreement = await readJson('content/agreement.json');
const agreementCorpus = await readJsonOptional('content/.generated/legislation/convenio-hosteleria-santa-cruz-tenerife-2025-2028.json', null);
if (agreementCorpus?.articles) {
  const corpusArticles = new Map(agreementCorpus.articles.map(article => [article.id, article]));
  for (const chapter of agreement.chapters) for (const article of chapter.articles) {
    const corpusArticle = corpusArticles.get(article.id);
    if (!corpusArticle?.units?.length) continue;
    article.paragraphs = corpusArticle.units.map((unit, index) => ({
      id: unit.id?.startsWith(`${article.id}-`) ? `p${unit.id.slice(article.id.length + 1)}` : `p${index + 1}`,
      sourceId: unit.id,
      text: unit.legal,
      plain: unit.plain,
      editorialNote: unit.editorialNote,
      related: unit.related || [],
      topics: unit.topics || []
    }));
  }
  agreement.corpus = { id: agreementCorpus.id, status: agreementCorpus.status };
}
const safety = await readJson('content/safety.json');
const surveys = await readJson('content/surveys.json');
const events = await readJson('content/events.json');
const tracking = await readJson('content/tracking.json');
const externalNews = await readJsonOptional('content/.generated/external-news.json', []);
const ingestion = await readJsonOptional('content/.generated/ingestion-status.json', { generatedAt: null });
const out = join(root, 'dist');
const basePath = (site.basePath || '').replace(/\/$/, '');
// Con "indexar": false en config/site.json, Google no indexa esta copia (p. ej. la demo en gofiodesign.eu).
const metaRobots = site.indexar === false ? '<meta name="robots" content="noindex, nofollow">' : '';
const link = (value='') => /^https?:\/\//.test(value) ? value : `${basePath}${value.startsWith('/') ? value : `/${value}`}`;
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });

const themeCSS = Object.entries(site.theme || {}).filter(([key,value])=>['primary','ink','paper','accent'].includes(key)&&/^#[a-f0-9]{6}$/i.test(value)).map(([key,value])=>`--${key}:${value}`).join(';');
const contactHref = site.links.contact || link('/contacto/');
const nav = `<nav aria-label="Principal"><a href="${link('/')}">Inicio</a><a href="${link('/ahora/')}">Ahora</a><a href="${link('/noticias/')}">Noticias</a><a href="${link('/convenio/')}">Convenio</a><a href="${link('/legislacion/')}">Legislación</a><a href="${link('/seguridad/')}">Seguridad</a><a href="${link('/encuestas/')}">Encuestas</a><a href="${link('/buscar/')}">Buscar</a><a href="${link('/contacto/')}">Contacto</a></nav>`;
const banner = urgent.active ? `<aside class="urgent ${esc(urgent.level)}" data-start="${esc(urgent.starts)}" data-end="${esc(urgent.ends)}"><strong>${esc(urgent.title)}</strong><span>${esc(urgent.message)}</span><a href="${esc(link(urgent.url))}">Más información</a></aside>` : '';
const layout = (title, body, description=site.description, meta='') => `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${metaRobots}<title>${esc(title)} · ${esc(site.shortName)}</title><meta name="description" content="${esc(description)}">${meta}<link rel="alternate" type="application/rss+xml" href="${link('/feed.xml')}" title="Noticias"><link rel="stylesheet" href="${link('/assets/style.css')}"><style>:root{${themeCSS}}</style></head><body>${banner}<header><a class="brand" href="${link('/')}">${safeImage(site.logo) ? `<img src="${esc(site.logo.startsWith('/') ? link(site.logo) : site.logo)}" alt="" width="48" height="48"> ` : ''}${esc(site.name)}</a>${nav}</header><main>${body}</main><footer><p>${esc(site.name)} · Información pública y orientativa.</p><p><a href="${esc(site.links.whatsapp)}">Canal de WhatsApp</a> · <a href="${esc(site.links.n2)}">Canal N2</a></p></footer><script src="${link('/assets/app.js')}" defer></script></body></html>`;
const writePage = async (path, html) => { const dir=join(out,path); await mkdir(dir,{recursive:true}); await writeFile(join(dir,'index.html'),html); };

await writePage('', layout('Inicio', `<section class="hero"><p class="eyebrow">Información sindical útil y verificable</p><h1>Derechos, prevención y participación en un solo lugar</h1><p>${esc(site.description)}</p><div class="actions"><a class="button" href="${link('/convenio/')}">Consultar convenio</a><a class="button secondary" href="${esc(contactHref)}">Hablar con el comité</a></div></section><section><h2>Accesos rápidos</h2><div class="grid"><a class="card" href="${link('/seguridad/')}"><strong>Seguridad por puesto</strong><span>Riesgos, medidas y comunicación.</span></a><a class="card" href="${link('/encuestas/')}"><strong>Encuestas</strong><span>Convierte problemas cotidianos en datos agregados.</span></a><a class="card" href="${esc(site.links.n2)}"><strong>N2</strong><span>Acceso al canal externo configurado.</span></a></div></section><section><h2>Últimas noticias</h2>${news.map(n=>`<article><time>${esc(n.date)}</time><h3><a href="${link(`/noticias/${esc(n.slug)}/`)}">${esc(n.title)}</a></h3><p>${esc(n.summary)}</p></article>`).join('')}</section>`));
await writePage('noticias', layout('Noticias', `<h1>Noticias</h1><h2>San Blas</h2>${news.map(n=>`<article class="news-card news-local"><span class="source-label">Local</span><time>${esc(n.date)}</time><h3><a href="${link(`/noticias/${esc(n.slug)}/`)}">${esc(n.title)}</a></h3><p>${esc(n.summary)}</p></article>`).join('')}<h2>Actualidad sindical y jurídica</h2><p class="source-status">Actualizado: ${ingestion.generatedAt ? esc(new Date(ingestion.generatedAt).toLocaleString('es-ES',{timeZone:site.timezone})) : 'sin conexión'} · ${externalNews.length} elementos.</p><div id="external-news" class="news-stream" data-page-size="6">${externalNews.map((n,index)=>`<article class="news-card news-rss external-card" data-stream-item${index>=6?' hidden':''}><span class="source-label">RSS</span>${n.image?`<a class="article-image" href="${esc(n.url)}" rel="external noopener" tabindex="-1"><img src="${esc(n.image)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.closest('.article-image').remove()"></a>`:''}<div><span class="pill">${esc(n.source)}</span> <time>${esc(n.date.slice(0,10))}</time><h3><a href="${esc(n.url)}" rel="external noopener">${esc(n.title)}</a></h3><p>${esc(n.summary.slice(0,280))}</p></div></article>`).join('') || '<p>No se pudo actualizar la información externa. El contenido local sigue disponible.</p>'}</div>${externalNews.length>6?'<div id="stream-sentinel" aria-hidden="true"></div><button id="load-more" class="button" type="button">Cargar más noticias</button><p id="stream-status" class="source-status" aria-live="polite"></p>':''}`));
for (const n of news) {
  const articleUrl = `${site.baseUrl.replace(/\/$/,'')}/noticias/${n.slug}/`;
  const shares = shareLinks(n.title, articleUrl);
  const image = n.socialImage || n.image;
  const imageUrl = image?.startsWith('/') ? `${site.baseUrl.replace(/\/$/,'')}${image}` : image;
  const meta = `<meta property="og:type" content="article"><meta property="og:title" content="${esc(n.title)}"><meta property="og:description" content="${esc(n.summary)}"><meta property="og:url" content="${esc(articleUrl)}">${imageUrl ? `<meta property="og:image" content="${esc(imageUrl)}">` : ''}<link rel="canonical" href="${esc(articleUrl)}">`;
  const sharing = `<div class="share-actions" data-share-title="${esc(n.title)}" data-share-url="${esc(articleUrl)}"><a class="button" href="${esc(shares.whatsapp)}" target="_blank" rel="noopener noreferrer">Compartir por WhatsApp</a><a class="button secondary" href="${esc(shares.email)}">Enviar por correo</a><button type="button" data-copy-link>Copiar enlace</button><button type="button" data-native-share hidden>Compartir…</button><span data-share-status role="status"></span></div>`;
  await writePage(`noticias/${n.slug}`, layout(n.title, `<article><time>${esc(n.date)}</time><h1>${esc(n.title)}</h1><p>${esc(n.summary)}</p>${n.bodyHtml || (n.body||[]).map(p=>`<p>${esc(p)}</p>`).join('')}</article>${sharing}`, n.summary, meta));
}
const agreementArticleText = article => (article.paragraphs || []).flatMap(paragraph => [paragraph.text, paragraph.plain, ...(paragraph.topics || [])]).filter(Boolean).join(' ');
await writePage('convenio', layout('Convenio', `<section class="agreement-hero"><p class="eyebrow">Consulta del convenio</p><h1>${esc(agreement.title)}</h1><div class="agreement-summary"><div><span>Estado</span><strong>${esc(agreement.status)}</strong></div><div><span>Vigencia</span><strong>${esc(agreement.validFrom)} - ${esc(agreement.validTo)}</strong></div><div><span>Código</span><strong>${esc(agreement.code)}</strong></div><div><span>Publicación</span><strong>${esc(agreement.published)}</strong></div></div><div class="actions"><a class="button" href="${esc(agreement.officialPdf)}" target="_blank" rel="external noopener">Abrir documento ↗</a><a class="button secondary" href="${esc(agreement.sourceUrl)}" target="_blank" rel="external noopener">Ver fuente oficial ↗</a></div></section><p class="notice"><strong>Importante:</strong> esta página permite leer dentro de la web los artículos ya incorporados al repertorio. Para decisiones laborales, contrasta también las correcciones y acuerdos posteriores con el documento publicado. Actualizado: <time>${esc(agreement.updated)}</time>.</p><section><h2>Buscar por tema o artículo</h2><label for="agreement-search">Ej.: vacaciones, jornada, incapacidad, salario</label><input id="agreement-search" class="search" type="search" autocomplete="off" placeholder="Escribe una palabra"><p id="agreement-count" aria-live="polite"></p></section><div class="agreement"><aside><h2>Índice</h2>${agreement.chapters.map(c=>`<a href="#${esc(c.id)}">${esc(c.title)}</a>`).join('')}<a href="#modificaciones">Modificaciones</a><a href="#historicos">Históricos</a></aside><div id="agreement-results">${agreement.chapters.map(c=>`<section id="${esc(c.id)}" data-agreement-chapter><h2>${esc(c.title)}</h2><div class="agreement-articles">${c.articles.map(a=>{const firstParagraph=a.paragraphs?.[0]?.sourceId;const fallback=firstParagraph?link(`/legislacion/#${firstParagraph}`):agreement.sourceUrl;const external=firstParagraph?'':' target="_blank" rel="external noopener"';return `<article id="${esc(a.id)}" data-agreement-item data-search="${esc(`${c.title} ${a.title} ${agreementArticleText(a)}`.toLocaleLowerCase('es').normalize('NFD').replace(/\p{Diacritic}/gu,''))}"><h3><a class="anchor" href="#${esc(a.id)}">#</a> ${esc(a.title)}</h3><a href="${esc(fallback)}"${external}>${firstParagraph?'Leer artículo en esta web':'Consultar texto original ↗'}</a></article>`}).join('')}</div></section>`).join('')}<section id="modificaciones"><h2>Modificaciones y correcciones posteriores</h2>${agreement.amendments.map(a=>`<article><span class="pill">${esc(a.type)}</span> <time>${esc(a.date)}</time><h3>${esc(a.title)}</h3>${a.validFrom?`<p>Efectos desde: <time>${esc(a.validFrom)}</time></p>`:''}</article>`).join('')}</section><section id="historicos"><h2>Convenios históricos</h2><p>Relación orientativa desde 2009-2010. Cada versión debe consultarse en su fuente.</p><div class="history-grid">${agreement.history.map(h=>`<article><span class="pill">${esc(h.status)}</span><h3>${esc(h.period)}</h3><p>Publicado: <time>${esc(h.published)}</time></p>${h.note?`<p>${esc(h.note)}</p>`:''}<a href="${esc(h.url)}" target="_blank" rel="external noopener">Abrir fuente ↗</a></article>`).join('')}</div></section></div></div>`));
await writePage('seguridad', layout('Seguridad laboral', `<h1>Seguridad laboral por puesto</h1><p>Información preventiva general. La evaluación de riesgos del puesto y las instrucciones vigentes son la referencia.</p><div class="grid">${safety.map(s=>`<a class="card" href="${link(`/seguridad/${esc(s.slug)}/`)}"><strong>${esc(s.title)}</strong><span>${s.risks.length} riesgos destacados</span></a>`).join('')}</div>`));
for (const s of safety) await writePage(`seguridad/${s.slug}`, layout(`Seguridad: ${s.title}`, `<p><a href="${link('/seguridad/')}">← Puestos</a></p><h1>${esc(s.title)}</h1><h2>Riesgos a revisar</h2><ul>${s.risks.map(x=>`<li>${esc(x)}</li>`).join('')}</ul><h2>Medidas básicas</h2><ul>${s.measures.map(x=>`<li>${esc(x)}</li>`).join('')}</ul><p><a class="button" href="${esc(contactHref)}">Comunicar al comité</a></p>`));
await writePage('encuestas', layout('Encuestas', `<h1>Encuestas</h1><p>Publicamos resultados agregados; no introduzcas datos personales o de salud en campos libres.</p>${surveys.map(s=>`<article><span class="pill">${s.status==='active'?'Activa':'Cerrada'}</span><h2>${esc(s.title)}</h2><p>${esc(s.description)}</p>${site.links[s.urlKey] ? `<a class="button" href="${esc(site.links[s.urlKey])}">Participar</a>` : '<p>La participación todavía no está configurada.</p>'}</article>`).join('')}`));
await writePage('contacto', layout('Contacto', `<h1>Contacto y canales</h1><div class="grid"><a class="card" href="${esc(contactHref)}"><strong>Comité</strong><span>${site.links.contact ? 'Abrir el canal de contacto configurado.' : 'El canal de contacto todavía no está configurado.'}</span></a><a class="card" href="${esc(site.links.whatsapp)}"><strong>WhatsApp</strong><span>Novedades y avisos.</span></a><a class="card" href="${esc(site.links.n2)}"><strong>N2</strong><span>Canal externo configurado.</span></a></div><section class="notice"><h2>Privacidad</h2><p>No envíes afiliación sindical, salud u otros datos especialmente protegidos por canales generales. El administrador debe configurar un circuito específico antes de recogerlos.</p></section>`));
await writePage('ahora', layout('San Blas ahora', `<h1>San Blas ahora</h1><div class="stats"><div><strong>${tracking.filter(x=>x.status!=='closed').length}</strong><span>asuntos en seguimiento</span></div><div><strong>${surveys.filter(x=>x.status==='active').length}</strong><span>encuestas activas</span></div><div><strong>${events.filter(x=>new Date(x.date)>=new Date()).length}</strong><span>próximos eventos</span></div></div><h2>En seguimiento</h2>${tracking.map(x=>`<article><span class="pill">${esc(x.status)}</span><h3>${esc(x.title)}</h3><p>${esc(x.summary)}</p><time>Actualizado: ${esc(x.updated)}</time></article>`).join('')}<h2>Calendario</h2>${events.sort((a,b)=>a.date.localeCompare(b.date)).map(x=>`<article><time>${esc(x.date)}</time><h3><a href="${esc(link(x.url))}">${esc(x.title)}</a></h3><p>${esc(x.description)}</p></article>`).join('')}`));
await writePage('buscar', layout('Buscar', `<h1>Buscar</h1><label for="search">Convenio, noticias, seguridad y seguimiento</label><input id="search" class="search" type="search" autocomplete="off" placeholder="Ej.: vacaciones, taquillas, jornada"><p id="search-count" aria-live="polite"></p><div id="search-results"></div>`));
await writePage('publicar', layout('Publicar en tu filial', publisherHTML(site, taxonomy.categories)));

await mkdir(join(out,'assets'),{recursive:true});
await cp(join(root,'src/style.css'),join(out,'assets/style.css'));
await cp(join(root,'src/app.js'),join(out,'assets/app.js'));
await cp(join(root,'src/news.css'),join(out,'assets/news.css'));
for (const asset of ['publisher.js','publisher.css','editorial-model.js','editorial-render.js','editorial-storage.js','article-package.js','feed-import.js']) await cp(join(root,'src',asset),join(out,'assets',asset));
await writeFile(join(out,'external-news.json'),JSON.stringify(externalNews,null,2));
await cp(join(root,'src/agreement.js'),join(out,'assets/agreement.js'));
await cp(join(root,'src/agreement.css'),join(out,'assets/agreement.css'));
await cp(join(root,'content/agreement-guide.json'),join(out,'agreement-guide.json'));
await writeFile(join(out,'agreement-data.json'),JSON.stringify(agreement,null,2));
await cp(join(root,'config/taxonomy.json'),join(out,'taxonomy.json'));
await cp(join(root,'config/site.json'),join(out,'site-config.json'));
await cp(join(root,'static/images'),join(out,'images'),{recursive:true});
const base = site.baseUrl.replace(/\/$/,'');
const routes = ['redactar/', '', 'ahora/', 'buscar/', 'publicar/', 'noticias/', ...news.map(n=>`noticias/${n.slug}/`), 'convenio/', 'legislacion/', 'seguridad/', ...safety.map(s=>`seguridad/${s.slug}/`), 'encuestas/', 'contacto/'];
await writeFile(join(out,'sitemap.xml'),`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${routes.map(r=>`<url><loc>${base}/${r}</loc></url>`).join('')}</urlset>`);
await writeFile(join(out,'feed.xml'),`<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel><title>${esc(site.name)}</title><link>${base}</link><description>${esc(site.description)}</description>${news.map(n=>`<item><title>${esc(n.title)}</title><link>${base}/noticias/${esc(n.slug)}/</link><guid>${base}/noticias/${esc(n.slug)}/</guid><pubDate>${new Date(n.date+'T12:00:00Z').toUTCString()}</pubDate><description>${esc(n.summary)}</description><content:encoded>${esc((n.bodyHtml || (n.body||[]).map(p=>`<p>${esc(p)}</p>`).join('')).replaceAll('src="/',`src="${new URL(base).origin}/`))}</content:encoded><category domain="${base}/taxonomy.json#category">${esc(n.category)}</category>${(n.tags||[]).map(tag=>`<category domain="${base}/taxonomy.json#tag">${esc(tag)}</category>`).join('')}</item>`).join('')}</channel></rss>`);
await writeFile(join(out,'feed.json'),JSON.stringify({version:'https://jsonfeed.org/version/1.1',title:site.name,home_page_url:base,feed_url:`${base}/feed.json`,_sindical:{taxonomy:`${base}/taxonomy.json`,taxonomy_version:'1.0'},items:news.map(n=>({id:`${base}/noticias/${n.slug}/`,url:`${base}/noticias/${n.slug}/`,title:n.title,summary:n.summary,content_html:(n.bodyHtml || (n.body||[]).map(p=>`<p>${esc(p)}</p>`).join('')).replaceAll('src="/',`src="${new URL(base).origin}/`),date_published:`${n.date}T12:00:00Z`,tags:[n.category,...(n.tags||[])],_sindical:{category:n.category,tags:n.tags||[]}}))},null,2));
await writeFile(join(out,'robots.txt'),`User-agent: *\nAllow: /\nSitemap: ${base}/sitemap.xml\n`);
await writeFile(join(out,'local-news.json'),JSON.stringify(news.map(n=>({slug:n.slug,image:n.image||'',imageAlt:n.imageAlt||''})),null,2));
const searchItems = [
  ...news.map(n=>({title:n.title,summary:n.summary,url:link(`/noticias/${n.slug}/`),type:'Noticia local',text:`${n.title} ${n.summary} ${n.bodyText||''}`})),
  ...externalNews.map(n=>({title:n.title,summary:n.summary,url:n.url,type:n.source,text:`${n.title} ${n.summary}`})),
  ...agreement.chapters.flatMap(c=>c.articles.map(a=>({title:a.title,summary:c.title,url:link(`/convenio/#${a.id}`),type:'Convenio',text:`${c.title} ${a.title} ${agreementArticleText(a)}`}))),
  ...safety.map(s=>({title:s.title,summary:s.risks.join(' · '),url:link(`/seguridad/${s.slug}/`),type:'Seguridad',text:[s.title,...s.risks,...s.measures].join(' ')})),
  ...tracking.map(x=>({title:x.title,summary:x.summary,url:link('/ahora/'),type:'Seguimiento',text:`${x.title} ${x.summary}`}))
];
await writeFile(join(out,'search-index.json'),JSON.stringify(searchItems,null,2));
await writeFile(join(out,'admin.html'),layout('Administración',`<h1>Tu espacio de noticias</h1><p>Prepara artículos sin cuenta o entra en el panel para publicarlos en tu filial.</p><div class="actions"><a class="button" href="${link('/redactar/')}">Redactar sin cuenta</a><a class="button secondary" href="${link('/publicar/')}">Publicar en la filial</a></div>`));
console.log(`Built ${routes.length} pages and feeds in dist/`);

const writerPage = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><meta name="theme-color" content="#a51d2d"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; connect-src https:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; worker-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'"><title>Redactor de artículos · Sin cuenta</title><link rel="manifest" href="./manifest.webmanifest"><link rel="icon" href="./icon.svg"><link rel="stylesheet" href="../assets/style.css"></head><body><main>${publisherHTML({name:''}, taxonomy.categories, 'writer')}</main></body></html>`;
await writePage('redactar', writerPage);
await writeFile(join(out,'redactar/manifest.webmanifest'),JSON.stringify({name:'Redactor sindical',short_name:'Redactor',start_url:'./',scope:'./',display:'standalone',background_color:'#f7f3ea',theme_color:'#a51d2d',icons:[{src:'icon.svg',sizes:'any',type:'image/svg+xml',purpose:'any'}]}));
await writeFile(join(out,'redactar/icon.svg'),'<svg xmlns="http://www.w3.org/2000/svg" width="192" height="192" viewBox="0 0 192 192"><rect width="192" height="192" rx="32" fill="#a51d2d"/><path d="M52 48h88v96H52z" fill="#fff"/><path d="M68 72h56M68 92h56M68 112h36" fill="none" stroke="#a51d2d" stroke-width="8"/></svg>');
const writerVersion = createHash('sha256').update(writerPage);
for (const name of ['style.css','publisher.css','publisher.js','editorial-model.js','editorial-render.js','editorial-storage.js','article-package.js','feed-import.js']) writerVersion.update(await readFile(join(root,'src',name)));
await writeFile(join(out,'redactar/sw.js'),(await readFile(join(root,'src/writer-sw.js'),'utf8')).replace('WRITER_CACHE_VERSION',writerVersion.digest('hex').slice(0,16)));

const offlineModules = ['editorial-model.js','article-package.js','feed-import.js','editorial-render.js','editorial-storage.js','publisher.js'];
let offlineCode = '';
for (const name of offlineModules) offlineCode += (await readFile(join(root,'src',name),'utf8')).replace(/^import .*?;\s*$/gm,'').replace(/^export /gm,'') + '\n';
offlineCode = offlineCode.replace('const encoder =', 'const esc = escapeHTML;\nconst encoder =');
const offlineCSS = (await readFile(join(root,'src/style.css'),'utf8')) + (await readFile(join(root,'src/publisher.css'),'utf8'));
const offlineBody = publisherHTML({name:''},taxonomy.categories,'writer').replace(/<link[^>]+>/g,'').replace(/<script[^>]*>[\s\S]*?<\/script>/g,'');
await writeFile(join(out,'redactar/redactor-offline.html'), `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; connect-src https:; style-src 'unsafe-inline'; img-src data: blob:; base-uri 'none'; form-action 'none'"><title>Redactor sin conexión</title><style>${offlineCSS}</style></head><body><main>${offlineBody}</main><script type="module">${offlineCode.replace(/<\/script/gi,'<\\/script')}</script></body></html>`);
