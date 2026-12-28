// Sensação térmica: linha no hora a hora, indicador da edição, pílula nos cartões e estimativa nos dias sem previsão.
const { test, expect } = require('@playwright/test');
const { AGORA, RESPOSTA, gerar, horasAntes, rotas, resposta } = require('./ajuda');

test.use({ serviceWorkers: 'block' });

test('sensação em destaque: indicador, gráfico do dia, pílula e "Como foi"', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-01-08T09:00:00-03:00'));
  await rotas(page, { previsao: gerar(['--resposta', RESPOSTA], '2027-01-08T08:00-03:00') });
  await page.goto('/');
  const ed = page.locator('#ed-alpha');
  await expect(ed.locator('[data-k="sens"]')).toHaveText(/\d+(–\d+)? °C/);
  // gráfico de temperatura por dia ganhou a série da sensação
  await expect(ed.locator('.legend').first()).toContainText('Sensação térmica');
  const hoje = ed.locator('.dia-slide[data-data="2027-01-08"]');
  await expect(hoje.locator('.sens-pill')).toContainText('Sensação até');
  await expect(hoje.locator('.chart-horas .pn').first()).toHaveText('Temperatura e sensação térmica (°C)');
  await expect(hoje.locator('.chart-horas path[stroke="var(--c-sens)"]')).toHaveCount(1);
  await expect(hoje.locator('.hr-resumo')).toContainText('sensação de');
  const passou = ed.locator('.relato[data-data="2027-01-05"]');
  await expect(passou.locator('.sens-pill')).toContainText('Sensação chegou a');
  await expect(passou.locator('.rt small').nth(1)).toHaveText('Sensação');
});

test('dias sem previsão: sensação estimada pelo índice de calor, sem alerta', async ({ page }) => {
  await page.clock.setFixedTime(AGORA);
  const off = gerar(['--offline'], horasAntes(1));
  const d = off.dias[0];
  // 32–33 °C com 50–60% de umidade à tarde: índice de calor de uns 34 a 40 °C
  expect(d.sens_lo).toBeGreaterThanOrEqual(33);
  expect(d.sens_hi).toBeLessThanOrEqual(41);
  expect(off.dias.every((x) => x.alertas.length === 0)).toBe(true);
  await rotas(page, { previsao: off });
  await page.goto('/');
  await expect(page.locator('#ed-alpha [data-k="sens-nota"]')).toContainText('estimada pelo índice de calor');
});

test('consulta ao vivo (JS) mostra a mesma sensação do script', async ({ browser }) => {
  const py = gerar(['--resposta', RESPOSTA], horasAntes(1));
  const ler = async (previsao, resp) => {
    const ctx = await browser.newContext({ serviceWorkers: 'block' });
    const p = await ctx.newPage(); await p.clock.setFixedTime(AGORA);
    await rotas(p, { previsao, resposta: resp });
    await p.goto('/');
    await expect(p.locator('#ed-alpha .dia-slide .sens-pill').first()).toBeVisible();
    const out = [await p.locator('#ed-alpha [data-k="sens"]').textContent(), await p.locator('#ed-alpha .dia-slide .sens-pill').first().textContent()];
    await ctx.close();
    return out;
  };
  expect(await ler(gerar(['--offline'], horasAntes(6)), resposta())).toEqual(await ler(py, null));
});
