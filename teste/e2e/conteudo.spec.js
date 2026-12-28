// Dia a dia (carrossel), selo de confiança, comparação com o que aconteceu e avisos oficiais.
const { test, expect } = require('@playwright/test');
const { RESPOSTA, gerar, rotas } = require('./ajuda');

test.use({ serviceWorkers: 'block' });

test('dia a dia: carrossel dentro da edição, abre em hoje, e dia passado vira "como foi"', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date('2027-01-08T09:00:00-03:00'));
  await rotas(page, { previsao: gerar(['--resposta', RESPOSTA], '2027-01-08T08:00-03:00') });
  await page.goto('/');
  const alpha = page.locator('#ed-alpha .dias-ed');
  await expect(alpha).toBeVisible();
  // datas da Alpha com previsão de modelo (4 a 11/jan); começa no dia de hoje
  await expect(alpha.locator('.dchip b')).toHaveText(['4/1', '5/1', '6/1', '7/1', '8/1', '9/1', '10/1', '11/1']);
  await expect(alpha.locator('.dchip[aria-current="true"] b')).toHaveText('8/1');
  await expect(alpha.locator('.dia-slide.previsto').first().locator('h3')).toContainText('Hoje · Sex 8/1');
  // dias passados: texto de como foi e o registro hora a hora, com a chuva que caiu (mm)
  await expect(alpha.locator('.dia-slide.relato')).toHaveCount(4);
  const relato = alpha.locator('.relato[data-data="2027-01-05"]');
  await expect(relato.locator('.rel-txt')).toContainText('Choveu 18,5');
  await expect(relato.locator('.hr-resumo')).toContainText('Choveu: 14h–20h');
  await expect(relato.locator('.chart-horas svg')).toHaveCount(1);
  await expect(relato.locator('.chart-horas .pn').nth(2)).toHaveText('Chuva que caiu (mm por hora)');
  await expect(alpha.locator('.previsto .chart-horas .pn').nth(2)).toHaveText('Chance de chuva (%)');
  // datas, setas e deslizar mudam o dia visível
  await alpha.locator('.dchip[data-data="2027-01-05"]').click();
  await expect(alpha.locator('.dchip[aria-current="true"] b')).toHaveText('5/1');
  await alpha.locator('.dnav[data-dir="1"]').click();
  await expect(alpha.locator('.dchip[aria-current="true"] b')).toHaveText('6/1');
  await alpha.locator('.dias-trilho').evaluate((t) => t.scrollTo({ left: t.querySelector('[data-data="2027-01-10"]').offsetLeft, behavior: 'instant' }));
  await expect(alpha.locator('.dchip[aria-current="true"] b')).toHaveText('10/1');
  // a Ômega tem o próprio carrossel, com os dias dela
  await page.click('#tab-omega');
  await expect(page.locator('#ed-omega .dchip b')).toHaveText(['11/1', '12/1', '13/1', '14/1', '15/1', '16/1']);
  await expect(page.locator('#ed-omega .chart-horas svg').first()).toBeVisible();
});

test('antes do evento: só previsão; sem previsão de modelo, o carrossel some', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-28T09:00:00-03:00'));
  await rotas(page, { previsao: gerar(['--resposta', RESPOSTA], '2026-12-28T08:00-03:00') });
  await page.goto('/');
  await expect(page.locator('#ed-alpha .dias-ed')).toBeVisible();
  await expect(page.locator('#ed-alpha .relato')).toHaveCount(0);
  await expect(page.locator('#ed-alpha .dchip[aria-current="true"] b')).toHaveText('4/1');
  await page.unroute('**/data/previsao.json*');
  await rotas(page, { previsao: gerar(['--offline'], '2026-12-28T08:00-03:00') });
  await page.reload();
  await expect(page.locator('#ed-alpha svg').first()).toBeVisible();
  await expect(page.locator('#ed-alpha .dias-ed')).toBeHidden();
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
  await expect(page.locator('#inmet-btn')).toHaveAttribute('href', 'https://avisos.inmet.gov.br/');
  await expect(page.locator('.avisos')).toContainText('40199');
  await expect(page.locator('#entenda .bncc')).toContainText('EF08CI15');
});
