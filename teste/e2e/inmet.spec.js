// Avisos oficiais do INMET para Barretos: a rotina filtra pelo código IBGE e a página mostra só os que estão valendo.
const { test, expect } = require('@playwright/test');
const path = require('path');
const { RESPOSTA, gerar, rotas } = require('./ajuda');

test.use({ serviceWorkers: 'block' });
const AVISOS = path.join(__dirname, 'fixtures/avisos_inmet.json');
const VAZIO = path.join(__dirname, 'fixtures/avisos_inmet_vazio.json');
const PORTAL = 'https://avisos.inmet.gov.br/';
const dados = (avisos) => gerar(['--resposta', RESPOSTA, '--avisos-resposta', avisos], '2027-01-08T08:00-03:00');

test('aviso para Barretos: cartão em destaque, link para o aviso e chamada no topo', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-01-08T09:00:00-03:00'));
  const j = dados(AVISOS);
  // só os de Barretos (3505500) que não foram encerrados
  expect(j.avisos_inmet.lista.map((a) => a.id)).toEqual([56897, 56910]);
  await rotas(page, { previsao: j });
  await page.goto('/');
  const card = page.locator('#inmet');
  await expect(card).toHaveClass(/ativo/);
  await expect(card.locator('.inmet-av')).toHaveCount(2);
  await expect(card.locator('.inmet-av').first()).toContainText('Tempestade');
  await expect(card.locator('.inmet-link').first()).toHaveAttribute('href', 'https://avisos.inmet.gov.br/56897');
  await expect(page.locator('#inmet-btn')).toHaveAttribute('href', PORTAL);
  await expect(page.locator('#status-inmet')).toBeVisible();
  await expect(page.locator('#status-inmet')).toContainText('2 avisos em vigor para Barretos');
  // nenhum link para o endereço antigo, que saiu do ar
  expect(await page.content()).not.toContain('alertas2.inmet');
});

test('aviso vencido some sozinho; sem aviso, o cartão diz isso e leva ao mapa', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-01-10T09:00:00-03:00'));
  await rotas(page, { previsao: dados(AVISOS) });
  await page.goto('/');
  await expect(page.locator('#inmet-txt')).toContainText('Nenhum aviso do INMET em vigor para Barretos');
  await expect(page.locator('#inmet .inmet-av')).toHaveCount(0);
  await expect(page.locator('#status-inmet')).toBeHidden();

  await page.unroute('**/data/previsao.json*');
  await rotas(page, { previsao: dados(VAZIO) });
  await page.reload();
  await expect(page.locator('#inmet-txt')).toContainText('Nenhum aviso');
  await expect(page.locator('#inmet-btn')).toHaveAttribute('href', PORTAL);
});

test('sem consulta ao INMET (sem rede), o botão leva ao portal oficial', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-01-08T09:00:00-03:00'));
  await rotas(page, { previsao: gerar(['--offline'], '2027-01-08T08:00-03:00') });
  await page.goto('/');
  await expect(page.locator('#inmet-txt')).toContainText('Mapa oficial');
  await expect(page.locator('#inmet-btn')).toHaveAttribute('href', PORTAL);
  await expect(page.locator('#inmet')).not.toHaveClass(/ativo/);
});
