/* Service worker do Guia do Clima: deixa o guia abrir sem internet no acampamento.
 * - Página e dados (index.html, data/*.json): rede primeiro, com limite de espera; sem rede, a última cópia salva.
 * - Arquivos fixos (CSS, JS, ícones, fontes, d3): cópia salva primeiro, atualizada em segundo plano.
 * - Open-Meteo: nunca passa por aqui (o app guarda a própria cópia por 1 hora).
 * Ao mudar a lista BASICOS ou a estratégia, troque VERSAO para descartar o cache antigo.
 */
const VERSAO = 'clima-v1';
const BASICOS = [
  './', 'index.html', 'manifest.webmanifest',
  'assets/style.css', 'assets/app.js', 'assets/logo.svg',
  'data/climatologia.json', 'data/previsao.json'
];
const EXTERNOS_OK = ['cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSAO).then((c) => c.addAll(BASICOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k !== VERSAO).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// a página manda a lista do que já carregou (ícones, fontes, d3) para ficar salvo desde a 1ª visita
self.addEventListener('message', (e) => {
  if (e.data && e.data.tipo === 'guardar' && Array.isArray(e.data.urls)) {
    e.waitUntil(caches.open(VERSAO).then((c) => Promise.all(e.data.urls.filter(podeGuardar).map((u) =>
      c.match(u).then((tem) => tem || fetch(u, { mode: new URL(u).origin === location.origin ? 'same-origin' : 'cors' })
        .then((r) => (r.ok ? c.put(u, r.clone()).then(() => fontesDoCss(c, u, r)) : null)).catch(() => null))))));
  }
});

// o CSS do Google Fonts aponta para os .woff2: guarda também, para os títulos não mudarem de fonte offline
async function fontesDoCss(c, u, r) {
  if (!u.startsWith('https://fonts.googleapis.com/')) return;
  const css = await r.text();
  // só os blocos /* latin */ e /* latin-ext */ (português); cirílico, grego etc. não são usados
  const blocos = css.split('/*').filter((bl) => /^\s*latin(-ext)?\s*\*\//.test(bl));
  const urls = blocos.flatMap((bl) => [...bl.matchAll(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/g)].map((m) => m[1]));
  await Promise.all(urls.map((f) => c.match(f).then((tem) => tem || fetch(f, { mode: 'cors' }).then((x) => (x.ok ? c.put(f, x) : null)).catch(() => null))));
}

function podeGuardar(u) {
  try {
    const url = new URL(u, location.href);
    return url.origin === location.origin || EXTERNOS_OK.includes(url.hostname);
  } catch (e) { return false; }
}

// mesma URL sem ?v=... (o app evita cache do navegador com um carimbo de tempo)
const chave = (req) => { const u = new URL(req.url); if (u.origin === location.origin) u.search = ''; return u.href; };

async function redePrimeiro(req, espera) {
  const c = await caches.open(VERSAO);
  try {
    const r = await Promise.race([fetch(req), new Promise((_, no) => setTimeout(() => no(new Error('lento')), espera))]);
    if (r.ok) c.put(chave(req), r.clone());
    return r;
  } catch (e) {
    const salvo = await c.match(chave(req)) || (req.mode === 'navigate' ? await c.match('index.html') : null);
    if (salvo) return salvo;
    throw e;
  }
}

async function salvoPrimeiro(req, ev) {
  const c = await caches.open(VERSAO);
  const salvo = await c.match(chave(req));
  const novo = fetch(req).then((r) => {
    if (r.ok) { const k = chave(req); c.put(k, r.clone()); fontesDoCss(c, k, r.clone()).catch(() => {}); }
    return r;
  }).catch(() => null);
  if (salvo) { ev.waitUntil(novo); return salvo; }
  return (await novo) || Response.error();
}

self.addEventListener('fetch', (ev) => {
  const req = ev.request;
  if (req.method !== 'GET' || !podeGuardar(req.url)) return; // Open-Meteo e o resto: direto na rede
  const u = new URL(req.url);
  const dinamico = req.mode === 'navigate' || (u.origin === location.origin && (u.pathname.endsWith('/') || /\.(html|json|webmanifest)$/.test(u.pathname)));
  ev.respondWith(dinamico ? redePrimeiro(req, 4000) : salvoPrimeiro(req, ev));
});
