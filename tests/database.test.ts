import { PGlite } from '@electric-sql/pglite';
import { existsSync, readFileSync } from 'node:fs';
import { before, after, describe, test } from 'node:test';
import assert from 'node:assert/strict';

const privateScripts = ['migrations/202611270001_integridad_clinica.sql', 'autorizar-administrador.sql', 'verificar-horario-lima.sql'];
const scriptsAvailable = privateScripts.every(file => existsSync(new URL('../supabase/' + file, import.meta.url)));
describe('PostgreSQL with private clinic scripts', { skip: scriptsAvailable ? false : 'Los scripts SQL privados de supabase/ no se distribuyen en GitHub.' }, () => {
let db: PGlite;
const owner = '10000000-0000-0000-0000-000000000001';
const product = '20000000-0000-0000-0000-000000000001';
const patient = '30000000-0000-0000-0000-000000000001';
before(async () => {
  db = new PGlite();
  // Minimal Supabase platform contracts; the actual migration and RPC run in PostgreSQL.
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth; create schema storage;
    create table auth.users(id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb,'{}'::jsonb) $$;
    grant usage on schema public,auth,storage to anon,authenticated;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);
    alter table storage.objects enable row level security;
    grant select,insert,update,delete on storage.objects to anon,authenticated;
  `);
  await db.exec(readFileSync(new URL('../supabase/migrations/202611270001_integridad_clinica.sql', import.meta.url), 'utf8'));
  await db.query(`select set_config('request.jwt.claim.sub',$1,false)`, [owner]);
  await db.query('insert into auth.users(id,email) values($1,$2)', [owner, 'review@example.com']);
  const bootstrap = readFileSync(new URL('../supabase/autorizar-administrador.sql', import.meta.url), 'utf8').replace(/lower\(email\)\s*=\s*'[^']+'/i, "lower(email) = 'review@example.com'");
  await db.exec(bootstrap);
  await db.exec(bootstrap); // Safe to repeat authorization without creating duplicate staff.
  await db.query(`insert into public.pacientes(id,numero_historial,nombre,especie,dueno) values($1,'HE-1','Luna','Perro','Ana')`, [patient]);
  await db.query(`insert into public.inventario(id,nombre,categoria,cantidad,precio_compra,precio_venta) values($1,'Producto','Medicamento',10,3,5)`, [product]);
});
after(() => db?.close());

async function sell(items: unknown[], requestId = crypto.randomUUID()) {
  const result = await db.query<{ id: string }>(`select public.registrar_venta('Luna','Ana','Efectivo',$1::jsonb,$2::uuid) as id`, [JSON.stringify(items), requestId]);
  return result.rows[0].id;
}
async function stock() { return (await db.query<{ cantidad: number }>('select cantidad from public.inventario where id=$1', [product])).rows[0].cantidad; }
const item = (cantidad: number) => ({ articulo_id: product, cantidad, precio_unitario: 0.01, precio_compra: 0, concepto: 'Manipulado' });

test('database timestamps retain instants and Lima day boundaries without a global timezone change', async () => {
  const result = await db.query<{ before_midnight: string; midnight: string; reminder_default: string }>(`
    select ('2024-03-01T04:59:59.999999Z'::timestamptz at time zone 'America/Lima')::date::text as before_midnight,
           ('2024-03-01T05:00:00Z'::timestamptz at time zone 'America/Lima')::date::text as midnight,
           (select column_default from information_schema.columns where table_schema='public' and table_name='recordatorios' and column_name='fecha') as reminder_default
  `);
  assert.equal(result.rows[0].before_midnight, '2024-02-29');
  assert.equal(result.rows[0].midnight, '2024-03-01');
  assert.match(result.rows[0].reminder_default, /America\/Lima/);
  const types = await db.query<{ data_type: string }>(`select data_type from information_schema.columns where table_schema='public' and (column_name='created_at' or (table_name in ('ventas','historial_clinico') and column_name='fecha'))`);
  assert.ok(types.rows.length > 0 && types.rows.every(row => row.data_type === 'timestamp with time zone'));
  const diagnostics = await db.exec(readFileSync(new URL('../supabase/verificar-horario-lima.sql', import.meta.url), 'utf8'));
  const columns = diagnostics[1].rows as { resultado: string }[];
  assert.equal(columns.length, 13);
  assert.ok(columns.every(column => column.resultado === 'OK'));
});

test('repeated products decrement cumulatively and use database prices/costs', async () => {
  const id = await sell([item(2), item(2)]);
  assert.equal(await stock(), 6);
  const sale = (await db.query<{ total: string }>('select total from public.ventas where id=$1', [id])).rows[0];
  assert.equal(Number(sale.total), 20);
  const details = await db.query<{ precio_compra: string; precio_unitario: string }>('select precio_compra,precio_unitario from public.venta_detalles where venta_id=$1', [id]);
  assert.ok(details.rows.every(row => Number(row.precio_compra) === 3 && Number(row.precio_unitario) === 5));
});
test('insufficient aggregate stock rolls back sale, details and all stock updates', async () => {
  const before = (await db.query('select id from public.ventas')).rows.length;
  await assert.rejects(sell([item(4), item(4)]), /Stock insuficiente/);
  assert.equal(await stock(), 6);
  assert.equal((await db.query('select id from public.ventas')).rows.length, before);
});
test('failure after a product update rolls back the stock too', async () => {
  await assert.rejects(sell([item(1), { cantidad: 1, concepto: 'Servicio', precio_unitario: -1 }]), /Precio inválido/);
  assert.equal(await stock(), 6);
});
test('retrying a request returns the same sale without a second stock decrement', async () => {
  const requestId = crypto.randomUUID();
  const first = await sell([item(1)], requestId);
  const second = await sell([item(1)], requestId);
  assert.equal(first, second);
  assert.equal(await stock(), 5);
});
test('invalid fractional quantities and empty carts are rejected', async () => {
  await assert.rejects(sell([item(1.5)]), /Cantidad inválida/);
  await assert.rejects(sell([]), /entre 1 y 100/);
});
test('patients with clinical appointments cannot be silently deleted', async () => {
  await db.query(`insert into public.citas(paciente_id,mascota,dueno,fecha,hora,tipo) values($1,'Luna','Ana','2026-11-27','10:00 AM','Consulta')`, [patient]);
  await assert.rejects(db.query('delete from public.pacientes where id=$1', [patient]), /foreign key/);
});
test('anonymous requests cannot read clinic data, including with older permissive policies', async () => {
  await db.exec('create policy legacy_public on public.pacientes for select to public using (true); grant select on public.pacientes to anon;');
  await db.exec(`select set_config('request.jwt.claim.sub','',false); set role anon;`);
  try { assert.equal((await db.query('select * from public.pacientes')).rows.length, 0); }
  finally { await db.exec('reset role'); await db.query(`select set_config('request.jwt.claim.sub',$1,false)`, [owner]); }
});
test('authenticated staff can read data but cannot bypass the sales transaction', async () => {
  await db.exec('set role authenticated');
  try {
    assert.equal((await db.query('select * from public.pacientes')).rows.length, 1);
    await assert.rejects(db.exec(`insert into public.ventas(mascota,dueno,total,metodo_pago) values('Luna','Ana',10,'Efectivo')`), /permission denied/);
    await sell([{ concepto: 'Consulta', cantidad: 1, precio_unitario: 25 }]);
  } finally { await db.exec('reset role'); }
});
test('anonymous Auth accounts cannot access clinical data or the sale RPC', async () => {
  await db.exec(`select set_config('request.jwt.claims','{"is_anonymous":true}',false); set role authenticated;`);
  try {
    assert.equal((await db.query('select * from public.pacientes')).rows.length, 0);
    await assert.rejects(sell([item(1)]), /No autenticado/);
  } finally { await db.exec(`reset role; select set_config('request.jwt.claims','{}',false);`); }
});
test('clinical storage stays private, new photo bucket remains separate', async () => {
  const buckets = await db.query<{ id: string; public: boolean }>('select id,public from storage.buckets order by id');
  assert.deepEqual(buckets.rows, [{ id: 'fotos', public: true }, { id: 'historial', public: false }]);
});
test('a registered account outside the clinic allowlist cannot read or sell', async () => {
  await db.query(`select set_config('request.jwt.claim.sub',$1,false)`, [crypto.randomUUID()]);
  await db.exec('set role authenticated');
  try {
    assert.equal((await db.query('select * from public.pacientes')).rows.length, 0);
    await assert.rejects(sell([item(1)]), /No autenticado/);
  } finally { await db.exec('reset role'); await db.query(`select set_config('request.jwt.claim.sub',$1,false)`, [owner]); }
});
});
