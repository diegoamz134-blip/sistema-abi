# Sistema veterinario Dra. Exotic

Aplicación Next.js 16 con Supabase para pacientes, consultas, agenda, inventario, ventas y reportes de una clínica. Las fechas de atención y los reportes usan America/Lima.

## Configuración

Se requiere Node.js 22 o posterior. Las dependencias de seguridad y las herramientas de imagen se verificaron con Node.js 24.

1. Instala las dependencias con `npm ci`.
2. Crea `.env.local` en la raíz con `NEXT_PUBLIC_SUPABASE_URL` y una clave pública `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (o la antigua `NEXT_PUBLIC_SUPABASE_ANON_KEY`). Solicita los valores al administrador. No uses una clave service_role en el navegador. Los archivos `.env*` y toda la carpeta `supabase/` se mantienen privados y están excluidos de Git.
3. Para una instalación nueva, solicita al administrador los scripts SQL privados y aplica, una sola vez, `supabase/migrations/202611270001_integridad_clinica.sql` desde SQL Editor del proyecto Supabase o mediante su sistema de migraciones.
4. Con los scripts privados disponibles, ejecuta `supabase/autorizar-administrador.sql` para autorizar la cuenta administradora indicada. La cuenta debe existir en Authentication > Users. El script no crea cuentas ni cambia contraseñas.
5. Inicia con `npm run dev` y abre http://localhost:3000. Vuelve a iniciar sesión: las cookies manuales de la versión anterior se reemplazaron por las sesiones oficiales de Supabase.

La clave pública no permite administrar políticas ni ejecutar migraciones. Estos pasos requieren la cuenta administradora de Supabase o su integración conectada. La aplicación corregida requiere la migración: no omitas el paso de base de datos.

## Acceso de la clínica

Solo las cuentas presentes y habilitadas en `public.clinic_staff` pueden leer o cambiar datos clínicos, vender o entrar al dashboard. Una cuenta recién registrada no obtiene acceso automáticamente. Para agregar personal, el administrador invita o crea su cuenta en Authentication y agrega su ID a `clinic_staff`. Para revocar el acceso, cambia `enabled` a false.

Las políticas restrictivas también limitan políticas antiguas que concedieran acceso público. Se recomienda deshabilitar registros públicos en Authentication si la clínica solo usa invitaciones. La protección por lista de personal funciona incluso si el registro permanece habilitado.

## Cambios de base de datos

- Las citas se vinculan con `paciente_id`. La migración relaciona citas antiguas únicamente cuando el nombre completo de mascota y dueño identifica un solo paciente. No adivina asociaciones ambiguas.
- Las ventas se registran mediante `registrar_venta`, una transacción que valida el stock, usa los precios y costos actuales del inventario, agrega detalles y descuenta existencias. Una falla revierte todos los cambios. El ID de solicitud permite reintentos sin duplicar ventas.
- La venta pendiente se conserva en sessionStorage para recuperarla después de recargar la misma pestaña. Si se pierde la respuesta del servidor, confirma el resultado con Reintentar antes de iniciar otra venta.
- Los documentos de `historial` son privados. La aplicación genera enlaces temporales al abrirlos o compartirlos. Las URL públicas antiguas de ese bucket dejan de ser públicas; la aplicación sabe resolverlas.
- Las fotos nuevas se guardan en `fotos`, un bucket separado. Los documentos permitidos son PDF, JPG, PNG y WebP, de hasta 10 MB.
- Las restricciones de integridad se aplican a las nuevas escrituras. No se corrigen ni eliminan silenciosamente registros antiguos con stock o referencias inconsistentes.

Después de migrar, revisa las citas antiguas sin paciente asociado antes de asignarlas:

```sql
select id, mascota, dueno, fecha from public.citas where paciente_id is null;
```

## Verificación

Los listados y reportes incluyen filtros por día, semana (lunes a domingo), mes y año, rango personalizado y todas las fechas. El dashboard, el calendario y la historia clínica usan los mismos criterios. Los rangos usan la fecha de Perú e incluyen completo el último día.

La zona de la clínica es `America/Lima` (UTC−5), independientemente de la zona configurada en el equipo. Las citas guardan el día y la hora de atención de Lima; las vacunas y nacimientos conservan su fecha sin convertirla a otro día. Las ventas y los documentos usan marcas de tiempo con zona (`timestamptz`): pueden almacenarse en UTC y se muestran en Lima. Las ventas y sus tickets muestran también la hora. El historial ordena las citas por su fecha y hora reales, y los filtros de hoy se actualizan al llegar la medianoche peruana o al volver a una pestaña suspendida.

En pacientes e inventario se filtra por fecha de registro; el stock siempre corresponde a las existencias actuales. Los reportes aplican el período a sus indicadores y gráficos. El margen bruto descuenta el costo de los productos vendidos y no equivale a utilidad neta. Las ventas también se pueden filtrar por método de pago, las citas por estado, los pacientes por especie y el inventario por categoría y stock.

Estos filtros usan las columnas existentes y no requieren otra migración.

Las ediciones de pacientes, inventario y citas comparan el registro original antes de guardar. Si otra ventana lo cambió, se conserva el cambio más reciente y se pide volver a abrir el formulario. Las confirmaciones bloquean clics repetidos durante el guardado. Los documentos clínicos largos se dividen en páginas sin cortar el tratamiento.

```powershell
npm run lint
npm run typecheck
npm test
npm run test:e2e
npm run build
```

`npm test` ejecuta pruebas de fechas, autorización y archivos. Cuando están disponibles los scripts privados de `supabase/`, también verifica la migración/transacción en PostgreSQL local mediante PGlite. En una copia descargada de GitHub, esa suite se omite con un mensaje explícito hasta que el administrador proporcione los scripts. No conecta con producción.

`npm run test:e2e` levanta un Supabase simulado en el puerto 54329 y Next.js en el 3100, con registros ficticios. Comprueba login, permisos, identidad del paciente, hora de citas, errores de inventario, ventas con respuesta perdida, PDF privados y navegación móvil. No usa los datos reales.

Las pruebas de horario simulan navegadores en UTC, Tokio y Los Ángeles: comprueban consultas nocturnas, vacunas, calendario, ventas antes y después de medianoche y el cambio automático del día en Lima. Las pruebas de PostgreSQL verifican los tipos de fecha y los límites del día peruano en el esquema local.

La revisión del buscador comprueba respuestas tardías, búsquedas sin coincidencias, selección con ratón y teclado y cierre con Escape sin perder el formulario. Los recordatorios incluyen protección contra envíos repetidos y distinguen un fallo al guardar de un fallo al refrescar un registro ya guardado.

Playwright necesita Chromium: `npx playwright install chromium`. Para usar un Chromium existente, configura `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` con la ruta de su ejecutable.

La compilación descarga las fuentes Geist desde Google Fonts y necesita acceso a esa dirección. Los tests de navegador usan sus propias variables de entorno, sin modificar `.env.local`.

## Estado de la instalación real

Guardar las variables de entorno y pasar las pruebas locales no aplica cambios a Supabase. Antes de considerar terminada la instalación, verifica la migración en el proyecto real, la cuenta autorizada y un inicio de sesión real. Confirma que una petición anónima ya no puede leer pacientes, citas, inventario ni ventas.
