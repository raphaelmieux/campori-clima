// Datas e horas da página sempre no horário de Brasília, mesmo com o aparelho em outro fuso.
const { test, expect } = require('@playwright/test');
const path = require('path');
const { RESPOSTA, gerar, rotas } = require('./ajuda');

test.use({ serviceWorkers: 'block', timezoneId: 'Europe/London' });

test('aparelho em Londres: "Dados de" e consulta do INMET no horário de Brasília', async ({ page }) => {
  // 23h30 em Brasília de 7/1 = 2h30 de 8/1 em Londres: a data também não pode virar
  await page.clock.setFixedTime(new Date('2027-01-07T23:30:00-03:00'));
  const j = gerar(['--resposta', RESPOSTA, '--avisos-resposta', path.join(__dirname, 'fixtures/avisos_inmet.json')], '2027-01-07T23:10-03:00');
  j.avisos_inmet.consultado_em = '2027-01-07T23:10-03:00';
  await rotas(page, { previsao: j });
  await page.goto('/');
  await expect(page.locator('#atualizado')).toHaveText('Dados de 07/01/2027, 23:10');
  await expect(page.locator('#inmet-txt')).toContainText('07/01/2027, 23:10');
  // "Hoje" continua sendo 7/1 no carrossel
  await expect(page.locator('#ed-alpha .dchip[aria-current="true"] small')).toHaveText('Hoje');
  await expect(page.locator('#ed-alpha .dchip[aria-current="true"] b')).toHaveText('7/1');
});
