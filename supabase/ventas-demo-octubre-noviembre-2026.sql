-- DATOS FICTICIOS / DEMOSTRACION. No representan operaciones reales.
-- Ejecutar COMPLETO en Supabase > SQL Editor con una cuenta administradora.
-- Agrega 60 ventas por mes: octubre S/ 4873.65; noviembre S/ 4946.80.
-- Estos importes corresponden al lote NUEVO; no incluyen ventas preexistentes.
-- Fechas de Peru, precios de servicios variados y productos al precio del inventario.
-- No crea pacientes, citas, productos ni historias clinicas.
-- Los productos vendidos SI descuentan stock. El otro archivo lo repone al borrar.
-- Para eliminar el lote: eliminar-ventas-demo-octubre-noviembre-diciembre-2026.sql.
-- Reparte el stock entre ambos meses; necesita al menos 2 unidades elegibles en total.
-- Con poco stock genera menos tickets mixtos y completa el importe con servicios.
-- Si falla cualquier validacion, toda la carga se revierte.

begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

-- Impide que otra venta cambie el stock durante esta carga corta.
lock table public.ventas, public.venta_detalles, public.inventario
  in share row exclusive mode;

create temporary table demo_2026_ids on commit drop as
select mes, numero,
  md5('abi-demo-oct-nov-2026-v1:venta:' || mes || ':' || numero)::uuid as id,
  md5('abi-demo-oct-nov-2026-v1:solicitud:' || mes || ':' || numero)::uuid as solicitud_id
from generate_series(10, 11) as mes
cross join generate_series(1, 60) as numero;

create temporary table demo_2026_servicios on commit drop as
select row_number() over (order by concepto)::integer as posicion,
  concepto, precio as peso
from (
  select trim(d.concepto) as concepto, round(avg(d.precio_unitario), 2) as precio
  from public.venta_detalles d
  join public.ventas v on v.id = d.venta_id
  where d.articulo_id is null and d.precio_unitario between 5 and 400
    and nullif(trim(d.concepto), '') is not null
    and v.dueno not like '[DEMO OCT-NOV 2026]%'
    and v.dueno not like '[DEMO DIC 2026]%'
  group by trim(d.concepto)
) catalogo;

-- El sistema no tiene tabla de tarifas/servicios: los conceptos son texto libre.
-- Solo si no hay servicios previos, utiliza estos ejemplos para la demostracion.
insert into demo_2026_servicios(posicion, concepto, peso)
select * from (values
  (1, 'Consulta general de animal exotico', 65.00),
  (2, 'Control veterinario', 42.00),
  (3, 'Desparasitacion interna', 36.00),
  (4, 'Desparasitacion externa', 39.00),
  (5, 'Evaluacion nutricional', 54.00),
  (6, 'Curacion y revision veterinaria', 58.00)
) ejemplos(posicion, concepto, peso)
where not exists (select 1 from demo_2026_servicios);

create temporary table demo_2026_lineas (
  venta_id uuid not null, mes integer not null, numero integer not null,
  concepto text not null, articulo_id uuid, cantidad integer not null,
  precio_compra numeric(12,2) not null, precio_unitario numeric(12,2) not null,
  subtotal numeric(12,2) not null
) on commit drop;

do $$
declare
  lote constant text := '[DEMO OCT-NOV 2026]';
  existentes integer;
  coincidentes integer;
  mes_actual integer;
  ticket integer;
  contador_productos integer;
  cantidad_producto integer;
  numero_servicios integer;
  objetivo numeric(12,2);
  total_productos numeric(12,2);
  saldo_servicios numeric(12,2);
  suma_pesos numeric;
  ajuste numeric(12,2);
  articulo record;
  servicio record;
  fila record;
  peso_servicio numeric(12,2);
begin
  select count(*) into existentes
  from public.ventas v
  where v.id in (select id from demo_2026_ids)
     or v.solicitud_id in (select solicitud_id from demo_2026_ids);

  if existentes > 0 then
    select count(*) into coincidentes
    from public.ventas v join demo_2026_ids i
      on v.id = i.id and v.solicitud_id = i.solicitud_id
    where v.dueno = lote || ' Cliente ' || lpad(i.numero::text, 3, '0')
      and v.mascota like '[DEMO] %'
      and (v.fecha at time zone 'America/Lima')::date
          between make_date(2026, i.mes, 1)
              and (make_date(2026, i.mes, 1) + interval '1 month - 1 day')::date;
    if existentes = 120 and coincidentes = 120 then
      raise notice 'El lote completo ya existe. No se duplicaron ventas ni se desconto stock.';
      return;
    end if;
    raise exception 'Hay un lote parcial o IDs ocupados. No se modifico nada. Revisa o elimina el lote con su script antes de cargarlo nuevamente.';
  end if;

  select count(*) into numero_servicios from demo_2026_servicios;
  if (select coalesce(sum(cantidad), 0) from public.inventario
       where cantidad > 0 and precio_venta > 0 and precio_venta <= 80) < 2 then
    raise exception 'Stock insuficiente: se necesitan al menos 2 unidades en total de productos con precio entre S/ 0.01 y S/ 80, una por mes. No se inventaran existencias.';
  end if;
  if not exists (select 1 from public.inventario where nombre ilike '%heno%' and cantidad > 0 and precio_venta > 0 and precio_venta <= 80) then
    raise notice 'No hay heno disponible con precio hasta S/ 80. Se usaran otros productos del inventario.';
  end if;

  -- Reserva aproximadamente la mitad para cada mes ANTES de descontar productos.
  -- Alterna las unidades impares entre productos para que dos productos con una
  -- sola unidad tambien permitan vender uno en octubre y el otro en noviembre.
  create temporary table demo_2026_stock on commit drop as
  with elegibles as (
    select id, cantidad,
      sum(mod(cantidad, 2)) over (order by id) as impares_acumulados
    from public.inventario
    where cantidad > 0 and precio_venta > 0 and precio_venta <= 80
  ), reparto as (
    select id, cantidad, cantidad / 2
      + case when mod(cantidad, 2) = 1 and mod(impares_acumulados, 2) = 1
             then 1 else 0 end as octubre
    from elegibles
  )
  select id as articulo_id, octubre, cantidad - octubre as noviembre from reparto;

  for mes_actual in 10..11 loop
    objetivo := case when mes_actual = 10 then 4873.65 else 4946.80 end;
    total_productos := 0;
    contador_productos := 0;

    for ticket in 1..60 loop
      select * into fila from demo_2026_ids where mes = mes_actual and numero = ticket;
      select * into servicio from demo_2026_servicios
        where posicion = 1 + mod(ticket + mes_actual - 1, numero_servicios);
      -- Peso variable por atencion; se distribuye el presupuesto entre servicios.
      peso_servicio := round(servicio.peso * (0.82 + mod(ticket * 17 + mes_actual, 37)::numeric / 100), 2);
      insert into demo_2026_lineas values
        (fila.id, mes_actual, ticket, servicio.concepto, null, 1, 0, peso_servicio, peso_servicio);

      -- Hasta 30 tickets mixtos al mes, segun stock; mantiene >= 2/3 en servicios.
      if mod(ticket, 2) = 0 then
        select p.*, case when mes_actual = 10 then s.octubre else s.noviembre end as cupo
        into articulo
        from public.inventario p join demo_2026_stock s on s.articulo_id = p.id
        where p.cantidad > 0 and p.precio_venta > 0 and p.precio_venta <= 80
          and case when mes_actual = 10 then s.octubre else s.noviembre end > 0
          and total_productos + p.precio_venta <= 1500
        order by
          case when p.nombre ilike '%heno%' and mod(ticket, 6) = 0 then 0 else 1 end,
          md5(p.id::text || ':' || ticket || ':' || mes_actual), p.id
        limit 1;
        if found then
          cantidad_producto := case
            when mod(ticket, 10) = 0 and articulo.cantidad >= 2 and articulo.cupo >= 2
              and articulo.precio_venta * 2 <= 80
              and total_productos + articulo.precio_venta * 2 <= 1500 then 2
            else 1 end;
          insert into demo_2026_lineas values
            (fila.id, mes_actual, ticket, articulo.nombre, articulo.id,
             cantidad_producto, coalesce(articulo.precio_compra, 0),
             articulo.precio_venta, round(articulo.precio_venta * cantidad_producto, 2));
          update public.inventario set cantidad = cantidad - cantidad_producto
            where id = articulo.id;
          update demo_2026_stock
            set octubre = octubre - case when mes_actual = 10 then cantidad_producto else 0 end,
                noviembre = noviembre - case when mes_actual = 11 then cantidad_producto else 0 end
            where articulo_id = articulo.id;
          total_productos := total_productos + round(articulo.precio_venta * cantidad_producto, 2);
          contador_productos := contador_productos + 1;
        end if;
      end if;
    end loop;

    if contador_productos = 0 then
      raise exception 'Stock insuficiente para incluir productos en el mes %. Se revierte todo el lote.', mes_actual;
    end if;

    saldo_servicios := objetivo - total_productos;
    select sum(subtotal) into suma_pesos from demo_2026_lineas
      where mes = mes_actual and articulo_id is null;
    update demo_2026_lineas
      set precio_unitario = round(subtotal / suma_pesos * saldo_servicios, 2),
          subtotal = round(subtotal / suma_pesos * saldo_servicios, 2)
      where mes = mes_actual and articulo_id is null;
    select objetivo - sum(subtotal) into ajuste from demo_2026_lineas where mes = mes_actual;
    -- Corrige solo los centimos del redondeo dentro del ultimo servicio.
    update demo_2026_lineas set subtotal = subtotal + ajuste,
      precio_unitario = precio_unitario + ajuste
      where mes = mes_actual and numero = 60 and articulo_id is null;
  end loop;

  if exists (select 1 from demo_2026_lineas
             where cantidad <= 0 or precio_unitario <= 0 or subtotal <> round(cantidad * precio_unitario, 2)) then
    raise exception 'Detalle inconsistente. Se revierte todo el lote.';
  end if;

  insert into public.ventas(id, solicitud_id, mascota, dueno, total, metodo_pago, fecha, created_at)
  select i.id, i.solicitud_id,
    '[DEMO] ' || (array['Conejo', 'Cuy', 'Hamster', 'Ave', 'Tortuga', 'Hurón'])[1 + mod(i.numero - 1, 6)],
    lote || ' Cliente ' || lpad(i.numero::text, 3, '0'), sum(d.subtotal),
    (array['Efectivo', 'Yape', 'Plin', 'Tarjeta', 'Transferencia'])[1 + mod(i.numero + i.mes, 5)],
    (make_date(2026, i.mes, 1)::timestamp
      + make_interval(days => ((i.numero - 1) * (case when i.mes = 10 then 30 else 29 end) / 59),
                      hours => 9 + mod(i.numero * 7, 10), mins => mod(i.numero * 13, 60)))
      at time zone 'America/Lima',
    now()
  from demo_2026_ids i join demo_2026_lineas d on d.venta_id = i.id
  group by i.id, i.solicitud_id, i.mes, i.numero;

  insert into public.venta_detalles(venta_id, concepto, articulo_id, cantidad, precio_compra, precio_unitario, subtotal)
  select venta_id, concepto, articulo_id, cantidad, precio_compra, precio_unitario, subtotal
  from demo_2026_lineas;
end $$;

-- Resumen del lote, incluidos los ingresos separados por servicios/productos.
select to_char(v.fecha at time zone 'America/Lima', 'YYYY-MM') as mes,
  count(distinct v.id) as ventas,
  sum(d.subtotal) filter (where d.articulo_id is null) as servicios_soles,
  coalesce(sum(d.subtotal) filter (where d.articulo_id is not null), 0) as productos_soles,
  sum(d.subtotal) as total_soles
from public.ventas v join demo_2026_ids i on v.id = i.id and v.solicitud_id = i.solicitud_id
join public.venta_detalles d on d.venta_id = v.id
group by 1 order by 1;

commit;
