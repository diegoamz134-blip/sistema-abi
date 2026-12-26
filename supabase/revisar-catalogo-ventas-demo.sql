-- Solo lectura. Ejecutar en SQL Editor para ver el catalogo real antes de la carga.
-- No existe una tabla de servicios: se consultan conceptos vendidos anteriormente.
select id, nombre, categoria, unidad_medida, cantidad as stock,
       precio_compra, precio_venta,
       cantidad > 0 and precio_venta > 0 and precio_venta <= 80 as elegible_para_demo
from public.inventario order by nombre;

select trim(d.concepto) as servicio,
       min(d.precio_unitario) as precio_minimo,
       round(avg(d.precio_unitario), 2) as precio_promedio,
       max(d.precio_unitario) as precio_maximo, count(*) as registros
from public.venta_detalles d join public.ventas v on v.id = d.venta_id
where d.articulo_id is null and d.precio_unitario > 0
  and v.dueno not like '[DEMO OCT-NOV 2026]%'
  and v.dueno not like '[DEMO DIC 2026]%'
group by trim(d.concepto) order by servicio;

select to_char(fecha at time zone 'America/Lima', 'YYYY-MM') as mes,
       count(*) as ventas_actuales, sum(total) as ingresos_actuales
from public.ventas
where fecha >= '2026-10-01 00:00:00-05'::timestamptz
  and fecha < '2027-01-01 00:00:00-05'::timestamptz
group by 1 order by 1;
