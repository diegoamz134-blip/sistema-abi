"use client";

import NextImage from "next/image";
import { signOut,updateProfileFoto } from "@/app/actions/auth";
import { supabase } from "@/lib/supabase";
import { Banknote,BarChart3,BookOpen,Calendar,Clock,LogOut,Menu,Package,PawPrint,Users,X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ReactNode,useEffect,useRef,useState } from "react";
import { Toaster,toast } from "sonner";

import { compressImage } from '@/lib/images';
import { resolveStorageUrl,storagePath,validateAttachment } from '@/lib/storage';
import { SWRConfig } from 'swr';
import { clinicTime } from '@/lib/dates';

export default function DashboardLayout({ children }: { children: ReactNode }) {
  const [menuPath, setMenuPath] = useState<string | null>(null);
  const [nombreDra, setNombreDra] = useState("Dra Exotic");
  const [greeting, setGreeting] = useState("¡Buenos días!");
  const [fotoPerfil, setFotoPerfil] = useState<string | null>(null);
  const [subiendoFoto, setSubiendoFoto] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pathname = usePathname();
  const menuAbierto = menuPath === pathname;
  const setMenuAbierto = (open: boolean) => setMenuPath(open ? pathname : null);
  const fotoOriginal = useRef<string | null>(null);

  useEffect(() => {
    const updateGreeting = () => {
      const hours = Number(clinicTime().slice(0, 2));
      setGreeting(hours >= 6 && hours < 12 ? '¡Buenos días!' : hours < 19 ? '¡Buenas tardes!' : '¡Buenas noches!');
    };
    const timer = setInterval(updateGreeting, 60_000);

    async function loadUser() {
      try {
        const { data: { user: profile }, error } = await supabase.auth.getUser();
        if (error) throw error;
        updateGreeting();
        if (profile?.user_metadata?.nombre_clinica) setNombreDra(profile.user_metadata.nombre_clinica);
        if (profile?.user_metadata?.foto_perfil) {
          fotoOriginal.current = profile.user_metadata.foto_perfil;
          setFotoPerfil(await resolveStorageUrl(profile.user_metadata.foto_perfil));
        }
      } catch (e) { console.error("Error cargando perfil", e); }
    }
    void loadUser();
    return () => clearInterval(timer);
  }, []);

  const iniciales = nombreDra ? nombreDra.split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase() : 'DR';

  const comprimirImagen = (file: File) => compressImage(file, 400);

  const handleFotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file || subiendoFoto) return;
    setSubiendoFoto(true);
    let newPath: string | undefined;
    let saved = false;
    try {
      validateAttachment(file);
      if (!file.type.startsWith('image/')) throw new Error('Selecciona una imagen.');
      const compressed = await comprimirImagen(file);
      newPath = 'avatar_' + crypto.randomUUID() + '.jpg';
      const { error } = await supabase.storage.from('fotos').upload(newPath, compressed);
      if (error) throw error;
      const publicUrl = supabase.storage.from('fotos').getPublicUrl(newPath).data.publicUrl;
      const result = await updateProfileFoto(publicUrl);
      if (result.error) throw new Error(result.error);
      saved = true;
      const old = fotoOriginal.current ? storagePath(fotoOriginal.current) : null;
      fotoOriginal.current = publicUrl; setFotoPerfil(publicUrl);
      toast.success('Foto actualizada');
      if (old) await supabase.storage.from(old.bucket).remove([old.path]);
    } catch (error) {
      if (newPath && !saved) await supabase.storage.from('fotos').remove([newPath]);
      toast.error(error instanceof Error ? error.message : 'No se pudo actualizar la foto.');
    } finally { setSubiendoFoto(false); e.target.value = ''; }
  };

  return (
    <SWRConfig value={{ onError: () => toast.error('No se pudieron cargar los datos. Revisa la conexión e intenta nuevamente.', { id: 'data-error' }), shouldRetryOnError: false }}>
    <div className="min-h-screen bg-[var(--background)] flex font-sans relative text-[var(--foreground)] w-full max-w-full overflow-x-hidden">
      {/* Overlay móvil */}
      {menuAbierto && (
        <div
          className="fixed inset-0 bg-black/10 backdrop-blur-sm z-[150] md:hidden"
          onClick={() => setMenuAbierto(false)}
        />
      )}

      {/* ─── SIDEBAR FLOTANTE ─── */}
      <aside className={`
        fixed z-[200] h-[calc(100vh-2rem)] my-4 ml-4
        w-[264px] flex flex-col
        bg-white
        rounded-2xl shadow-[0_8px_30px_rgba(0,0,0,0.04)]
        border border-[var(--color-border)]
        transition-transform duration-300 ease-in-out
        ${menuAbierto ? 'translate-x-0' : '-translate-x-[110%] md:translate-x-0'}
      `}>
        {/* Botón cerrar (móvil) */}
        <button onClick={() => setMenuAbierto(false)} className="absolute top-3 right-3 md:hidden text-[var(--color-muted)] hover:bg-[var(--color-neutral-soft)] p-1.5 rounded-lg">
          <X size={18} />
        </button>

        {/* ── Perfil / Logo ── */}
        <div className="pt-7 pb-5 px-5 flex flex-col items-center border-b border-[var(--color-border)]/50">
          <div className="w-full mb-2">
            <NextImage loading="eager" width={1577} height={997} sizes="224px" src="/icons/logo-alvarez-exotico.png" alt="Veterinaria Alvarez Exótico" className="w-full h-auto object-contain" />
          </div>

          <div className="flex items-center gap-2 mt-2 bg-[var(--color-accent-light)] px-3 py-1.5 rounded-full border border-[var(--color-border)] shadow-sm">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[var(--color-sage)] opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-[var(--color-sage)]"></span>
            </span>
            <span className="text-[11px] text-[var(--color-ink)] font-bold uppercase tracking-[0.1em]">Administrador</span>
          </div>
        </div>

        {/* ── Navegación ── */}
        <nav className="flex-1 px-4 py-6 space-y-1 overflow-y-auto">
          <MenuLink href="/dashboard"            icon={<PawPrint size={18} strokeWidth={2} />} text="Dashboard" />
          <MenuLink href="/dashboard/calendario" icon={<Calendar  size={18} strokeWidth={2} />} text="Calendario" />
          <MenuLink href="/dashboard/citas"      icon={<Clock     size={18} strokeWidth={2} />} text="Lista de Citas" />
          <MenuLink href="/dashboard/pacientes"  icon={<Users     size={18} strokeWidth={2} />} text="Pacientes" />
          <MenuLink href="/dashboard/ventas"     icon={<Banknote  size={18} strokeWidth={2} />} text="Punto de Venta" />
          <MenuLink href="/dashboard/inventario" icon={<Package   size={18} strokeWidth={2} />} text="Inventario" />
          <MenuLink href="/dashboard/reportes"   icon={<BarChart3 size={18} strokeWidth={2} />} text="Reportes" />
        </nav>

        {/* ── Manual + Cerrar sesión ── */}
        <div className="px-4 pb-6 pt-4 space-y-1">
          <MenuLink href="/dashboard/manual" icon={<BookOpen size={18} strokeWidth={2} />} text="Manual de Uso" />
          <button
            onClick={async () => { try { await signOut(); } catch (error) { if (error instanceof Error && error.message.includes('NEXT_REDIRECT')) throw error; toast.error('No se pudo cerrar la sesión. Intenta nuevamente.'); } }}
            className="flex items-center gap-3 text-[var(--color-muted)] text-[14px] font-medium px-4 py-3 rounded-xl hover:bg-[var(--color-danger-soft)] hover:text-[var(--color-danger)] transition-colors w-full group cursor-pointer"
          >
            <LogOut size={18} strokeWidth={2} className="group-hover:text-[var(--color-danger)] transition-colors shrink-0" />
            <span>Cerrar Sesión</span>
          </button>
        </div>
      </aside>

      {/* ─── CONTENIDO PRINCIPAL ─── */}
      <div className="flex-1 flex flex-col min-h-screen md:pl-[296px] w-full max-w-full overflow-x-hidden min-w-0">

        {/* Header flotante */}
        <div className="sticky top-0 z-20 px-4 pt-4 pb-2 pointer-events-none">
          <header className="pointer-events-auto h-[68px] bg-white/80 backdrop-blur-md rounded-2xl flex items-center px-6 shadow-[0_2px_20px_rgba(0,0,0,0.02)] border border-white/50">
            <button
              onClick={() => setMenuAbierto(true)}
              className="mr-4 text-[var(--color-ink)] p-2 bg-[var(--color-cream)] rounded-xl border border-[var(--color-border)] md:hidden hover:bg-[var(--color-neutral-soft)] transition-colors"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div>
              <h1 className="text-[18px] md:text-[20px] font-medium text-[var(--color-ink)] tracking-tight">Centro de Control</h1>
              <p className="text-[12px] text-[var(--color-primary)] font-medium mt-0.5">{greeting}<span className="hidden sm:inline text-[var(--color-muted)]"> · Perú (UTC−5)</span></p>
            </div>

            <div className="ml-auto flex items-center gap-4">
              <input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/webp" onChange={handleFotoChange} className="hidden" />
              <button type="button" disabled={subiendoFoto} title="Cambiar foto de perfil" aria-label="Cambiar foto de perfil" onClick={() => fileInputRef.current?.click()} className="w-10 h-10 rounded-full overflow-hidden bg-gradient-to-br from-[var(--color-primary)] to-[var(--color-primary-hover)] flex items-center justify-center text-white font-medium text-[14px] shadow-sm border-2 border-white ring-2 ring-[var(--color-border)]">
                {fotoPerfil
                  ? <NextImage unoptimized width={400} height={400} src={fotoPerfil} alt="Avatar" className="w-full h-full object-cover" />
                  : iniciales[0]
                }
              </button>
            </div>
          </header>
        </div>

        <main className="flex-1 overflow-y-auto overflow-x-hidden p-4 md:p-8 lg:px-10 pt-4 pb-12 w-full min-w-0">
          {children}
        </main>
      </div>

      <Toaster position="top-right" richColors expand={false} className="font-sans" />
    </div>
    </SWRConfig>
  );
}

function MenuLink({ icon, text, href = "#" }: { icon: ReactNode, text: string, href?: string }) {
  const pathname = usePathname();
  const active = pathname === href || (href !== "/dashboard" && pathname?.startsWith(href));

  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      className={`flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-300 text-[14px] font-medium
        ${active
          ? 'bg-[var(--color-primary)] text-white shadow-sm'
          : 'text-[var(--color-muted)] hover:bg-[var(--color-cream)] hover:text-[var(--color-ink)]'
        }`}
    >
      <span className="shrink-0">{icon}</span>
      <span>{text}</span>
    </Link>
  );
}
