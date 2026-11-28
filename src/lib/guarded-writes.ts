import type { ArticuloInventario, Cita, Paciente } from '@/types';
import { supabase } from './supabase';

export class WriteConflictError extends Error {
  readonly code = 'PGRST116';
  constructor() { super('El registro cambió en otra ventana. Cierra este formulario y vuelve a abrirlo antes de guardar.'); }
}

function checkError(error: { code?: string; message: string } | null) {
  if (error?.code === 'PGRST116') throw new WriteConflictError();
  if (error) throw error;
}

export async function saveInventoryArticle(original: ArticuloInventario, changes: Partial<ArticuloInventario>) {
  let query = supabase.from('inventario').update(changes).eq('id', original.id);
  // The comparison and write run in one PostgreSQL UPDATE, including the stock check.
  for (const field of ['nombre', 'categoria', 'cantidad', 'unidad_medida', 'precio_compra', 'precio_venta', 'stock_minimo'] as const) {
    const value = original[field];
    query = value == null ? query.is(field, null) : query.eq(field, value);
  }
  const { error } = await query.select('id').single();
  checkError(error);
}

export async function saveAppointment(original: Cita, changes: Partial<Cita>) {
  let query = supabase.from('citas').update(changes).eq('id', original.id);
  for (const field of ['estado', 'fecha', 'hora', 'paciente_id', 'mascota', 'dueno', 'tipo', 'telefono', 'direccion', 'notas', 'diagnostico', 'tratamiento', 'observaciones', 'recomendaciones'] as const) {
    const value = original[field];
    query = value == null ? query.is(field, null) : query.eq(field, value);
  }
  const { error } = await query.select('id').single();
  checkError(error);
}

export async function savePatient(original: Paciente, changes: Partial<Paciente>) {
  let query = supabase.from('pacientes').update(changes).eq('id', original.id);
  for (const field of ['nombre', 'dueno', 'especie', 'raza', 'telefono', 'direccion', 'numero_historial', 'foto_url', 'fecha_nacimiento', 'peso', 'nombre_cientifico', 'tiempo_tenencia', 'dieta', 'habitat'] as const) {
    const value = original[field];
    query = value == null ? query.is(field, null) : query.eq(field, value);
  }
  const { error } = await query.select('id').single();
  checkError(error);
}
