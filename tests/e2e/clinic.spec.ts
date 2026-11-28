import { test, expect, type Page } from '@playwright/test';

async function login(page: Page) {
  await page.goto('/');
  await page.getByLabel('Correo Electrónico').fill('review@example.com');
  await page.getByLabel('Contraseña', { exact: true }).fill('Review123!');
  await page.getByRole('button', { name: 'Ingresar al Sistema' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('button', { name: 'Cambiar foto de perfil', exact: true })).toHaveText('C');
}
test.beforeEach(async ({ request }) => { await request.post('http://127.0.0.1:54329/__reset'); });

test('forged cookies do not authorize a protected page', async ({ page, context }) => {
  await context.addCookies([{ name: 'insforge_access_token', value: 'inventado', domain: 'localhost', path: '/' }]);
  await page.goto('/dashboard/pacientes');
  await expect(page).toHaveURL('http://localhost:3100/');
});
test('login, patient records and editing an appointment preserve identity and time', async ({ page, request }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await login(page);
  await page.getByRole('link', { name: 'Pacientes', exact: true }).click();
  await expect(page.getByText('Hist: HE-1')).toBeVisible();
  const patient = page.locator('div.group').filter({ hasText: 'Hist: HE-1' }).last();
  await patient.getByRole('button', { name: 'Historial', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Historia Clínica' })).toBeVisible();
  await expect(page.getByText('Consulta: Consulta propia')).toBeVisible();
  await expect(page.getByText('Consulta: Consulta ajena')).toHaveCount(0);
  await page.getByRole('button', { name: 'Cerrar ventana', exact: true }).click();
  await page.getByRole('link', { name: 'Lista de Citas', exact: true }).click();
  await page.getByTitle('Editar', { exact: true }).first().click();
  await expect(page.getByLabel('Hora', { exact: true })).toHaveValue('03');
  await expect(page.getByLabel('Minutos')).toHaveValue('30');
  await expect(page.locator('select').filter({ has: page.locator('option', { hasText: 'PM' }) })).toHaveValue('PM');
  await page.getByRole('button', { name: 'Actualizar Registro' }).click();
  await expect(page.getByText('Cita actualizada', { exact: true })).toBeVisible();
  const state = await (await request.get('http://127.0.0.1:54329/__state')).json();
  expect(state.citas.find((c: { tipo: string }) => c.tipo === 'Consulta Ana').hora).toBe('03:30 PM');
  expect(errors).toEqual([]);
});
test('an inventory failure retains the form and does not report success', async ({ page }) => {
  await login(page);
  await page.getByRole('link', { name: 'Inventario', exact: true }).click();
  await page.getByRole('button', { name: 'Nuevo Artículo' }).click();
  await page.getByPlaceholder('Ej: Vacuna Sextuple').fill('RECHAZAR');
  await page.getByRole('button', { name: /Guardar|Registrar/ }).last().click();
  await expect(page.getByText('Error al guardar el artículo')).toBeVisible();
  await expect(page.getByPlaceholder('Ej: Vacuna Sextuple')).toHaveValue('RECHAZAR');
  await expect(page.getByText('Artículo registrado', { exact: true })).toHaveCount(0);
});
test('all dashboard modules render on mobile without uncaught errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  for (const route of ['pacientes', 'citas', 'calendario', 'ventas', 'inventario', 'reportes', 'manual']) {
    await page.goto('/dashboard/' + route);
    await expect(page.getByRole('heading', { name: 'Centro de Control' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
  expect(errors).toEqual([]);
});

test('a lost sale response can be retried after reload without charging twice', async ({ page, request }) => {
  await login(page);
  await page.getByRole('link', { name: 'Punto de Venta' }).click();
  await page.getByRole('button', { name: 'Nueva Venta' }).click();
  await page.getByLabel('Consumidor Final').check();
  await page.getByRole('button', { name: 'Producto', exact: true }).click();
  await page.getByRole('dialog').locator('select').first().selectOption('20000000-0000-0000-0000-000000000001');
  await page.getByRole('spinbutton').fill('2');
  await page.getByRole('button', { name: 'Añadir' }).click();
  let calls = 0;
  await page.route('**/rest/v1/rpc/registrar_venta', async route => {
    calls++;
    if (calls === 1) {
      await route.fetch(); // Backend commits, but the browser loses the response.
      await route.abort('failed');
    } else await route.continue();
  });
  await page.getByRole('button', { name: 'Procesar y Cobrar' }).click();
  await expect(page.getByRole('button', { name: 'Reintentar confirmación' })).toBeEnabled();
  await page.reload();
  await page.getByRole('button', { name: 'Nueva Venta' }).click();
  await expect(page.getByRole('button', { name: 'Reintentar confirmación' })).toBeEnabled();
  await page.getByRole('button', { name: 'Reintentar confirmación' }).click();
  await expect(page.getByText('Venta procesada con éxito', { exact: true })).toBeVisible();
  const state = await (await request.get('http://127.0.0.1:54329/__state')).json();
  expect(state.ventas).toHaveLength(1);
  expect(state.inventario[0].cantidad).toBe(8);
  expect(calls).toBe(2);
});

test('a clinical PDF is stored by object key and opened with a fresh private link', async ({ page, request }) => {
  await login(page);
  await page.getByRole('link', { name: 'Pacientes', exact: true }).click();
  const patient = page.locator('div.group').filter({ hasText: 'Hist: HE-1' }).last();
  await patient.getByRole('button', { name: 'Historial', exact: true }).click();
  await page.getByRole('button', { name: 'Archivos Adjuntos' }).click();
  await page.getByRole('dialog').locator('input[type=file]').setInputFiles({ name: 'resultado.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF') });
  await expect(page.getByText('Archivo guardado', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'resultado.pdf' })).toBeVisible();
  const state = await (await request.get('http://127.0.0.1:54329/__state')).json();
  const file = state.historial_clinico[0].archivos[0];
  expect(file.key).toBe(file.url);
  expect(file.url).not.toMatch(/^https?:/);
  const popup = page.waitForEvent('popup');
  await page.getByRole('link', { name: 'resultado.pdf' }).click();
  await expect(await popup).toHaveURL(/\/storage\/v1\/object\/sign\/historial\/.+\?token=review/);
});
