import { test, expect, type Page } from '@playwright/test';

async function login(page: Page) {
  await page.goto('/');
  await page.getByLabel('Correo Electrónico').fill('review@example.com');
  await page.getByLabel('Contraseña', { exact: true }).fill('Review123!');
  await page.getByRole('button', { name: 'Ingresar al Sistema' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('button', { name: 'Cambiar foto de perfil', exact: true })).toHaveText('C');
}
test.beforeEach(async ({ request, page }) => {
  await request.post('http://127.0.0.1:54329/__reset');
  await login(page);
});

test('a stale inventory form cannot restore stock sold in another window', async ({ page, request }) => {
  await page.goto('/dashboard/inventario');
  await page.getByRole('button', { name: 'Editar Producto de prueba', exact: true }).click();
  await request.post('http://127.0.0.1:54329/__update', { data: { table: 'inventario', id: '20000000-0000-0000-0000-000000000001', changes: { cantidad: 7 } } });
  await page.getByRole('button', { name: 'Guardar Producto' }).click();
  await expect(page.getByText('El registro cambió en otra ventana.', { exact: false })).toBeVisible();
  await expect(page.getByRole('dialog')).toBeVisible();
  const state = await (await request.get('http://127.0.0.1:54329/__state')).json();
  expect(state.inventario[0].cantidad).toBe(7);
  await page.getByRole('button', { name: 'Cerrar ventana', exact: true }).click();
  await page.getByRole('button', { name: 'Editar Producto de prueba', exact: true }).click();
  await expect(page.getByRole('dialog').getByRole('spinbutton').first()).toHaveValue('7');
});

test('a stale appointment form cannot reopen a visit completed in another window', async ({ page, request }) => {
  await page.goto('/dashboard/citas');
  await page.getByTitle('Editar', { exact: true }).first().click();
  const state = await (await request.get('http://127.0.0.1:54329/__state')).json();
  const id = state.citas.find((row: { tipo: string }) => row.tipo === 'Consulta Ana').id;
  await request.post('http://127.0.0.1:54329/__update', { data: { table: 'citas', id, changes: { estado: 'Completada', diagnostico: 'Atendida en otra ventana' } } });
  await page.getByRole('button', { name: 'Actualizar Registro' }).click();
  await expect(page.getByText('El registro cambió en otra ventana.', { exact: false })).toBeVisible();
  const updated = await (await request.get('http://127.0.0.1:54329/__state')).json();
  const visit = updated.citas.find((row: { id: string }) => row.id === id);
  expect(visit.estado).toBe('Completada');
  expect(visit.diagnostico).toBe('Atendida en otra ventana');
});

test('corrupted browser draft does not lock a new sale', async ({ page }) => {
  await page.evaluate(() => sessionStorage.setItem('clinic-pending-sale', JSON.stringify({ solicitudId: '40000000-0000-0000-0000-000000000001', detalles: [], mascota: 42 })));
  await page.goto('/dashboard/ventas');
  await page.getByRole('button', { name: 'Nueva Venta' }).click();
  await expect(page.getByLabel('Consumidor Final')).toBeEnabled();
  await page.getByLabel('Consumidor Final').check();
  await expect(page.getByRole('button', { name: 'Reintentar confirmación' })).toHaveCount(0);
});

test('a stale patient form preserves changes made by another staff member', async ({ page, request }) => {
  await page.goto('/dashboard/pacientes');
  await page.locator('div.group').filter({ hasText: 'Hist: HE-1' }).last().getByRole('button', { name: 'Editar', exact: true }).click();
  await request.post('http://127.0.0.1:54329/__update', { data: { table: 'pacientes', id: '30000000-0000-0000-0000-000000000001', changes: { telefono: '999111222' } } });
  await page.getByRole('button', { name: 'Guardar Cambios', exact: true }).click();
  await expect(page.getByText('El registro cambió en otra ventana.', { exact: false })).toBeVisible();
  const state = await (await request.get('http://127.0.0.1:54329/__state')).json();
  expect(state.pacientes[0].telefono).toBe('999111222');
});

test('confirmation sends one deletion and cannot close while it is processing', async ({ page }) => {
  await page.goto('/dashboard/inventario');
  let release = () => {};
  const gate = new Promise<void>(resolve => { release = resolve; });
  let deletions = 0;
  await page.route('**/rest/v1/inventario**', async route => {
    if (route.request().method() === 'DELETE') { deletions++; await gate; }
    await route.continue();
  });
  await page.getByRole('button', { name: 'Eliminar Producto de prueba', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Eliminar', exact: true }).dblclick();
  await expect(dialog.getByRole('button', { name: 'Procesando…', exact: true })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  release();
  await expect(page.getByText('Artículo eliminado', { exact: true })).toBeVisible();
  expect(deletions).toBe(1);
});

test('logout clears the session and subsequent dashboard navigation is rejected', async ({ page }) => {
  await page.getByRole('button', { name: 'Cerrar Sesión', exact: true }).click();
  await expect(page).toHaveURL('http://localhost:3100/');
  await page.goto('/dashboard/ventas');
  await expect(page).toHaveURL('http://localhost:3100/');
});
