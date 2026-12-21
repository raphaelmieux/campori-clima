// Alerta de tempo severo: a regra do script (Python) e a do navegador (JS) dão o mesmo resultado.
const { test, expect } = require('@playwright/test');
const { AGORA, RESPOSTA, gerar, horasAntes, rotas, resposta, lerAlertas } = require('./ajuda');

test.use({ serviceWorkers: 'block' });
test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(AGORA); });

test('Python e JS marcam os mesmos alertas, nos mesmos dias', async ({ browser }) => {
  // A: alertas calculados pelo script
  const py = gerar(['--resposta', RESPOSTA], horasAntes(1));
  const ctxA = await browser.newContext({ serviceWorkers: 'block' });
  const a = await ctxA.newPage(); await a.clock.setFixedTime(AGORA);
  const chamadasA = await rotas(a, { previsao: py });
  await a.goto('/'); await expect(a.locator('#alerta')).toBeVisible();
  const doScript = await lerAlertas(a);

  // B: JSON só com climatologia (antigo) + API ao vivo: os alertas saem do JS
  const off = gerar(['--offline'], horasAntes(6));
  const ctxB = await browser.newContext({ serviceWorkers: 'block' });
  const b = await ctxB.newPage(); await b.clock.setFixedTime(AGORA);
  const chamadasB = await rotas(b, { previsao: off, resposta: resposta() });
  await b.goto('/'); await expect(b.locator('#alerta')).toBeVisible();
  const doJs = await lerAlertas(b);

  expect(chamadasA).toHaveLength(0);
  expect(chamadasB).toHaveLength(1);
  expect(doJs).toEqual(doScript);

  // e bate com o que o script gravou (dias de hoje em diante, sem repetir 11/1)
  const esperado = new Map();
  py.dias.filter((d) => d.alertas.length && d.data >= '2027-01-03').forEach((d) => esperado.set(d.dia, d.alertas.map((x) => x.tipo)));
  expect(doScript).toEqual([...esperado].map(([dia, tipos]) => ({ dia, tipos })));
  // os cinco tipos aparecem no exemplo, cada um com a sua orientação
  const tipos = new Set(doScript.flatMap((d) => d.tipos));
  expect([...tipos].sort()).toEqual(['calor', 'chuva', 'rajada', 'trovoada', 'uv']);
  await expect(a.locator('#alerta-dicas p')).toHaveCount(5);
  await ctxA.close(); await ctxB.close();
});

test('sem previsão de modelo não há alerta', async ({ page }) => {
  await rotas(page, { previsao: gerar(['--offline'], horasAntes(1)) });
  await page.goto('/');
  await expect(page.locator('#status-main')).toContainText('estimativa climatológica');
  await expect(page.locator('#alerta')).toBeHidden();
});
