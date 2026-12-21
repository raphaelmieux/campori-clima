// Consulta ao vivo ao Open-Meteo: só com rotina antiga (mais de 3 h) e com cópia de 1 h no aparelho.
const { test, expect } = require('@playwright/test');
const { AGORA, gerar, horasAntes, rotas, resposta } = require('./ajuda');

test.use({ serviceWorkers: 'block' });
test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(AGORA); });

test('rotina recente: nenhuma consulta', async ({ page }) => {
  const chamadas = await rotas(page, { previsao: gerar(['--offline'], horasAntes(1)), resposta: resposta() });
  await page.goto('/'); await expect(page.locator('#ed-alpha svg').first()).toBeVisible();
  await page.waitForTimeout(500);
  expect(chamadas).toHaveLength(0);
});

test('rotina antiga: 1 consulta, e a cópia do aparelho vale por 1 hora', async ({ page }) => {
  const chamadas = await rotas(page, { previsao: gerar(['--offline'], horasAntes(5)), resposta: resposta() });
  await page.goto('/'); await expect(page.locator('#atualizado')).toContainText('ao vivo');
  expect(chamadas).toHaveLength(1);
  await page.reload(); await expect(page.locator('#atualizado')).toContainText('ao vivo');
  expect(chamadas).toHaveLength(1);
  // cópia com mais de 1 hora: consulta de novo
  await page.evaluate(() => {
    const k = 'campori-clima-ao-vivo', c = JSON.parse(localStorage.getItem(k));
    c.t -= 2 * 3600e3; localStorage.setItem(k, JSON.stringify(c));
  });
  await page.reload(); await expect(page.locator('#atualizado')).toContainText('ao vivo');
  expect(chamadas).toHaveLength(2);
});

test('durante o evento pede também os dias que já passaram', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-01-08T09:00:00-03:00'));
  const chamadas = await rotas(page, { previsao: gerar(['--offline'], '2027-01-08T01:00-03:00'), resposta: resposta() });
  await page.goto('/'); await expect(page.locator('#atualizado')).toContainText('ao vivo');
  expect(new URL(chamadas[0]).searchParams.get('past_days')).toBe('4');
});
