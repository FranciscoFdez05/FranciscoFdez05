/* Escribe las últimas versiones publicadas en los README, entre las marcas UPDATES,
   y en updates.json, que la web usa cuando GitHub no le responde.
   Los nombres salen de projects.js. Solo se consultan repositorios públicos.
   Uso: node .github/scripts/updates.mjs (con GITHUB_TOKEN, más consultas por hora) */
import { readFileSync, writeFileSync } from 'node:fs';

const USER = 'FranciscoFdez05', COUNT = 6;
const FILES = [
  { file: 'README.md', lang: 'es', head: ['Proyecto', 'Versión', 'Fecha'] },
  { file: 'README.en.md', lang: 'en', head: ['Project', 'Version', 'Date'] },
];
const root = new URL('../../', import.meta.url);
const token = process.env.GITHUB_TOKEN;

/* Un fallo de red detiene el script: mejor dejar la lista anterior que publicar una incompleta. */
const get = async (url, headers = {}) => {
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(20000) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r;
};
const api = async path => (await get('https://api.github.com/' + path, {
  accept: 'application/vnd.github+json', ...(token && { authorization: `Bearer ${token}` }) }))?.json();

/* Igual que en la web: el último release o, si no hay, la primera versión con fecha del CHANGELOG.md. */
const latest = async repo => {
  const url = `https://github.com/${USER}/${repo}`;
  const r = await api(`repos/${USER}/${repo}/releases/latest`);
  if (r) return { repo, v: r.tag_name.replace(/^v/i, ''), date: r.published_at, url: r.html_url };
  const log = await (await get(`https://raw.githubusercontent.com/${USER}/${repo}/HEAD/CHANGELOG.md`))?.text();
  const m = log?.match(/^##\s*\[?v?(\d+(?:\.\d+)+)\]?(?:.*?(\d{4}-\d\d-\d\d))?/mi);
  return m?.[2] ? { repo, v: m[1], date: m[2], log: true, url: `${url}/blob/HEAD/CHANGELOG.md` } : null;
};

const categories = new Function(readFileSync(new URL('projects.js', root), 'utf8') + ';return CATEGORIES')();
const names = new Map(categories.flatMap(c => c.items).map(p => [p.repo, p.name]));
const repos = (await api(`users/${USER}/repos?per_page=100`)).filter(r => !r.fork && r.name !== USER).map(r => r.name);
const news = (await Promise.all(repos.map(latest))).filter(Boolean)
  .sort((a, b) => b.date.localeCompare(a.date) || a.repo.localeCompare(b.repo)).slice(0, COUNT);
if (!news.length) throw new Error('No se ha encontrado ninguna versión');

const json = new URL('updates.json', root), data = JSON.stringify(news.map(({ repo, v, date, log }) => ({ repo, v, date, log })), null, 2) + '\n';
let before = ''; try { before = readFileSync(json, 'utf8').replaceAll('\r\n', '\n') } catch {}
if (data !== before) { writeFileSync(json, data); console.log('Actualizado: updates.json') }

for (const { file, lang, head } of FILES) {
  const path = new URL(file, root), old = readFileSync(path, 'utf8'), nl = old.includes('\r\n') ? '\r\n' : '\n';
  const day = d => new Date(d.slice(0, 10) + 'T12:00Z').toLocaleDateString(lang, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const cell = s => s.replace(/[|\r\n]/g, ' ');
  const table = [`| ${head.join(' | ')} |`, '|---|---|---|',
    ...news.map(n => `| [${cell(names.get(n.repo) || n.repo)}](https://github.com/${USER}/${n.repo}) | [v${cell(n.v)}](${n.url}) | ${day(n.date)} |`)].join(nl);
  const marks = /(<!-- UPDATES:START -->)[\s\S]*?(<!-- UPDATES:END -->)/;
  if (!marks.test(old)) throw new Error(`Faltan las marcas UPDATES en ${file}`);
  const text = old.replace(marks, (_, a, b) => a + nl + nl + table + nl + nl + b);
  if (text !== old) { writeFileSync(path, text); console.log('Actualizado:', file) }
}
