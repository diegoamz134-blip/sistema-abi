'use server';

import { createSupabaseServerClient } from '@/lib/supabase-server';
import type { UserAttributes } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

export async function signIn(formData: FormData) {
  try {
    const email = String(formData.get('email') ?? '').trim();
    const password = String(formData.get('password') ?? '');
    if (!email || !password) return { success: false, error: 'Ingresa correo y contraseña.' };
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return { success: false, error: error.message === 'Invalid login credentials' ? 'Correo o contraseña incorrectos.' : error.message };
    const { data: staff, error: staffError } = await supabase.rpc('is_clinic_staff');
    if (staffError || !staff) {
      await supabase.auth.signOut({ scope: 'local' });
      return { success: false, error: 'Tu cuenta aún no está autorizada. Contacta al administrador de la clínica.' };
    }
    const cookieStore = await cookies();
    cookieStore.delete('insforge_access_token');
    cookieStore.delete('insforge_refresh_token');
    return { success: true };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'No se pudo conectar. Intenta nuevamente.' };
  }
}

export async function signOut() {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signOut({ scope: 'local' });
  if (error) throw new Error('No se pudo cerrar la sesión. Intenta nuevamente.');
  const cookieStore = await cookies();
  cookieStore.delete('insforge_access_token');
  cookieStore.delete('insforge_refresh_token');
  redirect('/');
}

export async function getUserProfile() {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getUser();
  return error ? null : data.user;
}

async function updateUser(attributes: UserAttributes) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: user, error: authError } = await supabase.auth.getUser();
    if (authError || !user.user || user.user.is_anonymous) return { error: 'No autenticado' };
    const { data: staff, error: staffError } = await supabase.rpc('is_clinic_staff');
    if (staffError || !staff) return { error: 'No autorizado' };
    const { data, error } = await supabase.auth.updateUser(attributes);
    return error ? { error: error.message } : { success: true, data };
  } catch {
    return { error: 'No se pudo actualizar el perfil. Intenta nuevamente.' };
  }
}

export async function updateProfileInfo(nombre_clinica: string) {
  if (!nombre_clinica.trim() || nombre_clinica.length > 120) return { error: 'Ingresa un nombre válido.' };
  return updateUser({ data: { nombre_clinica: nombre_clinica.trim() } });
}

export async function updateProfileFoto(foto_perfil: string) {
  if (!foto_perfil.startsWith('https://')) return { error: 'La foto debe tener una dirección HTTPS válida.' };
  return updateUser({ data: { foto_perfil } });
}

export async function updateUserPassword(password: string) {
  if (password.length < 8) return { error: 'Usa una contraseña de al menos 8 caracteres.' };
  return updateUser({ password });
}
