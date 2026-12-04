import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
export function configureInstance(config, env) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(env.GITHUB_REPOSITORY || '')) throw new Error('No se reconoce la cuenta y el repositorio de GitHub.');
  const [owner, repo] = env.GITHUB_REPOSITORY.split('/');
  const name = String(env.SITE_NAME || '').trim().slice(0, 100);
  if (!name) throw new Error('Escribe el nombre de la filial.');
  const basePath = repo.toLowerCase() === `${owner.toLowerCase()}.github.io` ? '' : `/${repo}`;
  const result = { ...config, name, shortName: String(env.SHORT_NAME || name).trim().slice(0, 100), localNewsLabel: String(env.SHORT_NAME || name).toLocaleUpperCase('es').slice(0, 24), baseUrl: `https://${owner}.github.io${basePath}`, basePath, indexar: env.INDEX_SITE === 'true' };
  if (env.RSS_URL?.trim()) {
    const url = new URL(env.RSS_URL.trim());
    if (url.protocol !== 'https:' || url.username || url.password) throw new Error('La fuente RSS debe usar HTTPS.');
    result.feeds = [{ name: String(env.RSS_NAME || 'Sindicato').slice(0, 100), url: url.href, type: 'rss', enabled: true, limit: 24 }];
  }
  result.publishing = { editorUrl: '' };
  return result;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const file = new URL('../config/site.json', import.meta.url);
  const config = configureInstance(JSON.parse(await readFile(file, 'utf8')), process.env);
  await writeFile(file, JSON.stringify(config, null, 2) + '\n');
  console.log(`Configurada ${config.name}: ${config.baseUrl}`);
}
