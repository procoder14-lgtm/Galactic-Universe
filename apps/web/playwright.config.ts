import { defineConfig, devices } from '@playwright/test';

const gl = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];

export default defineConfig({
  testDir: 'e2e',
  timeout: 90_000,
  use: { baseURL: 'http://127.0.0.1:4173', trace: 'off' },
  webServer: { command: 'pnpm build && pnpm preview --host 127.0.0.1', url: 'http://127.0.0.1:4173', reuseExistingServer: true, timeout: 120_000 },
  projects: [
    { name: 'desktop-chrome', use: { ...devices['Desktop Chrome'], launchOptions: { args: gl } } },
    // Emulated iPad (touch + viewport). Real-device testing on iPad Safari is still required.
    { name: 'ipad-emulated', use: { ...devices['iPad (gen 7) landscape'], browserName: 'chromium', launchOptions: { args: gl } } },
  ],
});
