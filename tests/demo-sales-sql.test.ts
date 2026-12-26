import { PGlite } from '@electric-sql/pglite';
import { existsSync, readFileSync } from 'node:fs';
import { before, after, describe, test } from 'node:test';
import assert from 'node:assert/strict';

const directory = new URL('../supabase/', import.meta.url);
const files = ['migrations/202611270001_integridad_clinica.sql',
  'ventas-demo-octubre-noviembre-2026.sql', 'eliminar-ventas-demo-octubre-noviembre-diciembre-2026.sql',
  'ventas-demo-diciembre-2026.sql'];
const available = files.every(file => existsSync(new URL(file, directory)));

describe('SQL de ventas ficticias de octubre, noviembre y diciembre', {
  skip: available ? false : 'Los SQL privados de Supabase no se distribuyen en GitHub.',
}, () => {
  let db: PGlite;
  let load: string;
  let undo: string;
  let december: string;
  let originalStock: unknown[];
  let originalSales: unknown[];
  let originalDetails: unknown[];
  const stock = async () => (await db.query('select id,cantidad from inventario order by id')).rows;
  const sales = async () => (await db.query('select * from ventas order by id')).rows;
  const details = async () => (await db.query('select * from venta_detalles order by id')).rows;

  before(async () => {
    db = new PGlite();
    await db.exec(`
      create role anon; create role authenticated;
      create schema auth; create schema storage;
      create table auth.users(id uuid primary key, email text);
      create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
      create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
      create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
      create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);
      alter table storage.objects enable row level security;
    `);
    await db.exec(readFileSync(new URL(files[0], directory), 'utf8'));
    load = readFileSync(new URL(files[1], directory), 'utf8');
    undo = readFileSync(new URL(files[2], directory), 'utf8');
    december = readFileSync(new URL(files[3], directory), 'utf8');
    await db.exec(`
      insert into inventario(id,nombre,categoria,cantidad,precio_compra,precio_venta) values
        ('20000000-0000-0000-0000-000000000001','Heno de avena','Alimento',100,12.30,24.90),
        ('20000000-0000-0000-0000-000000000002','Alimento para cuy','Alimento',100,8.20,18.50),
        ('20000000-0000-0000-0000-000000000003','Vitamina','Suplemento',100,10.10,29.80),
        ('20000000-0000-0000-0000-000000000004','Agotado','Alimento',0,8,20),
        ('20000000-0000-0000-0000-000000000005','Equipo costoso','Equipo',10,200,450);
      insert into ventas(id,mascota,dueno,total,metodo_pago,fecha) values
        ('30000000-0000-0000-0000-000000000001','Luna','Ana',65,'Yape','2026-10-15 10:00-05'),
        ('30000000-0000-0000-0000-000000000002','Otra','[DEMO OCT-NOV 2026] Cliente 001',42,'Yape','2026-11-15 10:00-05');
      insert into venta_detalles(venta_id,concepto,cantidad,precio_unitario,subtotal) values
        ('30000000-0000-0000-0000-000000000001','Consulta de exoticos',1,65,65),
        ('30000000-0000-0000-0000-000000000002','Servicio ajeno con etiqueta similar',1,42,42);
    `);
    originalStock = await stock(); originalSales = await sales(); originalDetails = await details();
  });
  after(() => db?.close());

  test('crea ambos meses con importes exactos, mezcla productos/servicios y respeta precios y stock', async () => {
    await db.exec(load);
    const result = await db.query<{ mes: string; ventas: number; total: string; primero: number; ultimo: number }>(`
      select to_char(fecha at time zone 'America/Lima','YYYY-MM') as mes,
        count(*)::integer as ventas, sum(total) as total,
        min(extract(day from fecha at time zone 'America/Lima'))::integer as primero,
        max(extract(day from fecha at time zone 'America/Lima'))::integer as ultimo
      from ventas where mascota like '[DEMO] %' group by 1 order by 1
    `);
    assert.deepEqual(result.rows, [
      { mes: '2026-10', ventas: 60, total: '4873.65', primero: 1, ultimo: 31 },
      { mes: '2026-11', ventas: 60, total: '4946.80', primero: 1, ultimo: 30 },
    ]);
    const invalid = await db.query(`select d.id from venta_detalles d join ventas v on v.id=d.venta_id
      left join inventario p on p.id=d.articulo_id where v.mascota like '[DEMO] %'
      and (d.subtotal<>d.cantidad*d.precio_unitario or d.precio_unitario<=0
        or (p.id is not null and (d.precio_unitario<>p.precio_venta or d.precio_compra<>p.precio_compra)))`);
    assert.equal(invalid.rows.length, 0);
    const kinds = await db.query<{ productos: number; servicios: number; heno: number }>(`
      select count(*) filter(where d.articulo_id is not null)::integer as productos,
        count(*) filter(where d.articulo_id is null)::integer as servicios,
        count(*) filter(where d.concepto ilike '%heno%')::integer as heno
      from venta_detalles d join ventas v on v.id=d.venta_id where v.mascota like '[DEMO] %'`);
    assert.equal(kinds.rows[0].productos, 60);
    assert.equal(kinds.rows[0].servicios, 120);
    assert.ok(kinds.rows[0].heno > 0);
    const totals = await db.query(`select v.id from ventas v join venta_detalles d on d.venta_id=v.id
      group by v.id having sum(d.subtotal)<>v.total`);
    assert.equal(totals.rows.length, 0);
    const diversified = await db.query<{ precios: number }>(`select count(distinct precio_unitario)::integer as precios
      from venta_detalles where articulo_id is null`);
    assert.ok(diversified.rows[0].precios > 20);
  });

  test('repetir la carga conserva las ventas, detalles y existencias sin duplicados', async () => {
    const before = [await stock(), await sales(), await details()];
    await db.exec(load);
    assert.deepEqual([await stock(), await sales(), await details()], before);
  });

  test('diciembre agrega exactamente 2000 soles sin alterar octubre, noviembre ni otras ventas', async () => {
    const previousSales = await sales() as { id: string }[];
    const previousDetails = await details() as { id: string }[];
    await db.exec(december);
    const afterSales = await sales() as { id: string }[];
    const afterDetails = await details() as { id: string }[];
    assert.equal(afterSales.length, previousSales.length + 30);
    assert.deepEqual(afterSales.filter(v => previousSales.some(old => old.id === v.id)), previousSales);
    assert.deepEqual(afterDetails.filter(d => previousDetails.some(old => old.id === d.id)), previousDetails);
    const result = await db.query<{ ventas: number; total: string; primero: number; ultimo: number }>(`
      select count(*)::integer as ventas, sum(total) as total,
        min(extract(day from fecha at time zone 'America/Lima'))::integer as primero,
        max(extract(day from fecha at time zone 'America/Lima'))::integer as ultimo
      from ventas where dueno like '[DEMO DIC 2026]%'`);
    assert.deepEqual(result.rows, [{ ventas: 30, total: '2000.00', primero: 1, ultimo: 31 }]);
    const kinds = await db.query<{ productos: number; servicios: number; heno: number }>(`
      select count(*) filter(where d.articulo_id is not null)::integer as productos,
        count(*) filter(where d.articulo_id is null)::integer as servicios,
        count(*) filter(where d.concepto ilike '%heno%')::integer as heno
      from venta_detalles d join ventas v on v.id=d.venta_id where v.dueno like '[DEMO DIC 2026]%'`);
    assert.equal(kinds.rows[0].productos, 15);
    assert.equal(kinds.rows[0].servicios, 30);
    assert.ok(kinds.rows[0].heno > 0);
    const invalid = await db.query(`select d.id from venta_detalles d join ventas v on v.id=d.venta_id
      left join inventario p on p.id=d.articulo_id where v.dueno like '[DEMO DIC 2026]%'
      and (d.subtotal<>d.cantidad*d.precio_unitario or d.precio_unitario<=0
        or (p.id is not null and (d.precio_unitario<>p.precio_venta or d.precio_compra<>p.precio_compra)))`);
    assert.equal(invalid.rows.length, 0);
    const totals = await db.query(`select v.id from ventas v join venta_detalles d on d.venta_id=v.id
      group by v.id having sum(d.subtotal)<>v.total`);
    assert.equal(totals.rows.length, 0);
  });

  test('repetir diciembre no duplica registros ni descuenta stock adicional', async () => {
    const before = [await stock(), await sales(), await details()];
    await db.exec(december);
    assert.deepEqual([await stock(), await sales(), await details()], before);
  });

  test('eliminar los tres meses repone solo sus productos y conserva ventas posteriores y etiquetas similares', async () => {
    await db.exec(`
      insert into ventas(id,mascota,dueno,total,metodo_pago)
        values ('30000000-0000-0000-0000-000000000003','Real','Cliente real',49.80,'Efectivo');
      insert into venta_detalles(venta_id,concepto,articulo_id,cantidad,precio_compra,precio_unitario,subtotal)
        values ('30000000-0000-0000-0000-000000000003','Heno de avena','20000000-0000-0000-0000-000000000001',2,12.30,24.90,49.80);
      update inventario set cantidad=cantidad-2 where id='20000000-0000-0000-0000-000000000001';
    `);
    const deleted = await db.exec(undo);
    const summary = deleted.flatMap(result => result.rows).find(row => 'ventas_eliminadas' in row);
    assert.ok(summary);
    assert.equal(Number(summary.ventas_eliminadas), 150);
    assert.equal(Number(summary.importe_eliminado_soles), 11820.45);
    const remainingStock = await stock() as { id: string; cantidad: number }[];
    const expectedStock = structuredClone(originalStock) as { id: string; cantidad: number }[];
    expectedStock[0].cantidad -= 2;
    assert.deepEqual(remainingStock, expectedStock);
    const remainingSales = await sales();
    assert.deepEqual(remainingSales.slice(0, 2), originalSales);
    assert.equal(remainingSales.length, 3);
    const retainedDetails = (await details()) as { venta_id: string }[];
    assert.deepEqual(retainedDetails.filter(d => d.venta_id !== '30000000-0000-0000-0000-000000000003'), originalDetails);
  });

  test('repetir la eliminacion no devuelve stock por segunda vez', async () => {
    const before = [await stock(), await sales(), await details()];
    await db.exec(undo);
    assert.deepEqual([await stock(), await sales(), await details()], before);
  });

  test('con una sola unidad rechaza el lote completo sin modificar las existencias', async () => {
    await db.exec(`update inventario set cantidad=0;
      update inventario set cantidad=1 where id='20000000-0000-0000-0000-000000000001'`);
    const before = [await stock(), await sales(), await details()];
    await assert.rejects(db.exec(load), /Stock insuficiente/);
    await db.exec('rollback');
    assert.deepEqual([await stock(), await sales(), await details()], before);
  });

  test('diciembre funciona por separado con una sola unidad y se elimina sin afectar otros registros', async () => {
    const before = [await stock(), await sales(), await details()];
    await db.exec(december);
    const result = await db.query<{ unidades: number; total: string }>(`
      select sum(d.cantidad) filter(where d.articulo_id is not null)::integer as unidades,
        sum(d.subtotal) as total
      from ventas v join venta_detalles d on d.venta_id=v.id where v.dueno like '[DEMO DIC 2026]%'`);
    assert.deepEqual(result.rows, [{ unidades: 1, total: '2000.00' }]);
    await db.exec(undo);
    assert.deepEqual([await stock(), await sales(), await details()], before);
  });

  test('diciembre sin stock crea copias DEMO, conserva los originales y permite deshacer todo', async () => {
    await db.exec('update inventario set cantidad=0');
    const before = [await stock(), await sales(), await details()];
    const originalInventory = (await db.query('select * from inventario order by id')).rows;
    await db.exec(december);
    const copies = await db.query<{ id: string; nombre: string; categoria: string; precio_venta: string; precio_compra: string }>(`
      select id,nombre,categoria,precio_venta,precio_compra from inventario
      where categoria='DEMO DIC 2026' order by nombre`);
    assert.equal(copies.rows.length, 3);
    assert.ok(copies.rows.every(p => p.nombre.startsWith('[DEMO DIC 2026] ')));
    const originalsAfter = await db.query(`select * from inventario where categoria<>'DEMO DIC 2026' order by id`);
    assert.deepEqual(originalsAfter.rows, originalInventory);
    const prices = await db.query(`select p.id from inventario p
      join inventario source on p.nombre='[DEMO DIC 2026] '||source.nombre
      where p.categoria='DEMO DIC 2026'
        and (p.precio_venta<>source.precio_venta or p.precio_compra<>source.precio_compra)`);
    assert.equal(prices.rows.length, 0);
    const amounts = await db.query<{ total: string; productos: string; servicios: string }>(`
      select sum(d.subtotal) as total,
        sum(d.subtotal) filter(where d.articulo_id is not null) as productos,
        sum(d.subtotal) filter(where d.articulo_id is null) as servicios
      from ventas v join venta_detalles d on d.venta_id=v.id where v.dueno like '[DEMO DIC 2026]%'`);
    assert.equal(amounts.rows[0].total, '2000.00');
    assert.ok(Number(amounts.rows[0].productos) > 0 && Number(amounts.rows[0].servicios) > 0);
    const loaded = [await stock(), await sales(), await details()];
    await db.exec(december);
    assert.deepEqual([await stock(), await sales(), await details()], loaded);
    await db.exec(undo);
    assert.deepEqual([await stock(), await sales(), await details()], before);
    assert.deepEqual((await db.query('select * from inventario order by id')).rows, originalInventory);
    await db.exec(undo);
    assert.deepEqual([await stock(), await sales(), await details()], before);
  });

  test('sin productos con precio valido aborta sin crear existencias ni ventas', async () => {
    const prices = (await db.query<{ id: string; precio_venta: string }>('select id,precio_venta from inventario')).rows;
    await db.exec('update inventario set precio_venta=0');
    const before = [await stock(), await sales(), await details()];
    await assert.rejects(db.exec(december), /No hay productos del catalogo con precio/);
    await db.exec('rollback');
    assert.deepEqual([await stock(), await sales(), await details()], before);
    for (const row of prices) await db.query('update inventario set precio_venta=$1 where id=$2', [row.precio_venta, row.id]);
  });

  test('conserva una copia DEMO usada por otra venta y puede retirarla cuando ya no tenga referencias', async () => {
    const before = [await stock(), await sales(), await details()];
    await db.exec(december);
    const product = (await db.query<{ id: string; precio_venta: string; precio_compra: string }>(`
      select id,precio_venta,precio_compra from inventario
      where categoria='DEMO DIC 2026' and cantidad>0 order by cantidad desc,id limit 1`)).rows[0];
    assert.ok(product);
    const saleId = crypto.randomUUID();
    await db.query(`insert into ventas(id,mascota,dueno,total,metodo_pago) values($1,'Otra','Otro cliente',$2,'Efectivo')`, [saleId, product.precio_venta]);
    await db.query(`insert into venta_detalles(venta_id,concepto,articulo_id,cantidad,precio_compra,precio_unitario,subtotal)
      values($1,'Otro uso de la copia',$2,1,$3,$4,$4)`, [saleId, product.id, product.precio_compra, product.precio_venta]);
    await db.query('update inventario set cantidad=cantidad-1 where id=$1', [product.id]);
    await db.exec(undo);
    assert.equal((await db.query('select id from ventas where id=$1', [saleId])).rows.length, 1);
    const retained = await db.query<{ id: string; cantidad: number }>(`select id,cantidad from inventario where categoria='DEMO DIC 2026'`);
    assert.deepEqual(retained.rows, [{ id: product.id, cantidad: 9 }]);
    await db.query('delete from venta_detalles where venta_id=$1', [saleId]);
    await db.query('delete from ventas where id=$1', [saleId]);
    await db.exec(undo);
    assert.deepEqual([await stock(), await sales(), await details()], before);
  });

  test('un ID de producto ocupado bloquea carga y limpieza sin borrar inventario ajeno', async () => {
    const id = (await db.query<{ id: string }>(`select md5('abi-demo-dic-2026-v1:producto:1')::uuid as id`)).rows[0].id;
    await db.query(`insert into inventario(id,nombre,categoria,cantidad,precio_venta)
      values($1,'Producto ajeno','Alimento',0,24.90)`, [id]);
    const before = [await stock(), await sales(), await details()];
    await assert.rejects(db.exec(december), /IDs de productos DEMO ocupados/);
    await db.exec('rollback');
    await assert.rejects(db.exec(undo), /no tiene la identidad DEMO/);
    await db.exec('rollback');
    assert.deepEqual([await stock(), await sales(), await details()], before);
    await db.query('delete from inventario where id=$1', [id]);
  });

  test('reparte stock escaso del mismo producto entre ambos meses y permite deshacer cada carga', async () => {
    for (const unidades of [2, 3, 5, 31, 60]) {
      await db.exec(`update inventario set cantidad=0;
        update inventario set cantidad=${unidades} where id='20000000-0000-0000-0000-000000000001'`);
      const before = [await stock(), await sales(), await details()];
      await db.exec(load);
      const result = await db.query<{ mes: number; unidades: number; total: string }>(`
        select extract(month from v.fecha at time zone 'America/Lima')::integer as mes,
          sum(d.cantidad) filter(where d.articulo_id is not null)::integer as unidades,
          sum(d.subtotal) as total
        from ventas v join venta_detalles d on d.venta_id=v.id
        where v.mascota like '[DEMO] %' group by 1 order by 1`);
      assert.equal(result.rows.length, 2);
      assert.ok(result.rows[0].unidades >= 1 && result.rows[0].unidades <= Math.ceil(unidades / 2));
      assert.ok(result.rows[1].unidades >= 1 && result.rows[1].unidades <= Math.floor(unidades / 2));
      assert.equal(result.rows[0].total, '4873.65');
      assert.equal(result.rows[1].total, '4946.80');
      assert.equal((await db.query('select id from inventario where cantidad<0')).rows.length, 0);
      const loaded = [await stock(), await sales(), await details()];
      await db.exec(load);
      assert.deepEqual([await stock(), await sales(), await details()], loaded);
      await db.exec(undo);
      assert.deepEqual([await stock(), await sales(), await details()], before);
    }
  });

  test('dos productos con una unidad cada uno se distribuyen en meses diferentes', async () => {
    await db.exec(`update inventario set cantidad=0;
      update inventario set cantidad=1 where id in
        ('20000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002')`);
    const before = [await stock(), await sales(), await details()];
    await db.exec(load);
    const result = await db.query<{ mes: number; unidades: number }>(`
      select extract(month from v.fecha at time zone 'America/Lima')::integer as mes,
        sum(d.cantidad)::integer as unidades
      from ventas v join venta_detalles d on d.venta_id=v.id
      where v.mascota like '[DEMO] %' and d.articulo_id is not null group by 1 order by 1`);
    assert.deepEqual(result.rows, [{ mes: 10, unidades: 1 }, { mes: 11, unidades: 1 }]);
    await db.exec(undo);
    assert.deepEqual([await stock(), await sales(), await details()], before);
    // Restaura el escenario sin heno para la prueba de catalogo de servicios.
    await db.exec('update inventario set cantidad=0');
  });

  test('un ID ocupado bloquea carga y eliminacion sin tocar otros registros', async () => {
    await db.exec(`insert into ventas(id,mascota,dueno,total,metodo_pago)
      values(md5('abi-demo-oct-nov-2026-v1:venta:10:1')::uuid,'Real','Persona real',10,'Yape')`);
    const before = [await stock(), await sales(), await details()];
    await assert.rejects(db.exec(load), /lote parcial o IDs ocupados/);
    await db.exec('rollback');
    await assert.rejects(db.exec(undo), /no en la identidad/);
    await db.exec('rollback');
    assert.deepEqual([await stock(), await sales(), await details()], before);
    await db.exec(`delete from ventas where id=md5('abi-demo-oct-nov-2026-v1:venta:10:1')::uuid`);
  });

  test('un ID ocupado en diciembre tambien bloquea la carga y la eliminacion conjunta', async () => {
    await db.exec(`insert into ventas(id,mascota,dueno,total,metodo_pago)
      values(md5('abi-demo-dic-2026-v1:venta:12:1')::uuid,'Real','Persona real',10,'Yape')`);
    const before = [await stock(), await sales(), await details()];
    await assert.rejects(db.exec(december), /lote parcial de diciembre o IDs ocupados/);
    await db.exec('rollback');
    await assert.rejects(db.exec(undo), /no en la identidad/);
    await db.exec('rollback');
    assert.deepEqual([await stock(), await sales(), await details()], before);
    await db.exec(`delete from ventas where id=md5('abi-demo-dic-2026-v1:venta:12:1')::uuid`);
  });

  test('sin servicios anteriores usa ejemplos y sin heno usa otros productos reales', async () => {
    await db.exec(`update inventario set cantidad=100 where nombre='Alimento para cuy';
      update venta_detalles set precio_unitario=450,subtotal=450 where articulo_id is null;
      update ventas set total=450 where id in ('30000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000002');`);
    await db.exec(load);
    const result = await db.query<{ cantidad: number }>(`select count(*)::integer as cantidad
      from venta_detalles where concepto='Consulta general de animal exotico'`);
    assert.ok(result.rows[0].cantidad > 0);
    await db.exec(undo);
    const remaining = await db.query<{ cantidad: number }>(`select cantidad from inventario where nombre='Alimento para cuy'`);
    assert.equal(remaining.rows[0].cantidad, 100);
  });

  test('diciembre sin servicios previos usa ejemplos y conserva sus totales', async () => {
    const before = [await stock(), await sales(), await details()];
    await db.exec(december);
    const result = await db.query<{ cantidad: number }>(`select count(*)::integer as cantidad
      from venta_detalles d join ventas v on v.id=d.venta_id
      where d.concepto='Consulta general de animal exotico' and v.dueno like '[DEMO DIC 2026]%'`);
    assert.ok(result.rows[0].cantidad > 0);
    await db.exec(undo);
    assert.deepEqual([await stock(), await sales(), await details()], before);
  });
});
