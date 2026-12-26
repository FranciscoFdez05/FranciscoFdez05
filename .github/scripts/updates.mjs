/* Escribe las últimas versiones publicadas en updates.json, que la web usa cuando GitHub no le responde.
   Solo se consultan repositorios públicos.
   Uso: node .github/scripts/updates.mjs (con GITHUB_TOKEN, más consultas por hora) */
import { readFileSync, writeFileSync } from 'node:fs';

const USER = 'FranciscoFdez05', COUNT = 6;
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
  const r = await api(`repos/${USER}/${repo}/releases/latest`);
  if (r) return { repo, v: r.tag_name.replace(/^v/i, ''), date: r.published_at };
  const log = await (await get(`https://raw.githubusercontent.com/${USER}/${repo}/HEAD/CHANGELOG.md`))?.text();
  const m = log?.match(/^##\s*\[?v?(\d+(?:\.\d+)+)\]?(?:.*?(\d{4}-\d\d-\d\d))?/mi);
  return m?.[2] ? { repo, v: m[1], date: m[2], log: true } : null;
};

const repos = (await api(`users/${USER}/repos?per_page=100`)).filter(r => !r.fork && r.name !== USER).map(r => r.name);
const news = (await Promise.all(repos.map(latest))).filter(Boolean)
  .sort((a, b) => b.date.localeCompare(a.date) || a.repo.localeCompare(b.repo)).slice(0, COUNT);
if (!news.length) throw new Error('No se ha encontrado ninguna versión');

const json = new URL('updates.json', root), data = JSON.stringify(news.map(({ repo, v, date, log }) => ({ repo, v, date, log })), null, 2) + '\n';
let before = ''; try { before = readFileSync(json, 'utf8').replaceAll('\r\n', '\n') } catch {}
if (data !== before) { writeFileSync(json, data); console.log('Actualizado: updates.json') }
