import { expect, test, type Page } from '@playwright/test';

/** Low graphics settings keep software-rendered CI browsers responsive. */
async function useLowGraphics(page: Page) {
  await page.addInitScript(() => {
    if (!localStorage.getItem('terraforce.settings.v1')) {
      localStorage.setItem(
        'terraforce.settings.v1',
        JSON.stringify({
          graphics: { preset: 'low', pixelRatio: 1, renderScale: 0.5, shadows: 'off', waterGrid: 96, waterQuality: 'basic', textureSize: 1024, particleDensity: 0, debrisLimit: 100, drawDistance: 3000, antialias: false, atmosphere: false },
          audio: { master: 0, ambient: 0, effects: 0, muted: true },
          diagnostics: true,
        }),
      );
      localStorage.setItem('terraforce.disclaimer.v1', 'true');
    }
  });
}

async function simSeconds(page: Page): Promise<number> {
  const txt = (await page.getByTestId('sim-time').textContent()) ?? '0:00';
  const [m, s] = txt.split(':').map(Number);
  return m * 60 + s;
}

async function waitReady(page: Page) {
  await expect(page.getByTestId('btn-primary')).toBeEnabled({ timeout: 45_000 });
  await expect(page.getByTestId('generating')).toHaveCount(0);
}

test.describe('TerraForce', () => {
  test('loads the production build with all assets and no errors', async ({ page }) => {
    const failed: string[] = [];
    const errors: string[] = [];
    page.on('response', (r) => {
      if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`);
    });
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    await useLowGraphics(page);
    await page.goto('./');
    await expect(page.getByText('Simulation setup')).toBeVisible();
    await expect(page.getByText('Impact analytics')).toBeVisible();
    await expect(page.locator('canvas')).toBeVisible();
    await waitReady(page);
    await expect(page.getByText(/not a validated disaster prediction/i).first()).toBeVisible();
    expect(failed).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('start, pause, resume, restart and reset controls', async ({ page }) => {
    await useLowGraphics(page);
    await page.goto('./');
    await waitReady(page);
    await page.getByRole('button', { name: '8×' }).click();
    await page.getByTestId('btn-primary').click();
    await expect(page.getByTestId('btn-primary')).toHaveText(/Pause/);
    await expect.poll(() => simSeconds(page), { timeout: 30_000 }).toBeGreaterThan(3);

    await page.getByTestId('btn-primary').click(); // pause
    await expect(page.getByTestId('btn-primary')).toHaveText(/Resume/);
    await page.waitForTimeout(500);
    const paused = await simSeconds(page);
    await page.waitForTimeout(1500);
    expect(await simSeconds(page)).toBe(paused);

    await page.getByTestId('btn-primary').click(); // resume
    await expect.poll(() => simSeconds(page), { timeout: 30_000 }).toBeGreaterThan(paused);

    await page.getByTestId('btn-restart').click();
    await expect(page.getByTestId('btn-primary')).toHaveText(/Pause/);

    // Repeated resets must leave a clean, ready simulation.
    for (let i = 0; i < 3; i++) {
      await page.getByTestId('btn-reset').click();
      await waitReady(page);
    }
    await expect(page.getByTestId('btn-primary')).toHaveText(/Start/);
    expect(await simSeconds(page)).toBe(0);
  });

  test('analytics update from the running simulation', async ({ page }) => {
    await useLowGraphics(page);
    await page.goto('./');
    await waitReady(page);
    await page.getByRole('button', { name: /Extreme event/ }).click();
    await waitReady(page);
    await page.getByRole('button', { name: '8×' }).click();
    await page.getByTestId('btn-primary').click();
    const flooded = page.getByTestId('kpi-flooded-area');
    await expect(flooded).not.toContainText('0.0 ha', { timeout: 80_000 });
  });

  test('runs an eruption, shows its analytics and removes the volcano afterwards', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    await useLowGraphics(page);
    await page.goto('./');
    await waitReady(page);
    await page.getByRole('button', { name: 'Tsunami', exact: true }).click();
    await page.getByRole('menuitem', { name: /Volcanic eruption/ }).click();
    await page.getByRole('button', { name: /Runny lava flood/ }).click();
    await expect(page.getByTestId('eruption-facts')).toContainText('10 h');
    await waitReady(page);
    await expect(page.getByTestId('eruption-readout')).toContainText('Volcano quiet');
    await page.getByTestId('overlay-menu').click();
    await page.getByRole('radio', { name: 'Lava thickness' }).check();
    await expect(page.getByTestId('overlay-legend')).toContainText('Lava thickness');
    await page.getByTestId('overlay-menu').click();
    await page.getByRole('button', { name: '8×' }).click();
    await page.getByTestId('btn-primary').click();
    await expect(page.getByTestId('kpi-lava-area')).toContainText(/[1-9][\d.]* ha/, { timeout: 80_000 });
    await expect(page.getByText('Area covered (ha)')).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Flooding' })).toHaveCount(0);

    await page.reload();
    await waitReady(page);
    await page.getByRole('button', { name: 'Volcanic eruption', exact: true }).click();
    await page.getByRole('menuitem', { name: /Tsunami/ }).click();
    await waitReady(page);
    await expect(page.getByTestId('eruption-readout')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('switches to the hurricane, runs a scenario and shows storm analytics', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    await useLowGraphics(page);
    await page.goto('./');
    await waitReady(page);
    await page.getByRole('button', { name: 'Tsunami', exact: true }).click();
    await page.getByRole('menuitem', { name: /Hurricane/ }).click();
    await page.getByRole('button', { name: /Category 5 catastrophe/ }).click();
    await expect(page.getByTestId('storm-facts')).toContainText('Category 5');
    await expect(page.getByTestId('storm-readout')).toBeVisible();
    await waitReady(page);
    await page.getByRole('button', { name: '8×' }).click();
    await page.getByTestId('btn-primary').click();
    await expect(page.getByTestId('kpi-wind-gust')).toContainText(/[3-9]\d m\/s/, { timeout: 80_000 });
    await page.getByRole('tab', { name: 'Storm' }).click();
    await expect(page.getByText('Accumulated rainfall (mm)')).toBeVisible();

    // The disaster survives a reload, and switching back restores the tsunami controls.
    await page.reload();
    await waitReady(page);
    await page.getByRole('button', { name: 'Hurricane', exact: true }).click();
    await page.getByRole('menuitem', { name: /Tsunami/ }).click();
    await expect(page.getByText('Wave characteristics')).toBeVisible();
    await expect(page.getByTestId('storm-readout')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('collapsible sidebars and overlay menu', async ({ page }) => {
    await useLowGraphics(page);
    await page.goto('./');
    await waitReady(page);
    await page.getByTestId('toggle-left').click();
    await expect(page.getByTestId('left-panel')).toBeHidden();
    await page.getByTestId('toggle-right').click();
    await expect(page.getByTestId('right-panel')).toBeHidden();
    await page.getByTestId('overlay-menu').click();
    await page.getByRole('radio', { name: 'Terrain elevation' }).check();
    await expect(page.getByTestId('overlay-legend')).toBeVisible();
  });

  test('rejects an invalid scenario import', async ({ page }) => {
    await useLowGraphics(page);
    await page.goto('./');
    await waitReady(page);
    await page.getByRole('button', { name: 'Scenarios' }).first().click();
    await page.getByTestId('import-input').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{"schemaVersion":1,"disaster":"tsunami","environment":{"type":"mars"},"params":{}}') });
    await expect(page.getByRole('alert')).toContainText('Unknown environment type');
  });

  test('saves and reloads a scenario from local storage', async ({ page }) => {
    await useLowGraphics(page);
    await page.goto('./');
    await waitReady(page);
    await page.getByRole('button', { name: 'Scenarios' }).first().click();
    await page.getByLabel('Scenario name').fill('E2E coast');
    await page.getByRole('button', { name: /Save current/ }).click();
    await expect(page.getByText('E2E coast')).toBeVisible();
    await page.reload();
    await page.getByRole('button', { name: 'Scenarios' }).first().click();
    await expect(page.getByText('E2E coast')).toBeVisible();
  });

  test('shows a fallback when WebGL 2 is unavailable', async ({ page }) => {
    await page.addInitScript(() => {
      const orig = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
        if (type === 'webgl2' || type === 'webgl') return null;
        return (orig as (...a: unknown[]) => unknown).call(this, type, ...rest);
      } as typeof HTMLCanvasElement.prototype.getContext;
    });
    await page.goto('./');
    await expect(page.getByTestId('no-webgl')).toBeVisible();
    await expect(page.getByText('WebGL 2 is not available')).toBeVisible();
  });
});
