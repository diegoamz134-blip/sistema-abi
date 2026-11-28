import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page, request }) => {
  await request.post('http://127.0.0.1:54329/__reset');
  await page.goto('/');
  await page.getByLabel('Correo Electrónico').fill('review@example.com');
  await page.getByLabel('Contraseña', { exact: true }).fill('Review123!');
  await page.getByRole('button', { name: 'Ingresar al Sistema' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
});

test('patient search cannot reopen old suggestions after no matches or a late response', async ({ page }) => {
  await page.goto('/dashboard/citas');
  await page.getByRole('button', { name: 'Agendar Turno' }).click();
  const dialog = page.getByRole('dialog');
  const input = dialog.getByRole('combobox', { name: 'Paciente' });
  let release = () => {};
  const gate = new Promise<void>(resolve => { release = resolve; });
  let pending = false;
  const rows = [{ id: '30000000-0000-0000-0000-000000000001', nombre: 'Luna', dueno: 'Ana', especie: 'Perro', telefono: '', direccion: '' }];
  await page.route('**/rest/v1/pacientes**', async route => {
    const term = new URL(route.request().url()).searchParams.get('nombre');
    if (!term) return route.continue();
    if (term.includes('La')) { pending = true; await gate; }
    await route.fulfill({ json: term.includes('zz') ? [] : rows });
  });
  try {
    await input.fill('Lu');
    await expect(dialog.getByRole('listbox').getByRole('option')).toHaveCount(1);
    await input.fill('zz');
    await expect(input).toHaveAttribute('aria-expanded', 'false');
    await dialog.getByPlaceholder('Nombre Dueño').focus();
    await input.focus();
    await expect(dialog.getByRole('listbox').getByRole('option')).toHaveCount(0);
    await input.fill('La');
    await expect.poll(() => pending).toBe(true);
    await dialog.getByPlaceholder('Nombre Dueño').focus();
    release();
    await expect(input).toHaveAttribute('aria-expanded', 'false');
    await expect(dialog.getByRole('listbox').getByRole('option')).toHaveCount(0);
    await input.fill('Lu');
    await dialog.getByRole('listbox').getByRole('option').click();
    await expect(input).toHaveValue('Luna');
    await expect(dialog.getByPlaceholder('Nombre Dueño')).toHaveValue('Ana');
    await input.fill('Lu');
    await expect(dialog.getByRole('listbox')).toBeVisible();
    await input.press('ArrowDown');
    await input.press('Enter');
    await expect(input).toHaveValue('Luna');
    await expect(dialog).toBeVisible();
  } finally { release(); }
});

test('Escape dismisses patient suggestions without discarding the appointment form', async ({ page }) => {
  await page.goto('/dashboard/citas');
  await page.getByRole('button', { name: 'Agendar Turno' }).click();
  const dialog = page.getByRole('dialog');
  const input = dialog.getByRole('combobox', { name: 'Paciente' });
  await input.fill('Lu');
  await expect(dialog.getByRole('listbox')).toBeVisible();
  await input.press('Escape');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('listbox')).toHaveCount(0);
  await expect(input).toHaveValue('Lu');
});

test('repeated reminder submits send only one insert', async ({ page, request }) => {
  await page.getByRole('button', { name: 'Nueva tarea', exact: true }).click();
  await page.getByPlaceholder('Nueva tarea...').fill('Recordatorio único');
  let inserts = 0;
  let release = () => {};
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/rest/v1/recordatorios**', async route => {
    if (route.request().method() === 'POST') { inserts++; await gate; }
    await route.continue();
  });
  try {
    await page.getByPlaceholder('Nueva tarea...').evaluate(element => {
      const form = (element as HTMLInputElement).form!;
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    await expect.poll(() => inserts).toBe(1);
    release();
    await expect(page.getByText('Tarea guardada', { exact: true })).toBeVisible();
    const state = await (await request.get('http://127.0.0.1:54329/__state')).json();
    expect(state.recordatorios).toHaveLength(1);
  } finally { release(); }
});

test('a saved reminder is acknowledged even when refreshing the list fails', async ({ page, request }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.getByRole('button', { name: 'Nueva tarea', exact: true }).click();
  await page.getByPlaceholder('Nueva tarea...').fill('Recordatorio conservado');
  let committed = false;
  await page.route('**/rest/v1/recordatorios**', async route => {
    if (route.request().method() === 'POST') {
      const response = await route.fetch();
      committed = true;
      return route.fulfill({ response });
    }
    if (committed && route.request().method() === 'GET') return route.fulfill({ status: 503, json: { message: 'Fallo de lectura simulado' } });
    await route.continue();
  });
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByText('Tarea guardada', { exact: true })).toBeVisible();
  await expect(page.getByText('No se pudieron cargar los datos.', { exact: true })).toBeVisible();
  const state = await (await request.get('http://127.0.0.1:54329/__state')).json();
  expect(state.recordatorios).toHaveLength(1);
  await page.unrouteAll({ behavior: 'wait' });
  await page.getByRole('button', { name: 'Reintentar', exact: true }).click();
  await expect(page.getByText('Recordatorio conservado', { exact: true })).toBeVisible();
  const recovered = await (await request.get('http://127.0.0.1:54329/__state')).json();
  expect(recovered.recordatorios).toHaveLength(1);
  expect(errors).toEqual([]);
});
