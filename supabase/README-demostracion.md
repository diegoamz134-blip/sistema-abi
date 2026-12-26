# Ventas de demostración

Estos SQL crean ventas ficticias identificadas como DEMO en una instalación del sistema veterinario con su migración privada aplicada. No se ejecutan automáticamente al iniciar o publicar la aplicación.

## Ejecución

Abre el archivo que corresponda, copia su contenido completo y ejecútalo desde SQL Editor del proyecto Supabase con una cuenta administradora.

- [Revisar el catálogo y los ingresos existentes](revisar-catalogo-ventas-demo.sql): consulta productos y conceptos de servicios, sin modificar datos.
- [Cargar octubre y noviembre de 2026](ventas-demo-octubre-noviembre-2026.sql): agrega 60 ventas por mes, por S/ 4,873.65 y S/ 4,946.80 respectivamente. Reparte el stock disponible entre ambos meses y requiere al menos dos unidades de productos elegibles en total.
- [Agregar diciembre de 2026](ventas-demo-diciembre-2026.sql): agrega 30 ventas por S/ 2,000.00. Si no hay stock elegible, crea hasta tres copias de productos marcadas como DEMO, con precios del catálogo y existencias ficticias separadas de los productos originales.
- [Eliminar los tres meses de demostración](eliminar-ventas-demo-octubre-noviembre-diciembre-2026.sql): identifica únicamente los registros de estos lotes por sus UUID, devuelve el stock descontado y retira las copias DEMO que no tengan otras ventas asociadas.

Los importes se suman a las ventas existentes. Repetir una carga completa no duplica ventas ni vuelve a descontar stock. Cada script se ejecuta como una transacción: una falla revierte todos sus cambios. Si una ejecución fallida dejó la sesión en una transacción abortada, ejecuta `ROLLBACK;` antes de volver a cargar.

Las ventas de productos usan los precios y costos del inventario. Los servicios se toman de conceptos anteriores o, si no hay antecedentes, de ejemplos incluidos en el script; sus importes se distribuyen para alcanzar el total de demostración. No se crean pacientes, citas ni historias clínicas.

## Archivos de instalación

Los archivos `.env*`, las migraciones de instalación y los scripts de autorización de `supabase/` son privados y se solicitan al administrador. Git incluye únicamente los scripts de demostración y este documento.

Las pruebas locales de estos scripts están en `tests/demo-sales-sql.test.ts`; requieren la migración privada de instalación. Se ejecutan con `npm test` y usan PostgreSQL local mediante PGlite, sin conectarse a la base real.
