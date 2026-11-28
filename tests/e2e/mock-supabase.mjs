import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';

// This server contains synthetic records and runs only under Playwright.
const p1 = '30000000-0000-0000-0000-000000000001';
const p2 = '30000000-0000-0000-0000-000000000002';
const product = '20000000-0000-0000-0000-000000000001';
const user = { id: '10000000-0000-0000-0000-000000000001', aud: 'authenticated', role: 'authenticated', email: 'review@example.com', app_metadata: {}, user_metadata: { nombre_clinica: 'Clínica de prueba' }, created_at: new Date().toISOString() };
const expires = Math.floor(Date.now() / 1000) + 3600;
const token = Buffer.from('{"alg":"HS256"}').toString('base64url') + '.' + Buffer.from(JSON.stringify({ sub: user.id, role: 'authenticated', exp: expires })).toString('base64url') + '.review';
const session = { access_token: token, refresh_token: 'review-refresh', expires_in: 3600, expires_at: expires, token_type: 'bearer', user };
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date());
let tables;
function reset() {
  tables = {
    pacientes: [
      { id: p1, numero_historial: 'HE-1', nombre: 'Luna', dueno: 'Ana', especie: 'Perro', telefono: '', created_at: new Date().toISOString() },
      { id: p2, numero_historial: 'HE-2', nombre: 'Luna', dueno: 'Ana María', especie: 'Gato', telefono: '', created_at: new Date().toISOString() },
    ],
    citas: [
      { id: randomUUID(), paciente_id: p1, mascota: 'Luna', dueno: 'Ana', fecha: today, hora: '03:30 PM', tipo: 'Consulta Ana', estado: 'Pendiente', activa: true, archivos: [] },
      { id: randomUUID(), paciente_id: p1, mascota: 'Luna', dueno: 'Ana', fecha: today, hora: '10:00 AM', tipo: 'Consulta propia', estado: 'Completada', activa: true, archivos: [] },
      { id: randomUUID(), paciente_id: p2, mascota: 'Luna', dueno: 'Ana María', fecha: today, hora: '09:00 AM', tipo: 'Consulta ajena', estado: 'Completada', activa: true, archivos: [] },
    ],
    inventario: [{ id: product, nombre: 'Producto de prueba', categoria: 'Medicamento', cantidad: 10, stock_minimo: 2, unidad_medida: 'Unidad', precio_compra: 3, precio_venta: 5, created_at: new Date().toISOString() }],
    ventas: [], venta_detalles: [], vacunas: [], historial_clinico: [], recordatorios: [],
  };
}
reset();
createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,HEAD,POST,PUT,PATCH,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'authorization,apikey,content-type,x-client-info,x-supabase-api-version,prefer,range,range-unit,accept-profile,content-profile,x-upsert,cache-control');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Range');
  const send = (data, status = 200) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(req.method === 'HEAD' ? undefined : JSON.stringify(data)); };
  if (req.method === 'OPTIONS') return send({});
  const url = new URL(req.url, 'http://127.0.0.1:54329');
  let text = ''; for await (const chunk of req) text += chunk;
  const body = text && req.headers['content-type']?.includes('application/json') ? JSON.parse(text) : {};
  if (url.pathname === '/__reset') { reset(); return send({ ok: true }); }
  if (url.pathname === '/__seed' && req.method === 'POST') { for (const [table, rows] of Object.entries(body)) if (tables[table]) tables[table].push(...rows); return send({ ok: true }); }
  if (url.pathname === '/__update' && req.method === 'POST') { const row = tables[body.table]?.find(item => item.id === body.id); if (row) Object.assign(row, body.changes); return send({ ok: Boolean(row) }); }
  if (url.pathname === '/__state') return send(tables);
  if (url.pathname === '/auth/v1/token') {
    if (body.grant_type === 'refresh_token' || url.searchParams.get('grant_type') === 'refresh_token' || (body.email === 'review@example.com' && body.password === 'Review123!')) return send(session);
    return send({ message: 'Invalid login credentials', code: 'invalid_credentials' }, 400);
  }
  if (url.pathname === '/auth/v1/user') return req.headers.authorization === 'Bearer ' + token ? send(user) : send({ message: 'Invalid JWT' }, 401);
  if (url.pathname === '/auth/v1/logout') { res.writeHead(204); return res.end(); }
  if (url.pathname.startsWith('/storage/v1/object/sign/historial/') && req.method === 'GET') { res.writeHead(200, { 'Content-Type': 'application/pdf' }); return res.end('%PDF-1.4\n%%EOF'); }
  if (req.headers.authorization !== 'Bearer ' + token) return send({ message: 'No autenticado' }, 401);
  if (url.pathname.startsWith('/storage/v1/object/sign/historial/')) return send({ signedURL: url.pathname.replace('/storage/v1', '') + '?token=review' });
  if (url.pathname.startsWith('/storage/v1/object/historial/')) return send({ Key: url.pathname.replace('/storage/v1/object/', ''), Id: randomUUID() });
  if (url.pathname === '/rest/v1/clinic_staff') return send({ enabled: true });
  if (url.pathname === '/rest/v1/rpc/is_clinic_staff') return send(true);
  if (url.pathname === '/rest/v1/rpc/registrar_venta') {
    const existing = tables.ventas.find(v => v.solicitud_id === body.p_solicitud_id);
    if (existing) return send(existing.id);
    const id = randomUUID(); let total = 0;
    for (const d of body.p_detalles) {
      const item = tables.inventario.find(p => p.id === d.articulo_id);
      if (item && d.cantidad > item.cantidad) return send({ message: 'Stock insuficiente', code: 'P0001' }, 400);
      if (item) item.cantidad -= d.cantidad;
      const price = item?.precio_venta ?? d.precio_unitario;
      total += price * d.cantidad;
      tables.venta_detalles.push({ ...d, id: randomUUID(), venta_id: id, precio_unitario: price, subtotal: price * d.cantidad });
    }
    tables.ventas.push({ id, mascota: body.p_mascota, dueno: body.p_dueno, total, metodo_pago: body.p_metodo_pago, fecha: new Date().toISOString(), solicitud_id: body.p_solicitud_id });
    return send(id);
  }
  const table = url.pathname.split('/').at(-1);
  if (!tables[table]) return send({ message: 'Not found' }, 404);
  let rows = tables[table].filter(row => [...url.searchParams].every(([field, filter]) => {
    if (filter.startsWith('eq.')) return String(row[field]) === filter.slice(3);
    if (filter === 'is.null') return row[field] == null;
    if (filter.startsWith('in.(')) return filter.slice(4, -1).split(',').includes(String(row[field]));
    if (filter.startsWith('gte.') || filter.startsWith('lte.') || filter.startsWith('lt.')) {
      const target = filter.slice(filter.indexOf('.') + 1);
      const timestamp = target.includes('T');
      const actual = timestamp ? Date.parse(row[field]) : String(row[field]);
      const expected = timestamp ? Date.parse(target) : target;
      return filter.startsWith('gte.') ? actual >= expected : filter.startsWith('lte.') ? actual <= expected : actual < expected;
    }
    return true;
  }));
  if (req.method === 'POST') {
    const additions = Array.isArray(body) ? body : [body];
    if (additions.some(row => row.nombre === 'RECHAZAR')) return send({ message: 'permission denied', code: '42501' }, 403);
    rows = additions.map(row => ({ id: randomUUID(), created_at: new Date().toISOString(), ...row }));
    tables[table].push(...rows);
  } else if (req.method === 'PATCH') rows.forEach(row => Object.assign(row, body));
  else if (req.method === 'DELETE') tables[table] = tables[table].filter(row => !rows.includes(row));
  const count = rows.length;
  const offset = Number(url.searchParams.get('offset') || 0), limit = Number(url.searchParams.get('limit') || rows.length);
  rows = rows.slice(offset, offset + limit);
  res.setHeader('Content-Range', rows.length ? `${offset}-${offset + rows.length - 1}/${count}` : `*/${count}`);
  if (String(req.headers.accept).includes('vnd.pgrst.object')) return rows.length === 1 ? send(rows[0]) : send({ code: 'PGRST116', message: 'Expected exactly one row' }, 406);
  send(rows);
}).listen(54329, '127.0.0.1');
