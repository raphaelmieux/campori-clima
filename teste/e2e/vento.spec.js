// Vento hora a hora, gráfico de Beaufort por dia, máxima coerente com as horas e faixa do topo.
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { AGORA, RESPOSTA, gerar, horasAntes, rotas, resposta } = require('./ajuda');

test.use({ serviceWorkers: 'block' });
test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(AGORA); });

// resposta com a máxima de 4/1 bem acima da maior hora do dia (como aconteceu com dados reais: 39 °C x 32 °C)
function respostaComPico() {
  const r = resposta();
  const i = r.daily.time.indexOf('2027-01-04');
  const horas = r.hourly.time.map((t, j) => [t, r.hourly.temperature_2m[j]]).filter(([t]) => t.startsWith('2027-01-04')).map(([, v]) => v);
  r.daily.temperature_2m_max[i] = Math.max(...horas) + 7;
  return { r, maiorHora: Math.round(Math.max(...horas)) };
}
const maxima = (page) => page.locator('#ed-alpha .dia-slide[data-data="2027-01-04"] .ceu');

test('máxima fora da curva vira a maior hora, igual no script e no navegador', async ({ browser }) => {
  const { r, maiorHora } = respostaComPico();
  const arq = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pico-')), 'resposta.json');
  fs.writeFileSync(arq, JSON.stringify(r));
  const py = gerar(['--resposta', arq], horasAntes(1));
  expect(py.dias.find((d) => d.data === '2027-01-04').tmax_hi).toBe(maiorHora);

  const ctxA = await browser.newContext({ serviceWorkers: 'block' });
  const a = await ctxA.newPage(); await a.clock.setFixedTime(AGORA);
  await rotas(a, { previsao: py });
  await a.goto('/');
  await expect(maxima(a)).toContainText(`máxima ${maiorHora} °C`);

  // JSON antigo + consulta ao vivo: o JS aplica a mesma regra
  const ctxB = await browser.newContext({ serviceWorkers: 'block' });
  const b = await ctxB.newPage(); await b.clock.setFixedTime(AGORA);
  const chamadas = await rotas(b, { previsao: gerar(['--offline'], horasAntes(6)), resposta: r });
  await b.goto('/');
  await expect(maxima(b)).toContainText(`máxima ${maiorHora} °C`);
  expect(chamadas).toHaveLength(1);
  await ctxA.close(); await ctxB.close();
});

test('vento: painel hora a hora, resumo das rajadas e Beaufort com um ponto por dia', async ({ page }) => {
  await rotas(page, { previsao: gerar(['--resposta', RESPOSTA], horasAntes(1)) });
  await page.goto('/');
  const slide = page.locator('#ed-alpha .dia-slide.previsto').first();
  await expect(slide.locator('.chart-horas .pn')).toHaveText(['Temperatura e sensação térmica (°C)', 'Índice UV', 'Chance de chuva (%)', 'Vento e rajadas (km/h)']);
  await expect(slide.locator('.hr-resumo')).toContainText('Rajadas mais fortes:');
  // 8 dias da Alpha: 8 pontos de vento médio no gráfico de Beaufort
  await expect(page.locator('#ed-alpha [data-c="vento"] svg circle')).toHaveCount(8);
  await expect(page.locator('#ed-alpha [data-c="vento"] .bft').first()).toBeVisible();
});

test('faixa do topo: explica as cores enquanto houver dia estimado', async ({ page }) => {
  await rotas(page, { previsao: gerar(['--offline'], horasAntes(1)) });
  await page.goto('/');
  await expect(page.locator('#ribbon')).toBeVisible();
  await expect(page.locator('#ribbon-txt')).toContainText('Dias a mais de 16 dias');
  await page.unroute('**/data/previsao.json*');
  await rotas(page, { previsao: gerar(['--resposta', RESPOSTA], horasAntes(1)) });
  await page.reload();
  await expect(page.locator('#ribbon-txt')).toContainText('traço verde');
});
