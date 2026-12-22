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

test('celular: "Enviar como imagem" compartilha um PNG com as marcações', async ({ page }) => {
  // simula a tela de compartilhar do celular (WhatsApp etc.) e guarda o que foi enviado
  await page.addInitScript(() => {
    window.__enviado = null;
    navigator.canShare = (d) => !!(d && d.files && d.files.length);
    navigator.share = async (d) => {
      const f = d.files[0], b = await createImageBitmap(f);
      window.__enviado = { nome: f.name, tipo: f.type, bytes: f.size, w: b.width, h: b.height };
    };
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.check('#check input[data-id="capa"]');
  await page.click('#btn-img');
  await expect.poll(() => page.evaluate(() => window.__enviado)).not.toBeNull();
  const f = await page.evaluate(() => window.__enviado);
  expect(f.nome).toBe('checklist-campori-clima.png');
  expect(f.tipo).toBe('image/png');
  expect(f.w).toBe(1080);
  expect(f.h).toBeGreaterThan(1000);
});

test('computador: "Enviar como imagem" baixa o PNG', async ({ page }) => {
  await page.addInitScript(() => { navigator.canShare = () => false; });
  await page.goto('/');
  const [d] = await Promise.all([page.waitForEvent('download'), page.click('#btn-img')]);
  expect(d.suggestedFilename()).toBe('checklist-campori-clima.png');
  await expect(page.locator('#btn-img')).toHaveText('Imagem salva!');
});
