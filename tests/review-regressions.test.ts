import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jsPDF } from 'jspdf';
import { writeClinicalSections } from '../src/lib/clinical-pdf';
import { restorePendingSale } from '../src/lib/sales';
import { dateBuckets, dateBounds, resolveDateRange, shiftMonths } from '../src/lib/date-filters';
import { storagePath } from '../src/lib/storage';

test('last supported month and navigation boundaries never crash or loop', () => {
  assert.deepEqual(resolveDateRange({ mode: 'month', anchor: '9999-12-01', from: '', to: '' }, ''), { start: '9999-12-01', end: '9999-12-31' });
  assert.equal(shiftMonths('9999-12-01', 1), '');
  assert.equal(shiftMonths('1000-01-01', -1), '');
  assert.equal(dateBuckets({ start: '9999-12-29', end: '9999-12-31' }, []).length, 3);
  assert.equal(dateBuckets({ start: '9999-10-01', end: '9999-12-31' }, []).length, 3);
  assert.ok(dateBuckets({ start: '1000-01-01', end: '9999-12-31' }, []).length <= 100);
  assert.deepEqual(dateBounds({ start: '9999-12-31', end: '9999-12-31' }, 'fecha', true), { gte: ['fecha', '9999-12-31T00:00:00-05:00'], lte: ['fecha', '9999-12-31T23:59:59.999999-05:00'] });
});
test('bad legacy timestamps and malformed document URLs do not break the record', () => {
  assert.deepEqual(dateBuckets({ start: null, end: null }, ['invalid', '', '2026-02-30']), []);
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://review.supabase.co';
  assert.equal(storagePath('https://review.supabase.co/storage/v1/object/public/historial/%ZZ'), null);
  assert.equal(storagePath('https://['), null);
  assert.equal(storagePath('../archivo.pdf'), null);
});
test('corrupted pending sales cannot lock the checkout and valid retries keep their ID', () => {
  const value = { solicitudId: crypto.randomUUID(), detalles: [] };
  assert.equal(restorePendingSale(value), null);
  const valid = { ...value, mascota: 'Luna', dueno: 'Ana', metodoPago: 'Efectivo', detalles: [{ concepto: 'Consulta', cantidad: 1, precio_unitario: 20, subtotal: 20 }] };
  assert.deepEqual(restorePendingSale(valid), valid);
  assert.equal(restorePendingSale({ ...valid, dueno: null }), null);
  assert.equal(restorePendingSale({ ...valid, detalles: [null] }), null);
});
test('long clinical documents preserve every line and paginate inside the printable area', () => {
  const doc = new jsPDF();
  const body = Array.from({ length: 180 }, (_, index) => `Indicación clínica número ${index + 1}.`).join('\n');
  const clinicalText: string[] = [];
  const coordinates: number[] = [];
  const originalText = doc.text.bind(doc);
  doc.text = ((text: string | string[], x: number, y: number, options?: object) => {
    coordinates.push(y);
    if (Array.isArray(text) && text.some(line => line.startsWith('Indicación'))) clinicalText.push(...text);
    return originalText(text, x, y, options);
  }) as typeof doc.text;
  writeClinicalSections(doc, [{ title: 'Tratamiento', text: body }], 'Paciente de prueba');
  assert.ok(doc.getNumberOfPages() > 1);
  assert.equal(clinicalText.join('\n'), body);
  assert.ok(coordinates.every(y => y >= 0 && y <= 288));
  assert.ok(doc.output('arraybuffer').byteLength > 1000);
});
