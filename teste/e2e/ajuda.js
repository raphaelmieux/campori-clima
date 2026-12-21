// Funções comuns aos testes: dados gerados pelo script de verdade e rotas falsas para a API.
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const RAIZ = path.resolve(__dirname, '../..');
const RESPOSTA = path.join(__dirname, 'fixtures/resposta_alerta.json');
// "agora" dos testes: véspera da Alpha, 3/jan/2027 às 9h de Brasília
const AGORA = new Date('2027-01-03T09:00:00-03:00');

// roda scripts/atualizar_previsao.py e devolve o JSON gerado (sem tocar em data/previsao.json)
function gerar(args, geradoEm) {
  const saida = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'clima-')), 'previsao.json');
  execFileSync('python3', [path.join(RAIZ, 'scripts/atualizar_previsao.py'), ...args, '--saida', saida], { stdio: 'pipe' });
  const j = JSON.parse(fs.readFileSync(saida, 'utf-8'));
  if (geradoEm) j.gerado_em = geradoEm;
  return j;
}
const horasAntes = (h, base = AGORA) => new Date(base.getTime() - h * 3600e3).toISOString();

// previsao.json servido pelo teste e a API do Open-Meteo respondida com a resposta de exemplo
async function rotas(page, { previsao, resposta = null }) {
  const chamadas = [];
  await page.route('**/data/previsao.json*', (r) => r.fulfill({ json: previsao }));
  await page.route('https://api.open-meteo.com/**', (r) => {
    chamadas.push(r.request().url());
    return resposta ? r.fulfill({ json: resposta }) : r.abort();
  });
  return chamadas;
}
const resposta = () => JSON.parse(fs.readFileSync(RESPOSTA, 'utf-8'));

// quadro de alerta como dados: [{dia, tipos:[...]}]
async function lerAlertas(page) {
  return page.$$eval('#alerta-dias li', (lis) => lis.map((li) => ({
    dia: li.querySelector('.quando b').textContent,
    tipos: [...li.querySelectorAll('.achip')].map((c) => c.classList[1]),
  })));
}

module.exports = { RAIZ, RESPOSTA, AGORA, gerar, horasAntes, rotas, resposta, lerAlertas };
