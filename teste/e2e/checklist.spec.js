// "Imprimir checklist": só o checklist, com as marcações, sempre em uma página.
const { test, expect } = require('@playwright/test');

test.use({ serviceWorkers: 'block' });

const paginas = (pdf) => (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;

for (const marcados of ['nenhum', 'todos']) {
  test(`cabe em uma página de A4 a A6 (${marcados} marcado)`, async ({ page }) => {
    await page.goto('/');
    if (marcados === 'todos') await page.$$eval('#check input', (bs) => bs.forEach((b) => { b.checked = true; b.dispatchEvent(new Event('change')); }));
    for (const format of ['A4', 'Letter', 'Legal', 'A5', 'A6']) {
      await page.evaluate(() => document.documentElement.classList.add('imprimir-checklist'));
      const pdf = await page.pdf({ format, printBackground: true });
      expect(paginas(pdf), format).toBe(1);
    }
  });
}

test('marcações ficam salvas no aparelho', async ({ page }) => {
  await page.goto('/');
  await page.check('#check input[data-id="capa"]');
  await page.reload();
  await expect(page.locator('#check input[data-id="capa"]')).toBeChecked();
  await expect(page.locator('#ck-cont')).toContainText('1 de');
});
