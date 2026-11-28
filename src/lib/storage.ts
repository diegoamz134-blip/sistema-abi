import type { ArchivoAdjunto } from '@/types';
import { supabase } from './supabase';

export const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ALLOWED_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];

export function validateAttachment(file: Pick<File, 'size' | 'type'>) {
  if (!ALLOWED_TYPES.includes(file.type)) throw new Error('Usa un PDF o una imagen JPG, PNG o WebP.');
  if (!file.size || file.size > MAX_FILE_SIZE) throw new Error('El archivo debe pesar entre 1 byte y 10 MB.');
}

export function storagePath(value: string): { bucket: string; path: string } | null {
  if (!value) return null;
  try {
    const safePath = (path: string) => !path.split('/').some(part => !part || part === '.' || part === '..') && !/[\\\u0000-\u001f]/.test(path);
    if (!/^https?:\/\//i.test(value)) {
      const path = value.replace(/^historial\//, '');
      return safePath(path) ? { bucket: 'historial', path } : null;
    }
    const url = new URL(value);
    const configuredUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (!configuredUrl || url.origin !== new URL(configuredUrl).origin) return null;
    const match = /^\/storage\/v1\/object\/(?:public|sign)\/(historial|fotos)\/(.+)$/.exec(url.pathname);
    if (!match) return null;
    const path = decodeURIComponent(match[2]);
    return safePath(path) ? { bucket: match[1], path } : null;
  } catch { return null; }
}

export async function resolveStorageUrl(value: string): Promise<string> {
  const stored = storagePath(value);
  if (!stored) {
    if (!value.startsWith('https://')) throw new Error('Dirección de archivo inválida.');
    return value;
  }
  if (stored.bucket === 'fotos') return supabase.storage.from('fotos').getPublicUrl(stored.path).data.publicUrl;
  const { data, error } = await supabase.storage.from(stored.bucket).createSignedUrl(stored.path, 60 * 60);
  if (error) throw error;
  return data.signedUrl;
}

export async function resolveAttachments(files: ArchivoAdjunto[] = []): Promise<ArchivoAdjunto[]> {
  return Promise.all(files.map(async file => ({
    ...file, key: file.key || storagePath(file.url)?.path,
    // One missing document must not prevent reading the rest of the medical record.
    url: await resolveStorageUrl(file.key || file.url).catch(() => ''),
  })));
}

export async function uploadAttachment(file: File, folder: string): Promise<ArchivoAdjunto> {
  validateAttachment(file);
  const extension = file.type === 'application/pdf' ? 'pdf' : file.type.split('/')[1];
  const path = `${folder}/${crypto.randomUUID()}.${extension}`;
  const { error } = await supabase.storage.from('historial').upload(path, file, { contentType: file.type });
  if (error) throw error;
  return { url: path, key: path, nombre: file.name, tipo: file.type };
}

export async function removeAttachments(files: ArchivoAdjunto[]) {
  const paths = files.map(file => file.key).filter((key): key is string => Boolean(key));
  if (!paths.length) return;
  const { error } = await supabase.storage.from('historial').remove(paths);
  if (error) throw error;
}
