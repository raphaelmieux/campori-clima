// Nenhuma imagem quebrada, d3 com hash conferido e página sem erro, no computador e no celular.
const { test, expect } = require('@playwright/test');

test.use({ serviceWorkers: 'block' });

for (const largura of [1280, 390]) {
  test(`sem imagem quebrada nem erro em ${largura}px`, async ({ page }) => {
    const erros = [];
    page.on('pageerror', (e) => erros.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !/open-meteo|Failed to load resource/.test(m.text())) erros.push(m.text()); });
    await page.setViewportSize({ width: largura, height: 900 });
    await page.goto('/');
    await expect(page.locator('#ed-alpha svg').first()).toBeVisible();
    expect(await page.evaluate(() => typeof window.d3)).toBe('object'); // SRI conferido, senão o d3 não carrega
    // rola até o fim para os ícones com loading="lazy" carregarem
    for (let y = 0; y < 20; y++) { await page.mouse.wheel(0, 900); await page.waitForTimeout(80); }
    await page.waitForLoadState('networkidle');
    const quebradas = await page.$$eval('img', (is) => is.filter((i) => i.offsetParent && (!i.complete || i.naturalWidth === 0)).map((i) => i.src));
    expect(quebradas).toEqual([]);
    const largo = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(largo).toBeLessThanOrEqual(0);
    expect(erros).toEqual([]);
  });
}
