import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const root = new URL('../', import.meta.url).pathname.replace(/^\/(.:)/, '$1');
const site = JSON.parse(await readFile(join(root, 'config/site.json'), 'utf8'));
const fallback = JSON.parse(await readFile(join(root, 'content/feed-fallback.json'), 'utf8'));
const target = join(root, 'content/.generated');
const decode = (value='') => value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#039;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
const tag = (xml, name) => decode(xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${name}>`, 'i'))?.[1] || '');
const imageFrom = (value='') => value.match(/<(?:media:content|media:thumbnail)[^>]+url=["']([^"']+)["']/i)?.[1] || value.match(/<enclosure[^>]+url=["']([^"']+)["'][^>]+type=["']image\//i)?.[1] || value.match(/<img[^>]+(?:src|data-src)=["']([^"']+)["']/i)?.[1] || '';

function parseRss(xml, source, limit) {
  return [...xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)].slice(0, limit).map(([, item]) => ({ source, title: tag(item, 'title'), url: tag(item, 'link'), image: imageFrom(item), summary: tag(item, 'description'), date: new Date(tag(item, 'pubDate') || Date.now()).toISOString(), type: 'external' })).filter(item => item.title && /^https?:\/\//.test(item.url));
}

function parseSb(html, source, base, limit) {
  const seen = new Set(); const items = []; const months={ene:0,feb:1,mar:2,abr:3,may:4,jun:5,jul:6,ago:7,sep:8,oct:9,nov:10,dic:11};
  for (const match of html.matchAll(/<a[^>]+href=["'](noticia\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const url = new URL(match[1], base).href; if (seen.has(url)) continue; seen.add(url);
    const text = decode(match[2]).replace(/^(Portada|Destacada)\s+/i, '').replace(/^Noticia\s+[—-]?\s*/i, '');
    const dateMatch = text.match(/(\d{1,2})\s+(Ene|Feb|Mar|Abr|May|Jun|Jul|Ago|Sep|Oct|Nov|Dic)[a-z]*\s+(\d{4})/i);
    const date=dateMatch ? new Date(Date.UTC(Number(dateMatch[3]),months[dateMatch[2].slice(0,3).toLowerCase()],Number(dateMatch[1]))).toISOString() : new Date().toISOString();
    const title=text.replace(dateMatch?.[0] || '', '').replace(/\s*(Leer\s*→?|Sindicalistas de Base.*)$/i, '').trim();
    const imageMatch=match[2].match(/<img[^>]+(?:src|data-src)=["']([^"']+)["']/i);
    const image=imageMatch ? new URL(imageMatch[1],base).href : '';
    if (title.length > 12) items.push({source,title,url,image,summary:'Actualidad publicada por Sindicalistas de Base.',date,type:'external'});
    if (items.length >= limit) break;
  }
  return items;
}

const collected=[]; const errors=[];
for (const feed of site.feeds.filter(f => f.enabled)) {
  try {
    if(feed.type==='rss'){
      const perPage=Math.ceil((feed.limit||10)/(feed.pages||1));
      for(let page=1;page<=(feed.pages||1);page++){
        const url=new URL(feed.url); if(page>1)url.searchParams.set('paged',String(page));
        const response=await fetch(url,{headers:{'user-agent':'SindicalFederado/0.2 (+https://github.com/GofioDesign/sindical-federado)'},signal:AbortSignal.timeout(15000)});
        if(!response.ok)throw new Error(`HTTP ${response.status}`); collected.push(...parseRss(await response.text(),feed.name,perPage));
      }
    }else{
      const response=await fetch(feed.url,{headers:{'user-agent':'SindicalFederado/0.2 (+https://github.com/GofioDesign/sindical-federado)'},signal:AbortSignal.timeout(20000)});
      if(!response.ok)throw new Error(`HTTP ${response.status}`); collected.push(...parseSb(await response.text(),feed.name,feed.url,feed.limit||8));
    }
  } catch (error) { errors.push({source:feed.name,message:error.message}); }
}
const activeSources = new Set(site.feeds.filter(feed=>feed.enabled).map(feed=>feed.name));
for (const item of fallback) if (activeSources.has(item.source) && !collected.some(current=>current.url===item.url)) collected.push(item);
const seenUrls = new Set();
for (let index=0;index<collected.length;) { if(seenUrls.has(collected[index].url)) collected.splice(index,1); else { seenUrls.add(collected[index].url); index++; } }
const enrich=async item=>{
  try {
    const response=await fetch(item.url,{headers:{'user-agent':'SindicalFederado/0.2 (+https://github.com/GofioDesign/sindical-federado)'},signal:AbortSignal.timeout(10000)});
    if(!response.ok)return; const html=await response.text();
    const image=html.match(/<meta[^>]+(?:property|name)=["']og:image["'][^>]+content=["']([^"']+)["']/i)?.[1] || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']og:image["']/i)?.[1];
    if(image)item.image=new URL(image,item.url).href;
    if(item.summary==='Actualidad publicada por Sindicalistas de Base.'){
      const description=html.match(/<meta[^>]+(?:property|name)=["']og:description["'][^>]+content=["']([^"']+)["']/i)?.[1] || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']og:description["']/i)?.[1];
      if(description){const clean=decode(description);item.summary=clean.toLocaleLowerCase('es').startsWith(item.title.toLocaleLowerCase('es'))?clean.slice(item.title.length).trim():clean;}
    }
  } catch {}
};
const pending=collected.filter(item=>!item.image || item.summary==='Actualidad publicada por Sindicalistas de Base.');
for(let index=0;index<pending.length;index+=5)await Promise.all(pending.slice(index,index+5).map(enrich));
await mkdir(target,{recursive:true});
await writeFile(join(target,'external-news.json'),JSON.stringify(collected.sort((a,b)=>b.date.localeCompare(a.date)),null,2));
await writeFile(join(target,'ingestion-status.json'),JSON.stringify({generatedAt:new Date().toISOString(),items:collected.length,errors},null,2));
console.log(`Ingested ${collected.length} external items${errors.length ? ` (${errors.length} source errors)` : ''}`);
