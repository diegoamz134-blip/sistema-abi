import { test, expect, type Page, type APIRequestContext } from '@playwright/test';

const patientId = '30000000-0000-0000-0000-000000000001';
const productId = '20000000-0000-0000-0000-000000000001';
const sale1 = '40000000-0000-0000-0000-000000000001';
const sale2 = '40000000-0000-0000-0000-000000000002';
const sale3 = '40000000-0000-0000-0000-000000000003';
async function seed(request: APIRequestContext) {
  await request.post('http://127.0.0.1:54329/__reset');
  await request.post('http://127.0.0.1:54329/__seed', { data: {
    ventas: [
      { id: sale1, mascota: 'Venta febrero inicial', dueno: 'Archivo', fecha: '2024-02-29T05:00:00Z', total: 10, metodo_pago: 'Efectivo' },
      { id: sale2, mascota: 'Venta febrero final', dueno: 'Archivo', fecha: '2024-03-01T04:59:59.999999Z', total: 20, metodo_pago: 'Yape' },
      { id: sale3, mascota: 'Venta marzo inicial', dueno: 'Archivo', fecha: '2024-03-01T05:00:00Z', total: 30, metodo_pago: 'Yape' },
    ],
    venta_detalles: [
      { id: crypto.randomUUID(), venta_id: sale1, articulo_id: productId, concepto: 'Producto A', cantidad: 1, precio_compra: 5, precio_unitario: 10, subtotal: 10 },
      { id: crypto.randomUUID(), venta_id: sale2, articulo_id: productId, concepto: 'Producto B', cantidad: 1, precio_compra: 7, precio_unitario: 20, subtotal: 20 },
    ],
    pacientes: [{ id: crypto.randomUUID(), numero_historial: 'HE-HIST-2024', nombre: 'Paciente histórico', dueno: 'Archivo', especie: 'Ave', telefono: '', created_at: '2024-03-01T04:59:59Z' }],
    inventario: [{ id: crypto.randomUUID(), nombre: 'Artículo histórico', categoria: 'Medicamento', cantidad: 0, stock_minimo: 2, precio_compra: 1, precio_venta: 2, created_at: '2024-03-01T04:59:59Z' }],
    citas: [
      { id: crypto.randomUUID(), paciente_id: patientId, mascota: 'Cita febrero', dueno: 'Ana', fecha: '2024-02-29', hora: '09:30 AM', tipo: 'Control bisiesto', estado: 'Completada', activa: true, archivos: [] },
      { id: crypto.randomUUID(), paciente_id: patientId, mascota: 'Cita marzo', dueno: 'Ana', fecha: '2024-03-01', hora: '10:30 AM', tipo: 'Control marzo', estado: 'Pendiente', activa: true, archivos: [] },
    ],
    vacunas: [{ id: crypto.randomUUID(), paciente_id: patientId, tipo: 'Vacuna', nombre: 'Vacuna histórica', fecha_aplicacion: '2024-02-29' }],
  } });
}
async function login(page: Page) {
  await page.goto('/');
  await page.getByLabel('Correo Electrónico').fill('review@example.com');
  await page.getByLabel('Contraseña', { exact: true }).fill('Review123!');
  await page.getByRole('button', { name: 'Ingresar al Sistema' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}
test.beforeEach(async ({ request, page }) => { await seed(request); await login(page); });

test('sales combine historical months, days, weeks, custom dates, payment and search', async ({ page }) => {
  await page.goto('/dashboard/ventas');
  const mode = page.getByLabel('Fecha de venta: período');
  await mode.selectOption('month');
  await page.getByLabel('Mes y año').fill('2024-02');
  await expect(page.getByText('2 ventas · Total del filtro: S/ 30.00', { exact: true })).toBeVisible();
  await expect(page.getByText('Venta marzo inicial', { exact: true })).toHaveCount(0);
  await mode.selectOption('day');
  await page.getByLabel('Fecha de referencia').fill('2024-02-29');
  await expect(page.getByText('2 ventas · Total del filtro: S/ 30.00', { exact: true })).toBeVisible();
  await mode.selectOption('week');
  await page.getByLabel('Fecha de la semana').fill('2024-03-01');
  await expect(page.getByText('3 ventas · Total del filtro: S/ 60.00', { exact: true })).toBeVisible();
  await mode.selectOption('custom');
  await page.getByLabel('Desde', { exact: true }).fill('2024-02-29');
  await page.getByLabel('Hasta', { exact: true }).fill('2024-03-01');
  await expect(page.getByText('3 ventas · Total del filtro: S/ 60.00', { exact: true })).toBeVisible();
  await page.getByLabel('Desde', { exact: true }).fill('2024-03-02');
  await expect(page.getByRole('alert').filter({ hasText: 'Completa un intervalo válido' })).toBeVisible();
  await mode.selectOption('all');
  await page.getByLabel('Filtrar método de pago').selectOption('Yape');
  await expect(page.getByText('2 ventas · Total del filtro: S/ 50.00', { exact: true })).toBeVisible();
  await page.getByPlaceholder('Buscar por dueño o mascota...').fill('marzo');
  await expect(page.getByText('1 ventas · Total del filtro: S/ 30.00', { exact: true })).toBeVisible();
});

test('historical financial reports use the selected period for revenue and product cost', async ({ page }) => {
  await page.goto('/dashboard/reportes');
  await page.getByLabel('Fecha del reporte: período').selectOption('month');
  await page.getByLabel('Mes y año').fill('2024-02');
  await page.getByRole('button', { name: 'Finanzas', exact: true }).click();
  const revenue = page.getByText('Ingresos Totales', { exact: true }).locator('..');
  const margin = page.getByText('Margen bruto', { exact: true }).locator('..');
  await expect(revenue.getByText('S/ 30.00', { exact: true })).toBeVisible();
  await expect(margin.getByText('S/ 18.00', { exact: true })).toBeVisible();
  await page.getByLabel('Mes y año').fill('2024-03');
  await expect(revenue.getByText('S/ 30.00', { exact: true })).toBeVisible();
  await expect(margin.getByText('S/ 30.00', { exact: true })).toBeVisible();
  await page.getByLabel('Fecha del reporte: período').selectOption('all');
  await expect(revenue.getByText('S/ 60.00', { exact: true })).toBeVisible();
  await expect(margin.getByText('S/ 48.00', { exact: true })).toBeVisible();
});

test('patient and inventory registration filters select historical data and combine other filters', async ({ page }) => {
  await page.goto('/dashboard/pacientes');
  await page.getByLabel('Fecha de registro del paciente: período').selectOption('month');
  await page.getByLabel('Mes y año').fill('2024-02');
  await expect(page.getByText('Hist: HE-HIST-2024', { exact: true })).toBeVisible();
  await expect(page.getByText('Hist: HE-1', { exact: true })).toHaveCount(0);
  await page.getByLabel('Filtrar especie').selectOption('Gato');
  await expect(page.getByText('Hist: HE-HIST-2024', { exact: true })).toHaveCount(0);
  await page.goto('/dashboard/inventario');
  await page.getByLabel('Fecha de registro del artículo: período').selectOption('month');
  await page.getByLabel('Mes y año').fill('2024-02');
  await expect(page.getByText('Artículo histórico', { exact: true })).toBeVisible();
  await expect(page.getByText('Producto de prueba', { exact: true })).toHaveCount(0);
  await page.getByLabel('Filtrar stock').selectOption('available');
  await expect(page.getByText('Artículo histórico', { exact: true })).toHaveCount(0);
  await page.getByLabel('Filtrar stock').selectOption('empty');
  await expect(page.getByText('Artículo histórico', { exact: true })).toBeVisible();
});

test('calendar and appointment list can show a historical month or week spanning months', async ({ page }) => {
  await page.goto('/dashboard/calendario');
  await page.getByLabel('Mes y año').fill('2024-02');
  await expect(page.getByText('Cita febrero', { exact: true })).toBeVisible();
  await expect(page.getByText('Cita marzo', { exact: true })).toHaveCount(0);
  await page.getByLabel('Fecha de agenda: período').selectOption('week');
  await page.getByLabel('Fecha de la semana').fill('2024-03-01');
  await expect(page.getByRole('button', { name: /09:30 AM · Cita febrero/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /10:30 AM · Cita marzo/ })).toBeVisible();
  await page.goto('/dashboard/citas');
  await page.getByLabel('Fecha de cita: período').selectOption('month');
  await page.getByLabel('Mes y año').fill('2024-02');
  await expect(page.getByText('Control bisiesto', { exact: true })).toBeVisible();
  await expect(page.getByText('Control marzo', { exact: true })).toHaveCount(0);
  await page.getByLabel('Filtrar estado de cita').selectOption('Pendiente');
  await expect(page.getByText('Control bisiesto', { exact: true })).toHaveCount(0);
});

test('medical records filter visits and vaccines and date controls remain usable on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/dashboard/pacientes');
  await page.locator('div.group').filter({ hasText: 'Hist: HE-1' }).last().getByRole('button', { name: 'Historial', exact: true }).click();
  const modal = page.getByRole('dialog');
  await modal.getByLabel('Fecha de atención o registro clínico: período').selectOption('month');
  await modal.getByLabel('Mes y año').fill('2024-02');
  await expect(modal.getByText('Consulta: Control bisiesto', { exact: true })).toBeVisible();
  await expect(modal.getByText('Consulta: Consulta propia', { exact: true })).toHaveCount(0);
  await modal.getByRole('button', { name: 'Vacunas & Desparasitación' }).click();
  await expect(modal.getByText('Vacuna histórica', { exact: true })).toBeVisible();
  await modal.getByLabel('Mes y año').fill('2024-03');
  await expect(modal.getByText('Vacuna histórica', { exact: true })).toHaveCount(0);
  await page.screenshot({ path: 'test-results/date-filter-mobile.png', fullPage: true });
  const dimensions = await modal.evaluate(element => ({
    width: element.clientWidth, scroll: element.scrollWidth,
    overflowing: Array.from(element.querySelectorAll<HTMLElement>('*')).filter(child => child.getBoundingClientRect().right > element.getBoundingClientRect().right).map(child => ({ tag: child.tagName, classes: child.className, width: child.clientWidth, scroll: child.scrollWidth })).slice(0, 12),
  }));
  expect(dimensions.scroll, JSON.stringify(dimensions)).toBeLessThanOrEqual(dimensions.width);
});
