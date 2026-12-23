// Sem internet: o service worker guarda o site, inclusive ícones lazy, e a página abre com os gráficos.
const { test, expect } = require('@playwright/test');

test('abre sem internet depois da primeira visita', async ({ context, page }) => {
  await context.route('https://api.open-meteo.com/**', (r) => r.abort());
  await page.goto('/');
  await expect(page.locator('#ed-alpha svg').first()).toBeVisible();
  // espera o service worker guardar a página e a lista de recursos (com um ícone lazy que nunca apareceu na tela)
  await expect.poll(() => page.evaluate(async () => {
    const ks = await caches.keys(); let urls = [];
    for (const k of ks) urls = urls.concat((await (await caches.open(k)).keys()).map((r) => r.url));
    return ['icones/13.svg', 'icones/20.svg', 'd3.min.js', 'app.js'].every((p) => urls.some((u) => u.includes(p)));
  }), { timeout: 20_000 }).toBe(true);

  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('#atualizado')).toContainText('Sem internet');
  await expect(page.locator('#ed-alpha [data-c] svg')).toHaveCount(5); // os 5 gráficos fixos da edição
  for (let y = 0; y < 20; y++) { await page.mouse.wheel(0, 900); await page.waitForTimeout(60); }
  await page.waitForTimeout(500);
  const quebradas = await page.$$eval('img', (is) => is.filter((i) => i.offsetParent && (!i.complete || i.naturalWidth === 0)).map((i) => i.src));
  expect(quebradas).toEqual([]);
});
