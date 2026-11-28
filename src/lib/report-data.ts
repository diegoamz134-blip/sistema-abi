import { fetcher } from './fetchers';
import type { VentaDetalle } from '@/types';

export async function saleDetailsFor(ids: string[]): Promise<VentaDetalle[]> {
  const results: VentaDetalle[] = [];
  // Bound URL length and concurrency while respecting Supabase's response row limit.
  for (let offset = 0; offset < ids.length; offset += 400) {
    const batches = [];
    for (let start = offset; start < Math.min(offset + 400, ids.length); start += 100) {
      batches.push(fetcher(`venta_detalles:${JSON.stringify({ in: ['venta_id', ids.slice(start, start + 100)] })}`));
    }
    results.push(...(await Promise.all(batches)).flat() as VentaDetalle[]);
  }
  return results;
}
