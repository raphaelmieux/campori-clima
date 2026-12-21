// Hora a hora, selo de confiança, comparação com o que aconteceu e avisos oficiais.
const { test, expect } = require('@playwright/test');
const { RESPOSTA, gerar, rotas } = require('./ajuda');

test.use({ serviceWorkers: 'block' });

test('hoje e amanhã, hora a hora, durante o evento', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-01-05T09:00:00-03:00'));
  await rotas(page, { previsao: gerar(['--resposta', RESPOSTA], '2027-01-05T08:00-03:00') });
  await page.goto('/');
  await expect(page.locator('#horas')).toBeVisible();
  await expect(page.locator('#horas-tit')).toHaveText('Hoje e amanhã, hora a hora');
  await expect(page.locator('.hora-dia h3')).toHaveText([/^Hoje · Ter 5\/1/, /^Amanhã · Qua 6\/1/]);
  await expect(page.locator('.hora-dia').first()).toContainText('Mais quente:');
  await expect(page.locator('.hora-dia').first()).toContainText('UV acima de 8:');
  await expect(page.locator('.chart-horas svg')).toHaveCount(2);
});

test('antes do evento: mostra os primeiros dias com previsão; sem previsão, some', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-28T09:00:00-03:00'));
  await rotas(page, { previsao: gerar(['--resposta', RESPOSTA], '2026-12-28T08:00-03:00') });
  await page.goto('/');
  await expect(page.locator('#horas-tit')).toHaveText('Primeiros dias com previsão, hora a hora');
  await page.unroute('**/data/previsao.json*');
  await rotas(page, { previsao: gerar(['--offline'], '2026-12-28T08:00-03:00') });
  await page.reload();
  await expect(page.locator('#ed-alpha svg').first()).toBeVisible();
  await expect(page.locator('#horas')).toBeHidden();
});

test('selo de confiança por distância do dia', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-01-03T09:00:00-03:00'));
  await rotas(page, { previsao: gerar(['--resposta', RESPOSTA], '2027-01-03T08:00-03:00') });
  await page.goto('/');
  const selo = (dia) => page.locator('#tabela tbody tr', { hasText: dia }).first().locator('.conf');
  await expect(selo('Seg 4/1')).toHaveText('alta');   // 1 dia
  await expect(selo('Qui 7/1')).toHaveText('média');  // 4 dias
  await expect(selo('Seg 11/1')).toHaveText('baixa'); // 8 dias
  await expect(page.locator('#tabela tbody tr', { hasText: 'Dom 17/1' }).locator('.conf')).toHaveCount(0); // estimativa
});

test('estimativa × o que aconteceu se preenche com os dias passados', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-01-08T09:00:00-03:00'));
  await rotas(page, { previsao: gerar(['--resposta', RESPOSTA], '2027-01-08T08:00-03:00') });
  await page.goto('/');
  await expect(page.locator('#comp tbody tr')).toHaveCount(4); // 4, 5, 6 e 7/jan
  await expect(page.locator('#comp-vazio')).toBeHidden();
  await expect(page.locator('#alerta-dias li', { hasText: 'Seg 4/1' })).toHaveCount(0); // alerta de dia passado não aparece
});

test('avisos oficiais e bloco da BNCC', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('a[href="https://alertas2.inmet.gov.br/"]')).toBeVisible();
  await expect(page.locator('.avisos')).toContainText('40199');
  await expect(page.locator('#entenda .bncc')).toContainText('EF08CI15');
});
