import type { VentaDetalle } from '@/types';
import { supabase } from './supabase';

export interface SaleInput {
  mascota: string; dueno: string; metodoPago: string;
  detalles: Omit<VentaDetalle, 'id' | 'venta_id'>[]; solicitudId: string;
}

export function restorePendingSale(value: unknown): SaleInput | null {
  if (!value || typeof value !== 'object') return null;
  const sale = value as Partial<SaleInput>;
  if (typeof sale.mascota !== 'string' || !sale.mascota.trim() || typeof sale.dueno !== 'string' || !sale.dueno.trim() || typeof sale.metodoPago !== 'string') return null;
  if (typeof sale.solicitudId !== 'string' || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(sale.solicitudId)) return null;
  if (!Array.isArray(sale.detalles) || !sale.detalles.length || sale.detalles.length > 100) return null;
  if (!sale.detalles.every(item => item && typeof item.concepto === 'string' && Number.isSafeInteger(item.cantidad) && item.cantidad > 0 && Number.isFinite(item.precio_unitario) && item.precio_unitario > 0 && Number.isFinite(item.subtotal))) return null;
  return sale as SaleInput;
}

export async function registerSale(input: SaleInput) {
  const { data, error } = await supabase.rpc('registrar_venta', {
    p_mascota: input.mascota.trim(), p_dueno: input.dueno.trim(),
    p_metodo_pago: input.metodoPago, p_solicitud_id: input.solicitudId,
    p_detalles: input.detalles.map(item => ({
      concepto: item.concepto, articulo_id: item.articulo_id || null,
      cantidad: item.cantidad, precio_unitario: item.precio_unitario,
    })),
  });
  if (error) throw error;
  if (!data) throw new Error('No se confirmó la venta. Reintenta para verificarla.');
  return data as string;
}
