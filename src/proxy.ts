import { getSupabaseConfig } from '@/lib/supabase-config';
import { createServerClient } from '@supabase/ssr';
import { NextResponse,type NextRequest } from 'next/server';

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  try {
    const { url, key } = getSupabaseConfig();
    const supabase = createServerClient(url, key, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(cookiesToSet) {
          for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
        },
      },
    });
    const { data, error } = await supabase.auth.getUser();
    const { data: staff, error: staffError } = data.user && !error
      ? await supabase.from('clinic_staff').select('enabled').eq('user_id', data.user.id).eq('enabled', true).maybeSingle()
      : { data: null, error: null };
    if (error || !data.user || data.user.is_anonymous || staffError || !staff) {
      const redirect = NextResponse.redirect(new URL('/', request.url));
      for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
      redirect.headers.set('Cache-Control', 'private, no-store');
      return redirect;
    }
  } catch {
    return NextResponse.redirect(new URL('/', request.url));
  }
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

export const config = { matcher: ['/dashboard/:path*'] };
