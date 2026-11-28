import { supabase } from './supabase';

interface QueryOptions {
  select?: string;
  count?: 'exact';
  eq?: [string, string | number | boolean];
  gte?: [string, string];
  lte?: [string, string];
  lt?: [string, string];
  in?: [string, string[]];
  order?: [string, { ascending: boolean }];
}

function parseKey(key: string): { table: string; options: QueryOptions } {
  const separator = key.indexOf(':');
  const table = separator < 0 ? key : key.slice(0, separator);
  const options: QueryOptions = separator < 0 ? {} : JSON.parse(key.slice(separator + 1));
  if (!options || typeof options !== 'object') throw new Error('Consulta inválida.');
  return { table, options };
}

export async function fetchCount(key: string): Promise<number> {
  const { table, options } = parseKey(key);
  let query = supabase.from(table).select('id', { count: 'exact', head: true });
  if (options.eq) query = query.eq(...options.eq);
  if (options.gte) query = query.gte(...options.gte);
  if (options.lte) query = query.lte(...options.lte);
  if (options.lt) query = query.lt(...options.lt);
  if (options.in) query = query.in(...options.in);
  const { count, error } = await query;
  if (error) throw error;
  return count ?? 0;
}

export async function fetcher(key: string): Promise<unknown[]> {
  const { table, options } = parseKey(key);
  const rows: unknown[] = [];
  // Supabase caps each response. Keep reading so reports/search never silently truncate.
  for (;;) {
    let query = supabase.from(table).select(options.select || '*', { count: 'exact' });
    if (options.eq) query = query.eq(...options.eq);
    if (options.gte) query = query.gte(...options.gte);
    if (options.lte) query = query.lte(...options.lte);
    if (options.lt) query = query.lt(...options.lt);
    if (options.in) query = query.in(...options.in);
    if (options.order) query = query.order(...options.order);
    if (options.order?.[0] !== 'id') query = query.order('id');
    const { data, count, error } = await query.range(rows.length, rows.length + 999);
    if (error) throw error;
    if (!data?.length) return rows;
    rows.push(...data);
    if (count !== null && rows.length >= count) return rows;
    if (count === null && data.length < 1000) return rows;
  }
}
