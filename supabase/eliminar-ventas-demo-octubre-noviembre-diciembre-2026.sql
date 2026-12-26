-- Elimina SOLO los lotes ficticios de OCTUBRE, NOVIEMBRE y DICIEMBRE de 2026.
-- Compatible con ventas-demo-octubre-noviembre-2026.sql y ventas-demo-diciembre-2026.sql.
-- Funciona aunque solo se haya cargado uno de los lotes.
-- Ejecutar COMPLETO en Supabase > SQL Editor con una cuenta administradora.
-- Identifica cada venta por DOS UUID exactos y comprueba su etiqueta y fechas.
-- Repone los productos efectivamente descontados y conserva las demas ventas.
-- Tambien retira las copias DEMO creadas en diciembre si no tienen otras ventas.
-- Si otra venta usa una copia, conserva ese producto para mantener su referencia.
-- Puede repetirse: si ya no existe el lote, elimina 0 y repone 0 unidades.

begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';
lock table public.ventas, public.venta_detalles, public.inventario
  in share row exclusive mode;

create temporary table demo_2026_ids on commit drop as
select mes, numero, '[DEMO OCT-NOV 2026]'::text as lote,
  md5('abi-demo-oct-nov-2026-v1:venta:' || mes || ':' || numero)::uuid as id,
  md5('abi-demo-oct-nov-2026-v1:solicitud:' || mes || ':' || numero)::uuid as solicitud_id
from generate_series(10, 11) as mes
cross join generate_series(1, 60) as numero
union all
select 12 as mes, numero, '[DEMO DIC 2026]'::text as lote,
  md5('abi-demo-dic-2026-v1:venta:12:' || numero)::uuid as id,
  md5('abi-demo-dic-2026-v1:solicitud:12:' || numero)::uuid as solicitud_id
from generate_series(1, 30) as numero;

create temporary table demo_dic_2026_productos on commit drop as
select md5('abi-demo-dic-2026-v1:producto:' || numero)::uuid as id
from generate_series(1, 3) as numero;

do $$
begin
  if exists (
    select 1 from public.inventario p join demo_dic_2026_productos i on p.id = i.id
    where p.nombre not like '[DEMO DIC 2026] %' or p.categoria <> 'DEMO DIC 2026'
  ) then
    raise exception 'Un ID de producto coincide pero no tiene la identidad DEMO esperada. No se borro nada.';
  end if;
  if exists (
    select 1 from public.ventas v
    join demo_2026_ids i on v.id = i.id or v.solicitud_id = i.solicitud_id
    where v.id is distinct from i.id or v.solicitud_id is distinct from i.solicitud_id
      or v.dueno is distinct from i.lote || ' Cliente ' || lpad(i.numero::text, 3, '0')
      or v.mascota not like '[DEMO] %'
      or (v.fecha at time zone 'America/Lima')::date
         not between make_date(2026, i.mes, 1)
             and (make_date(2026, i.mes, 1) + interval '1 month - 1 day')::date
  ) then
    raise exception 'Un registro coincide en ID pero no en la identidad del lote. No se borro nada; revisalo manualmente.';
  end if;
  if exists (
    select 1 from public.ventas v
    join demo_2026_ids i on v.id = i.id and v.solicitud_id = i.solicitud_id
    left join public.venta_detalles d on d.venta_id = v.id
    group by v.id, v.total
    having count(d.id) = 0 or sum(d.subtotal) is distinct from v.total
      or bool_or(d.cantidad <= 0 or d.subtotal <> round(d.cantidad * d.precio_unitario, 2))
  ) then
    raise exception 'Los detalles del lote estan incompletos o inconsistentes. No se borro nada ni se repuso stock.';
  end if;
end $$;

create temporary table demo_2026_reponer on commit drop as
select d.articulo_id, sum(d.cantidad)::integer as unidades
from public.venta_detalles d
join public.ventas v on v.id = d.venta_id
join demo_2026_ids i on v.id = i.id and v.solicitud_id = i.solicitud_id
where d.articulo_id is not null group by d.articulo_id;

update public.inventario p set cantidad = p.cantidad + r.unidades
from demo_2026_reponer r where p.id = r.articulo_id;

delete from public.venta_detalles d using public.ventas v, demo_2026_ids i
where d.venta_id = v.id and v.id = i.id and v.solicitud_id = i.solicitud_id;

with eliminadas as (
  delete from public.ventas v using demo_2026_ids i
  where v.id = i.id and v.solicitud_id = i.solicitud_id
  returning v.id, v.total
)
select count(*) as ventas_eliminadas, coalesce(sum(total), 0) as importe_eliminado_soles,
  (select coalesce(sum(unidades), 0) from demo_2026_reponer) as unidades_repuestas
from eliminadas;

with retirados as (
  delete from public.inventario p using demo_dic_2026_productos i
  where p.id = i.id and p.nombre like '[DEMO DIC 2026] %' and p.categoria = 'DEMO DIC 2026'
    and not exists (select 1 from public.venta_detalles d where d.articulo_id = p.id)
  returning p.id
)
select count(*) as productos_demo_eliminados from retirados;

select count(*) as productos_demo_conservados_por_otras_ventas
from public.inventario p join demo_dic_2026_productos i on p.id = i.id;

commit;
