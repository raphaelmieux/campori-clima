// Testes de ponta a ponta do Guia do Clima. Rodar: cd teste/e2e && npm ci && npm test
const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: '.',
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: {
    baseURL: 'http://localhost:8123',
    trace: 'off',
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
  },
  // o site é estático: um servidor simples na raiz do repositório basta
  webServer: {
    command: 'python3 -m http.server 8123 --bind 127.0.0.1',
    cwd: '../..',
    url: 'http://127.0.0.1:8123/index.html',
    reuseExistingServer: !process.env.CI,
    stdout: 'ignore',
    stderr: 'ignore',
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
});
