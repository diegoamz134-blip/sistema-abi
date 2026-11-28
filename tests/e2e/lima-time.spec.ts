import { test, expect } from '@playwright/test';

const patient = '30000000-0000-0000-0000-000000000001';

for (const timezoneId of ['UTC', 'Asia/Tokyo', 'America/Los_Angeles']) {
  test.describe(`Lima dates from ${timezoneId}`, () => {
    test.use({ timezoneId });

    test('night visits, vaccines, sales, calendar and midnight retain the Peru day', async ({ page, request }) => {
      await request.post('http://127.0.0.1:54329/__reset');
      await request.post('http://127.0.0.1:54329/__seed', { data: {
        ventas: [
          { id: crypto.randomUUID(), mascota: 'Venta nocturna Lima', dueno: 'Prueba', fecha: '2024-03-01T04:59:59Z', total: 10, metodo_pago: 'Efectivo' },
          { id: crypto.randomUUID(), mascota: 'Venta siguiente día', dueno: 'Prueba', fecha: '2024-03-01T05:00:00Z', total: 20, metodo_pago: 'Efectivo' },
        ],
        historial_clinico: [{ id: crypto.randomUUID(), paciente_id: patient, fecha: '2024-03-01T04:50:00Z', tipo: 'Nota', titulo: 'Nota nocturna', archivos: [] }],
        citas: [{ id: crypto.randomUUID(), paciente_id: patient, mascota: 'Luna', dueno: 'Ana', fecha: '2024-02-29', hora: '11:45 PM', tipo: 'Consulta previa', estado: 'Completada', activa: true, archivos: [] }],
      } });
      await page.clock.install({ time: new Date('2024-03-01T04:58:00Z') });
      const errors: string[] = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto('/');
      await page.getByLabel('Correo Electrónico').fill('review@example.com');
      await page.getByLabel('Contraseña', { exact: true }).fill('Review123!');
      await page.getByRole('button', { name: 'Ingresar al Sistema' }).click();
      await expect(page).toHaveURL(/\/dashboard$/);
      await expect(page.getByLabel('Fecha de referencia')).toHaveValue('2024-02-29');

      await page.goto('/dashboard/pacientes');
      const card = page.locator('div.group').filter({ hasText: 'Hist: HE-1' }).last();
      await card.getByRole('button', { name: 'Atender Ahora' }).click();
      await page.getByPlaceholder('Ej: Consulta general, urgencia...').fill('Atención Lima');
      await page.getByRole('button', { name: 'Guardar Consulta', exact: true }).click();
      const record = page.getByRole('dialog');
      await expect(record.getByRole('heading', { name: 'Historia Clínica' })).toBeVisible();
      await record.getByLabel('Fecha de atención o registro clínico: período').selectOption('day');
      await expect(record.getByText('Consulta: Atención Lima', { exact: true })).toBeVisible();
      expect(await record.locator('h4').allTextContents()).toEqual(['Consulta: Atención Lima', 'Nota nocturna', 'Consulta: Consulta previa']);
      await expect(record.getByText('29/02/2024 23:50:00', { exact: true })).toBeVisible();
      let state = await (await request.get('http://127.0.0.1:54329/__state')).json();
      const visit = state.citas.find((row: { tipo: string }) => row.tipo === 'Atención Lima');
      expect(visit.fecha).toBe('2024-02-29');
      expect(visit.hora).toMatch(/^23:5[89]$/);

      await record.getByRole('button', { name: 'Vacunas & Desparasitación' }).click();
      await record.getByRole('button', { name: 'Registrar', exact: true }).click();
      await record.getByPlaceholder('Ej: Séxtuple, NexGard...').fill('Vacuna Lima');
      await record.getByLabel('Fecha de Aplicación', { exact: true }).fill('2024-02-29');
      await record.getByLabel('Próxima Dosis (Alerta)', { exact: true }).fill('2024-03-29');
      await record.getByRole('button', { name: 'Guardar Registro' }).click();
      await expect(record.getByText('Vacuna Lima', { exact: true })).toBeVisible();
      state = await (await request.get('http://127.0.0.1:54329/__state')).json();
      expect(state.vacunas[0].fecha_aplicacion).toBe('2024-02-29');
      expect(state.vacunas[0].proxima_dosis).toBe('2024-03-29');
      await record.getByRole('button', { name: 'Cerrar ventana', exact: true }).click();

      await page.goto('/dashboard/ventas');
      await page.getByLabel('Fecha de venta: período').selectOption('day');
      await expect(page.getByText('Venta nocturna Lima', { exact: true })).toBeVisible();
      await expect(page.getByText('29/02/2024 23:59:59', { exact: true })).toBeVisible();
      await expect(page.getByText('Venta siguiente día', { exact: true })).toHaveCount(0);

      await page.goto('/dashboard/calendario');
      await expect(page.getByLabel('Mes y año')).toHaveValue('2024-02');
      await page.getByRole('button', { name: 'Agendar cita', exact: true }).click();
      await expect(page.getByRole('dialog').getByLabel('Fecha de la cita', { exact: true })).toHaveValue('2024-02-01');
      await page.getByRole('button', { name: 'Cerrar ventana', exact: true }).click();

      await page.goto('/dashboard');
      await expect(page.getByLabel('Fecha de referencia')).toHaveValue('2024-02-29');
      await page.clock.fastForward(120_000);
      await expect(page.getByLabel('Fecha de referencia')).toHaveValue('2024-03-01');
      expect(errors).toEqual([]);
    });
  });
}
