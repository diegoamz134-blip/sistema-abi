-- DATOS FICTICIOS / DEMOSTRACION. No representan operaciones reales.
-- Ejecutar COMPLETO en Supabase > SQL Editor como administrador.
-- Agrega SOLO diciembre de 2026: 30 ventas nuevas por un total de S/ 2000.00.
-- Conserva las ventas existentes, incluidas las de octubre y noviembre.
-- Productos al precio actual del inventario; servicios con importes variados.
-- Si no hay stock elegible, crea hasta 3 COPIAS DEMO del catalogo con 10 unidades.
-- Copia nombres y precios de productos existentes entre S/ 0.01 y S/ 80.
-- Las copias usan nombre [DEMO DIC 2026] y categoria DEMO DIC 2026.
-- Sus existencias son ficticias; no aumenta el stock de los productos originales.
-- Con poco stock incluye menos productos y completa el monto con servicios.
-- Descuenta existencias; el SQL de eliminacion de los tres meses las repone.
-- No crea pacientes, citas ni historias clinicas.
-- El SQL actualizado de eliminacion tambien retira estas copias DEMO.

begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';
lock table public.ventas, public.venta_detalles, public.inventario
  in share row exclusive mode;

create temporary table demo_dic_2026_ids on commit drop as
select numero,
  md5('abi-demo-dic-2026-v1:venta:12:' || numero)::uuid as id,
  md5('abi-demo-dic-2026-v1:solicitud:12:' || numero)::uuid as solicitud_id
from generate_series(1, 30) as numero;

create temporary table demo_dic_2026_productos on commit drop as
select md5('abi-demo-dic-2026-v1:producto:' || numero)::uuid as id
from generate_series(1, 3) as numero;

create temporary table demo_dic_2026_servicios on commit drop as
select row_number() over (order by concepto)::integer as posicion, concepto, precio as peso
from (
  select trim(d.concepto) as concepto, round(avg(d.precio_unitario), 2) as precio
  from public.venta_detalles d join public.ventas v on v.id = d.venta_id
  where d.articulo_id is null and d.precio_unitario between 5 and 400
    and nullif(trim(d.concepto), '') is not null
    and v.dueno not like '[DEMO OCT-NOV 2026]%'
    and v.dueno not like '[DEMO DIC 2026]%'
  group by trim(d.concepto)
) catalogo;

-- El sistema no tiene tabla de tarifas: solo si no hay antecedentes usa ejemplos.
insert into demo_dic_2026_servicios(posicion, concepto, peso)
select * from (values
  (1, 'Consulta general de animal exotico', 65.00),
  (2, 'Control veterinario', 42.00),
  (3, 'Desparasitacion interna', 36.00),
  (4, 'Desparasitacion externa', 39.00),
  (5, 'Evaluacion nutricional', 54.00),
  (6, 'Curacion y revision veterinaria', 58.00)
) ejemplos(posicion, concepto, peso)
where not exists (select 1 from demo_dic_2026_servicios);

create temporary table demo_dic_2026_lineas (
  venta_id uuid not null, numero integer not null, concepto text not null,
  articulo_id uuid, cantidad integer not null, precio_compra numeric(12,2) not null,
  precio_unitario numeric(12,2) not null, subtotal numeric(12,2) not null
) on commit drop;

do $$
declare
  lote constant text := '[DEMO DIC 2026]';
  objetivo constant numeric(12,2) := 2000.00;
  existentes integer;
  coincidentes integer;
  ticket integer;
  numero_servicios integer;
  cantidad_producto integer;
  contador_productos integer := 0;
  total_productos numeric(12,2) := 0;
  peso_servicio numeric(12,2);
  saldo_servicios numeric(12,2);
  suma_pesos numeric;
  ajuste numeric(12,2);
  fila record;
  servicio record;
  articulo record;
begin
  select count(*) into existentes from public.ventas v
  where v.id in (select id from demo_dic_2026_ids)
     or v.solicitud_id in (select solicitud_id from demo_dic_2026_ids);
  if existentes > 0 then
    select count(*) into coincidentes from public.ventas v join demo_dic_2026_ids i
      on v.id = i.id and v.solicitud_id = i.solicitud_id
    where v.dueno = lote || ' Cliente ' || lpad(i.numero::text, 3, '0')
      and v.mascota like '[DEMO] %'
      and v.fecha >= '2026-12-01 00:00:00-05'::timestamptz
      and v.fecha < '2027-01-01 00:00:00-05'::timestamptz;
    if existentes = 30 and coincidentes = 30 then
      raise notice 'Diciembre ya esta cargado. No se duplicaron ventas ni se desconto stock.';
      return;
    end if;
    raise exception 'Hay un lote parcial de diciembre o IDs ocupados. No se modifico nada; revisalo antes de volver a cargar.';
  end if;

  if exists (select 1 from public.inventario p join demo_dic_2026_productos i on p.id = i.id) then
    raise exception 'Hay IDs de productos DEMO ocupados. No se modifico nada; revisa o elimina el lote antes de recargarlo.';
  end if;
  if not exists (select 1 from public.inventario
    where cantidad > 0 and precio_venta > 0 and precio_venta <= 80
      and nombre not like '[DEMO%') then
    -- Stock de prueba separado. Nunca repone existencias de un producto real.
    insert into public.inventario(id, nombre, categoria, cantidad, unidad_medida,
                                  precio_compra, precio_venta, stock_minimo)
    select md5('abi-demo-dic-2026-v1:producto:' || posicion)::uuid,
      lote || ' ' || nombre, 'DEMO DIC 2026', 10, unidad_medida,
      coalesce(precio_compra, 0), precio_venta, 0
    from (
      select row_number() over (order by case when nombre ilike '%heno%' then 0 else 1 end, id) as posicion,
        nombre, unidad_medida, precio_compra, precio_venta
      from public.inventario
      where precio_venta > 0 and precio_venta <= 80 and nombre not like '[DEMO%'
      order by case when nombre ilike '%heno%' then 0 else 1 end, id limit 3
    ) catalogo;
    if not found then
      raise exception 'No hay productos del catalogo con precio entre S/ 0.01 y S/ 80 para crear las copias DEMO. Configura un precio en el catalogo antes de cargar.';
    end if;
    raise notice 'Sin stock disponible: se crearon copias DEMO con existencias ficticias. Los productos originales conservan su stock.';
  end if;
  select count(*) into numero_servicios from demo_dic_2026_servicios;

  for ticket in 1..30 loop
    select * into fila from demo_dic_2026_ids where numero = ticket;
    select * into servicio from demo_dic_2026_servicios
      where posicion = 1 + mod(ticket + 11, numero_servicios);
    peso_servicio := round(servicio.peso * (0.82 + mod(ticket * 17 + 12, 37)::numeric / 100), 2);
    insert into demo_dic_2026_lineas values
      (fila.id, ticket, servicio.concepto, null, 1, 0, peso_servicio, peso_servicio);

    -- Hasta 15 tickets mixtos; el presupuesto de productos es de hasta S/ 650.
    if mod(ticket, 2) = 0 then
      select * into articulo from public.inventario
      where cantidad > 0 and precio_venta > 0 and precio_venta <= 80
        and (nombre not like '[DEMO%' or id in (select id from demo_dic_2026_productos))
        and total_productos + precio_venta <= 650
      order by case when nombre ilike '%heno%' then 0 else 1 end,
        md5(id::text || ':diciembre:' || ticket), id limit 1;
      if found then
        cantidad_producto := case when mod(ticket, 10) = 0 and articulo.cantidad >= 2
          and articulo.precio_venta * 2 <= 80
          and total_productos + articulo.precio_venta * 2 <= 650 then 2 else 1 end;
        insert into demo_dic_2026_lineas values
          (fila.id, ticket, articulo.nombre, articulo.id, cantidad_producto,
           coalesce(articulo.precio_compra, 0), articulo.precio_venta,
           round(articulo.precio_venta * cantidad_producto, 2));
        update public.inventario set cantidad = cantidad - cantidad_producto where id = articulo.id;
        total_productos := total_productos + round(articulo.precio_venta * cantidad_producto, 2);
        contador_productos := contador_productos + 1;
      end if;
    end if;
  end loop;
  if contador_productos = 0 then
    raise exception 'No se pudieron incluir productos en diciembre. Se revierte el lote completo.';
  end if;

  saldo_servicios := objetivo - total_productos;
  select sum(subtotal) into suma_pesos from demo_dic_2026_lineas where articulo_id is null;
  update demo_dic_2026_lineas
    set precio_unitario = round(subtotal / suma_pesos * saldo_servicios, 2),
        subtotal = round(subtotal / suma_pesos * saldo_servicios, 2)
    where articulo_id is null;
  select objetivo - sum(subtotal) into ajuste from demo_dic_2026_lineas;
  update demo_dic_2026_lineas set subtotal = subtotal + ajuste, precio_unitario = precio_unitario + ajuste
    where numero = 30 and articulo_id is null;
  if exists (select 1 from demo_dic_2026_lineas where cantidad <= 0 or precio_unitario <= 0
             or subtotal <> round(cantidad * precio_unitario, 2)) then
    raise exception 'Detalle inconsistente. Se revierte el lote de diciembre.';
  end if;

  insert into public.ventas(id, solicitud_id, mascota, dueno, total, metodo_pago, fecha, created_at)
  select i.id, i.solicitud_id,
    '[DEMO] ' || (array['Conejo', 'Cuy', 'Hamster', 'Ave', 'Tortuga', 'Hurón'])[1 + mod(i.numero - 1, 6)],
    lote || ' Cliente ' || lpad(i.numero::text, 3, '0'), sum(d.subtotal),
    (array['Efectivo', 'Yape', 'Plin', 'Tarjeta', 'Transferencia'])[1 + mod(i.numero + 12, 5)],
    (make_date(2026, 12, 1)::timestamp
      + make_interval(days => ((i.numero - 1) * 30 / 29),
          hours => 9 + mod(i.numero * 7, 10), mins => mod(i.numero * 13, 60)))
      at time zone 'America/Lima', now()
  from demo_dic_2026_ids i join demo_dic_2026_lineas d on d.venta_id = i.id
  group by i.id, i.solicitud_id, i.numero;

  insert into public.venta_detalles(venta_id, concepto, articulo_id, cantidad, precio_compra, precio_unitario, subtotal)
  select venta_id, concepto, articulo_id, cantidad, precio_compra, precio_unitario, subtotal
  from demo_dic_2026_lineas;
end $$;

select '2026-12' as mes, count(distinct v.id) as ventas,
  (select count(*) from public.inventario p join demo_dic_2026_productos i on p.id = i.id) as productos_demo_creados,
  sum(d.subtotal) filter (where d.articulo_id is null) as servicios_soles,
  coalesce(sum(d.subtotal) filter (where d.articulo_id is not null), 0) as productos_soles,
  sum(d.subtotal) as total_soles
from public.ventas v join demo_dic_2026_ids i on v.id = i.id and v.solicitud_id = i.solicitud_id
join public.venta_detalles d on d.venta_id = v.id;

commit;
