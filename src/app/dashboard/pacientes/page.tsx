"use client";

import DateFilter from '@/components/DateFilter';
import { useDateFilter } from '@/lib/use-date-filter';
import { dateBounds, type DateRange } from '@/lib/date-filters';
import DataError from '@/components/DataError';
import NextImage from "next/image";
import ConfirmDialog from "@/components/ConfirmDialog";
import EmptyState from "@/components/EmptyState";
import MedicalRecordModal from "@/components/MedicalRecordModal";
import ModalBase from "@/components/ModalBase";
import Pagination from "@/components/Pagination";
import SearchInput from "@/components/SearchInput";
import Skeleton from "@/components/Skeleton";
import { clinicDate,clinicTime } from '@/lib/dates';
import { ageParts, birthDateFromAge, convertWeight, formatPetAge, formatPetWeight, weightInKilograms, type WeightUnit } from '@/lib/pet-measurements';
import { compressImage } from '@/lib/images';
import { resolveStorageUrl,validateAttachment } from '@/lib/storage';
import { supabase } from "@/lib/supabase";
import { savePatient, WriteConflictError } from '@/lib/guarded-writes';
import type { EspecieAnimal,Paciente } from "@/types";
import { motion } from "framer-motion";
import {
Activity,
AlertTriangle,
Apple,
Camera,
ChevronRight,
Dna,
FileText,
Home,
Info,
Loader2,
PawPrint,
Pencil,
Phone,
Plus,
SearchX,
Stethoscope,
Trash2,
User as UserIcon,
Zap
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import useSWR from "swr";


export default function PacientesPage() {
  const dateFilter = useDateFilter();
  const [especieFiltro, setEspecieFiltro] = useState('');
  const [busqueda, setBusqueda] = useState("");
  const [paginaActual, setPaginaActual] = useState(1);
  const POR_PAGINA = 8;

  // Modales
  const [mostrarModalForm, setMostrarModalForm] = useState(false);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [original, setOriginal] = useState<Paciente | null>(null);
  const [pacienteAEliminar, setPacienteAEliminar] = useState<Paciente | null>(null);
  
  // Modal de Historial
  const [verHistorialPaciente, setVerHistorialPaciente] = useState<Paciente | null>(null);


  // Formulario
  const [nombre, setNombre] = useState("");
  const [especie, setEspecie] = useState<EspecieAnimal>("Perro");
  const [raza, setRaza] = useState("");
  const [dueno, setDueno] = useState("");
  const [telefono, setTelefono] = useState("");
  const [direccion, setDireccion] = useState("");
  const [historia, setHistoria] = useState("");

  // Campos Exóticos
  const [nombreCientifico, setNombreCientifico] = useState("");
  const [tiempoTenencia, setTiempoTenencia] = useState("");
  const [dieta, setDieta] = useState("");
  const [habitat, setHabitat] = useState("");

  // Foto de mascota
  const [fotoUrl, setFotoUrl] = useState("");
  const [fotoPreview, setFotoPreview] = useState<string | null>(null);
  const [subiendoFoto, setSubiendoFoto] = useState(false);

  // Edad y peso
  const [edadAnios, setEdadAnios] = useState("");
  const [edadMeses, setEdadMeses] = useState("");
  const [fechaNacimientoOriginal, setFechaNacimientoOriginal] = useState<string | null>(null);
  const [edadOriginal, setEdadOriginal] = useState("");
  const [peso, setPeso] = useState<number | "">("");
  const [unidadPeso, setUnidadPeso] = useState<WeightUnit>('kg');

  const [enviando, setEnviando] = useState(false);

  // Walk-in (consulta sin cita)
  const [pacienteWalkIn, setPacienteWalkIn] = useState<Paciente | null>(null);
  const [tipoConsultaWalkIn, setTipoConsultaWalkIn] = useState("");
  const [notasWalkIn, setNotasWalkIn] = useState("");
  const [diagnosticoWalkIn, setDiagnosticoWalkIn] = useState("");
  const [tratamientoWalkIn, setTratamientoWalkIn] = useState("");
  const [observacionesWalkIn, setObservacionesWalkIn] = useState("");
  const [recomendacionesWalkIn, setRecomendacionesWalkIn] = useState("");
  const [iniciandoConsulta, setIniciandoConsulta] = useState(false);

  const { error: pageError, data: page, isLoading: cargando, mutate: cargarPacientes } = useSWR(
    dateFilter.range ? ['pacientes-page', busqueda, paginaActual, dateFilter.range, especieFiltro] : null,
    async ([, search, currentPage, range, species]: [string, string, number, DateRange, string]) => {
      let query = supabase.from('pacientes').select('*', { count: 'exact' });
      const bounds = dateBounds(range, 'created_at', true);
      if (bounds.gte) query = query.gte(bounds.gte[0], bounds.gte[1]);
      if (bounds.lt) query = query.lt(bounds.lt[0], bounds.lt[1]);
      if (bounds.lte) query = query.lte(bounds.lte[0], bounds.lte[1]);
      if (species) query = query.eq('especie', species);
      const term = search.trim().replace(/[%_(),"\\]/g, ' ').slice(0, 100);
      if (term) query = query.or('nombre.ilike.%' + term + '%,dueno.ilike.%' + term + '%,numero_historial.ilike.%' + term + '%');
      query = query.order('created_at', { ascending: false }).order('id');
      let { data, count, error } = await query.range((currentPage - 1) * POR_PAGINA, currentPage * POR_PAGINA - 1);
      const actualPage = Math.min(currentPage, Math.max(1, Math.ceil((count ?? 0) / POR_PAGINA)));
      if (!error && actualPage !== currentPage) ({ data, count, error } = await query.range((actualPage - 1) * POR_PAGINA, actualPage * POR_PAGINA - 1));
      if (error) throw error;
      const rows = await Promise.all((data as Paciente[]).map(async patient => ({ ...patient, foto_preview_url: patient.foto_url ? await resolveStorageUrl(patient.foto_url).catch(() => undefined) : undefined })));
      return { rows, count: count ?? 0, actualPage };
    }
  );
  const pacientes = page?.rows ?? [];
  const totalPacientes = page?.count ?? 0;

  // Comprimir imagen antes de subir
  const comprimirImagen = (file: File) => compressImage(file, 400);

  const handleFotoMascota = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return;
    setSubiendoFoto(true);
    try {
      validateAttachment(file);
      if (!file.type.startsWith('image/')) throw new Error('Selecciona una imagen.');
      const compressed = await comprimirImagen(file);
      const path = 'mascota_' + crypto.randomUUID() + '.jpg';
      const { error } = await supabase.storage.from('fotos').upload(path, compressed);
      if (error) throw error;
      setFotoPreview(null);
      setFotoUrl(supabase.storage.from('fotos').getPublicUrl(path).data.publicUrl);
    } catch { toast.error('No se pudo subir la foto. Usa una imagen JPG, PNG o WebP de hasta 10 MB.'); }
    finally { setSubiendoFoto(false); e.target.value = ''; }
  };

  const guardarPaciente = async (e: React.FormEvent) => {
    e.preventDefault();
    if (enviando || subiendoFoto) return;
    if (!nombre.trim() || !dueno.trim()) { toast.error('Revisa nombre y dueño.'); return; }
    let fechaNacimiento: string | null;
    let pesoKg: number | null;
    try {
      fechaNacimiento = `${edadAnios}:${edadMeses}` === edadOriginal ? fechaNacimientoOriginal : birthDateFromAge(edadAnios, edadMeses);
      pesoKg = weightInKilograms(peso, unidadPeso);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Revisa la edad y el peso.');
      return;
    }
    setEnviando(true);

    const datosPaciente: Partial<Paciente> = {
      nombre: nombre.trim(), especie, raza, dueno: dueno.trim(), telefono, direccion,
      numero_historial: historia.trim() || `HE-${crypto.randomUUID()}`,
      nombre_cientifico: nombreCientifico,
      tiempo_tenencia: tiempoTenencia,
      dieta,
      habitat,
      foto_url: fotoUrl || null,
      fecha_nacimiento: fechaNacimiento,
      peso: pesoKg,
    };

    const pacienteEditando = !!editandoId;

    try {
      if (pacienteEditando) {
        if (!original) throw new WriteConflictError();
        await savePatient(original, datosPaciente);
      } else {
        const { error } = await supabase.from('pacientes').insert([datosPaciente]);
        if (error) throw error;
      }
      toast.success(pacienteEditando ? 'Paciente actualizado' : 'Paciente registrado');
      limpiarFormulario(); setMostrarModalForm(false);
      await cargarPacientes().catch(() => toast.error('El paciente se guardó. Vuelve a cargar el listado.'));
    } catch (error) {
      toast.error(error instanceof WriteConflictError ? error.message : 'No se pudo guardar el paciente. Intenta nuevamente.');
      if (error instanceof WriteConflictError) await cargarPacientes().catch(() => toast.error('No se pudo actualizar el listado.'));
    } finally {
      setEnviando(false);
    }
  };

  const eliminarPaciente = async () => {
    if (!pacienteAEliminar) return;
    try {
      const { error } = await supabase.from("pacientes").delete().eq("id", pacienteAEliminar.id).select("id").single();
      if (!error) {
        cargarPacientes();
        toast.success("Paciente eliminado");
        setPacienteAEliminar(null); // Clear the patient to be deleted
      } else {
        toast.error("No se pudo eliminar. Un paciente con historia clínica debe conservarse.");
      }
    } catch  {
      toast.error("Error de conexión");
    }
  };

  const iniciarEdicion = (p: Paciente) => {
    setOriginal({ ...p });
    setEditandoId(p.id);
    setNombre(p.nombre);
    setEspecie(p.especie);
    setRaza(p.raza || "");
    setDueno(p.dueno);
    setTelefono(p.telefono);
    setDireccion(p.direccion || "");
    setHistoria(p.numero_historial);
    setNombreCientifico(p.nombre_cientifico || "");
    setTiempoTenencia(p.tiempo_tenencia || "");
    setDieta(p.dieta || "");
    setHabitat(p.habitat || "");
    setFotoUrl(p.foto_url || "");
    setFotoPreview(p.foto_preview_url ?? null);
    setFechaNacimientoOriginal(p.fecha_nacimiento ?? null);
    const age = p.fecha_nacimiento ? ageParts(p.fecha_nacimiento) : null;
    const years = age ? String(age.years) : '';
    const months = age ? String(age.months) : '';
    setEdadAnios(years); setEdadMeses(months); setEdadOriginal(`${years}:${months}`);
    const unit: WeightUnit = p.peso != null && p.peso < 1 ? 'g' : 'kg';
    setUnidadPeso(unit);
    setPeso(convertWeight(p.peso ?? '', 'kg', unit));
    setMostrarModalForm(true);
  };

  const limpiarFormulario = () => {
    setOriginal(null);
    setEditandoId(null);
    setNombre(""); setEspecie("Perro"); setRaza(""); setDueno(""); setTelefono(""); setDireccion(""); setHistoria("");
    setNombreCientifico(""); setTiempoTenencia(""); setDieta(""); setHabitat("");
    setFotoUrl(""); setFotoPreview(null);
    setEdadAnios(""); setEdadMeses(""); setPeso(""); setUnidadPeso('kg'); setFechaNacimientoOriginal(null); setEdadOriginal("");
  };

  const confirmarConsultaRapida = async () => {
    if (!pacienteWalkIn) return;
    setIniciandoConsulta(true);
    try {
      if (!tipoConsultaWalkIn.trim()) { toast.error("Indica el motivo de consulta."); return; }
      const ahora = new Date();
      const hora = clinicTime(ahora);
      const fecha = clinicDate(ahora);

      const { error } = await supabase.from("citas").insert([{
        paciente_id: pacienteWalkIn.id,
        mascota: pacienteWalkIn.nombre,
        dueno: pacienteWalkIn.dueno,
        telefono: pacienteWalkIn.telefono || '',
        direccion: pacienteWalkIn.direccion || '',
        fecha,
        hora,
        tipo: tipoConsultaWalkIn,
        notas: notasWalkIn || 'Paciente sin cita previa',
        diagnostico: diagnosticoWalkIn,
        tratamiento: tratamientoWalkIn,
        observaciones: observacionesWalkIn,
        recomendaciones: recomendacionesWalkIn,
        estado: 'Completada',
        activa: true,
      }]);

      if (error) throw error;

      toast.success("✅ Consulta guardada correctamente");
      const pacienteParaHistorial = pacienteWalkIn;
      setPacienteWalkIn(null);
      setNotasWalkIn("");
      setTipoConsultaWalkIn("");
      setDiagnosticoWalkIn("");
      setTratamientoWalkIn("");
      setObservacionesWalkIn("");
      setRecomendacionesWalkIn("");
      // Abrir la historia clínica directo
      setVerHistorialPaciente(pacienteParaHistorial);
    } catch  {
      toast.error("Error al iniciar la consulta");
    } finally {
      setIniciandoConsulta(false);
    }
  };

  const totalPaginas = Math.ceil(totalPacientes / POR_PAGINA);

  if (pageError) return <DataError />;

  return (
    <>
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8 }} className="max-w-7xl mx-auto space-y-8 pb-20">
        <div className="flex flex-col lg:flex-row lg:justify-between lg:items-end gap-6 mb-12">
          <div>
            <h2 className="text-[var(--color-ink)] font-light text-3xl tracking-wide flex items-center gap-3">Directorio de Pacientes</h2>
            <p className="text-[var(--color-muted)] font-light mt-2 text-[15px]">Gestiona las historias clínicas de todas las mascotas.</p>
          </div>
          <div className="flex flex-col md:flex-row items-center gap-5 w-full lg:w-auto">
            <SearchInput value={busqueda} onChange={setBusqueda} placeholder="Buscar por nombre, dueño o historial..." />
            <button onClick={() => { limpiarFormulario(); setMostrarModalForm(true); }} className="w-full md:w-auto bg-gradient-to-r from-[var(--color-primary)] to-[var(--color-primary-hover)] text-white px-8 h-[52px] rounded-full font-medium text-[15px] shadow-[0_8px_25px_rgba(31,78,107,0.2)] hover:scale-[1.02] flex items-center justify-center gap-2 transition-all">
              <Plus className="w-5 h-5" /> Nueva Mascota
            </button>
          </div>
        </div>

        <DateFilter filter={dateFilter} label="Fecha de registro del paciente" onChange={() => setPaginaActual(1)} />
        <label className="block text-sm">Especie <select aria-label="Filtrar especie" className="ml-2 border rounded-xl bg-white px-3 py-2" value={especieFiltro} onChange={event => { setEspecieFiltro(event.target.value); setPaginaActual(1); }}><option value="">Todas</option>{['Perro','Gato','Ave','Exótico'].map(species => <option key={species}>{species}</option>)}</select></label>
        {cargando ? (
           <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {[1,2,3,4,5,6].map(i => <Skeleton key={i} className="h-64 w-full" />)}
           </div>
        ) : pacientes.length === 0 ? (
           <EmptyState 
              title="No se encontraron pacientes" 
              description={busqueda ? "No hay resultados para tu búsqueda. Intenta con otros términos." : "Tu base de datos de pacientes está vacía. ¡Registra al primer paciente!"}
              icon={<SearchX className="w-12 h-12 text-[var(--color-primary)]/20" />}
           />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {pacientes.map((p) => (
              <motion.div layout key={p.id} initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="bg-white rounded-[2rem] border border-[var(--color-neutral-soft)] shadow-[0_4px_20px_rgba(0,0,0,0.015)] p-6 relative group hover:shadow-[0_12px_40px_rgba(0,0,0,0.04)] transition-all flex flex-col">
                <div className={`absolute top-4 right-4 py-1 px-3 rounded-full text-[10px] font-bold uppercase tracking-wider ${p.especie === 'Exótico' ? 'bg-[var(--color-warning-soft)] text-[var(--color-primary)]' : 'bg-[var(--color-accent-light)] text-[var(--color-primary)]'}`}>
                  {p.especie}
                </div>
                
                <div className="flex items-center gap-4 mb-6">
                    {/* Avatar con foto o inicial */}
                    <div className="relative shrink-0">
                      <div className="w-14 h-14 rounded-2xl overflow-hidden bg-[var(--color-cream)] flex items-center justify-center text-[var(--color-muted)] group-hover:ring-2 group-hover:ring-[var(--color-primary)]/30 transition-all">
                        {p.foto_url ? (
                          <NextImage unoptimized width={400} height={400} src={p.foto_preview_url || p.foto_url} alt={p.nombre} className="w-full h-full object-cover" />
                        ) : (
                          <span className="text-2xl font-bold text-[var(--color-primary)]/40">{p.nombre[0]?.toUpperCase()}</span>
                        )}
                      </div>
                    </div>
                   <div className="flex-1 min-w-0">
                      <h4 className="text-[var(--color-ink)] font-medium text-lg truncate">{p.nombre}</h4>
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-[12px] text-[var(--color-muted)] truncate">Hist: {p.numero_historial}</p>
                        {p.fecha_nacimiento && (
                          <span className="text-[11px] bg-[var(--color-accent-light)] text-[var(--color-primary)] px-2 py-0.5 rounded-full font-medium">
                            {formatPetAge(p.fecha_nacimiento)}
                          </span>
                        )}
                        {p.peso && (
                          <span className="text-[11px] bg-[var(--color-neutral-soft)] text-[var(--color-muted)] px-2 py-0.5 rounded-full font-medium">
                            {formatPetWeight(p.peso)}
                          </span>
                        )}
                      </div>
                   </div>
                </div>

                <div className="space-y-3 mb-8 flex-1">
                   <div className="flex items-center gap-3 text-[13px] text-[var(--color-muted)] font-light">
                      <UserIcon className="w-4 h-4 text-[var(--color-primary)]/50" /> <span>{p.dueno}</span>
                   </div>
                   <div className="flex items-center gap-3 text-[13px] text-[var(--color-muted)] font-light">
                      <Phone className="w-4 h-4 text-[var(--color-primary)]/50" /> 
                      <a href={`https://wa.me/51${p.telefono.replace(/\s+/g, '')}`} target="_blank" className="hover:text-[var(--color-primary)] transition-colors">{p.telefono}</a>
                   </div>
                   <div className="flex items-center gap-3 text-[13px] text-[var(--color-muted)] font-light">
                      <Home className="w-4 h-4 text-[var(--color-primary)]/50" /> <span className="truncate">{p.direccion || 'Sin dirección'}</span>
                   </div>
                   <div className="flex items-center gap-3 text-[13px] text-[var(--color-muted)] font-light">
                      <Info className="w-4 h-4 text-[var(--color-primary)]/50" /> <span>{p.raza || 'Sin raza definida'}</span>
                   </div>
                </div>

                <div className="space-y-2 mt-auto">
                  <div className="grid grid-cols-3 gap-2">
                     <button onClick={() => setVerHistorialPaciente(p)} className="flex flex-col items-center justify-center p-3 rounded-2xl bg-[var(--color-cream)] hover:bg-[var(--color-success-soft)] text-[var(--color-muted)] hover:text-[var(--color-success)] transition-colors group/btn">
                        <Activity className="w-4 h-4 mb-1" />
                        <span className="text-[10px] font-medium">Historial</span>
                     </button>
                     <button onClick={() => iniciarEdicion(p)} className="flex flex-col items-center justify-center p-3 rounded-2xl bg-[var(--color-cream)] hover:bg-[var(--color-primary-light)] text-[var(--color-muted)] hover:text-[var(--color-primary)] transition-colors group/btn">
                        <Pencil className="w-4 h-4 mb-1" />
                        <span className="text-[10px] font-medium">Editar</span>
                     </button>
                     <button onClick={() => setPacienteAEliminar(p)} className="flex flex-col items-center justify-center p-3 rounded-2xl bg-[var(--color-cream)] hover:bg-[var(--color-danger-soft)] text-[var(--color-muted)] hover:text-[var(--color-danger)] transition-colors group/btn">
                        <Trash2 className="w-4 h-4 mb-1" />
                        <span className="text-[10px] font-medium">Borrar</span>
                     </button>
                  </div>
                  <button
                    onClick={() => setPacienteWalkIn(p)}
                    className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-2xl bg-gradient-to-r from-[var(--color-primary)] to-[var(--color-primary-hover)] text-white hover:from-[var(--color-primary)] hover:to-[var(--color-primary-hover)] transition-all shadow-sm hover:shadow-md text-[12px] font-semibold active:scale-95"
                  >
                    <Zap className="w-3.5 h-3.5" />
                    Atender Ahora
                  </button>
                </div>
              </motion.div>
            ))}
          </div>
        )}

        <Pagination paginaActual={page?.actualPage ?? 1} totalPaginas={totalPaginas} onPageChange={setPaginaActual} />
      </motion.div>

      {/* MODAL FORMULARIO PACIENTE */}
      <ModalBase open={mostrarModalForm} onClose={() => setMostrarModalForm(false)} maxWidth="max-w-[600px]">
        <div className="flex items-center gap-4 mb-8 relative z-10">
          <div className={`w-14 h-14 rounded-2xl flex items-center justify-center shadow-sm ${editandoId ? 'bg-[var(--color-primary-light)]' : 'bg-[var(--color-accent-light)]'}`}>
            {editandoId ? <Pencil className="w-6 h-6 text-[var(--color-primary)]" /> : <Plus className="w-6 h-6 text-[var(--color-primary)]" />}
          </div>
          <div>
            <h3 className="text-[var(--color-ink)] font-medium text-2xl">{editandoId ? "Editar Paciente" : "Registrar Mascota"}</h3>
            <p className="text-[13px] text-[var(--color-muted)] font-light mt-0.5">Completa la ficha técnica para el historial clínico.</p>
          </div>
        </div>

        <form onSubmit={guardarPaciente} className="space-y-6 relative z-10">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="space-y-4">
               <div>
                  <label className="text-[11px] uppercase tracking-wider text-[var(--color-muted)] font-bold mb-2 block ml-1">Nombre de Mascota</label>
                  <input type="text" value={nombre} onChange={(e) => setNombre(e.target.value)} className="w-full h-11 bg-[var(--color-cream)] rounded-xl px-4 text-[var(--color-primary)] text-sm focus:ring-1 focus:ring-[var(--color-primary)]/50 focus:outline-none transition-all" placeholder="Ej: Toby" />
               </div>
                <div>
                   <label className="text-[11px] uppercase tracking-wider text-[var(--color-muted)] font-bold mb-2 block ml-1">Especie</label>
                   <div className="relative group/sel">
                     <select value={especie} onChange={(e) => setEspecie(e.target.value as EspecieAnimal)} className="w-full h-11 bg-[var(--color-cream)]/80 rounded-xl px-4 text-[var(--color-primary)] text-sm focus:ring-1 focus:ring-[var(--color-primary)]/50 cursor-pointer appearance-none outline-none border border-transparent focus:border-[var(--color-primary)]/20 transition-all hover:bg-[var(--color-neutral-soft)]/50">
                       <option>Perro</option>
                       <option>Gato</option>
                       <option>Exótico</option>
                     </select>
                     <ChevronRight className="absolute right-4 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--color-primary)]/40 pointer-events-none rotate-90 group-hover/sel:text-[var(--color-primary)] transition-colors" />
                   </div>
                </div>
               <div>
                  <label className="text-[11px] uppercase tracking-wider text-[var(--color-muted)] font-bold mb-2 block ml-1">Raza / Tipo</label>
                  <input type="text" value={raza} onChange={(e) => setRaza(e.target.value)} className="w-full h-11 bg-[var(--color-cream)] rounded-xl px-4 text-[var(--color-primary)] text-sm focus:ring-1 focus:ring-[var(--color-primary)]/50 focus:outline-none" placeholder="Ej: Husky" />
               </div>
            </div>

            <div className="space-y-4">
               <div>
                  <label className="text-[11px] uppercase tracking-wider text-[var(--color-muted)] font-bold mb-2 block ml-1">Nombre del Dueño</label>
                  <input type="text" value={dueno} onChange={(e) => setDueno(e.target.value)} className="w-full h-11 bg-[var(--color-cream)] rounded-xl px-4 text-[var(--color-primary)] text-sm focus:ring-1 focus:ring-[var(--color-primary)]/50 focus:outline-none" placeholder="Nombre y Apellido" />
               </div>
               <div>
                  <label className="text-[11px] uppercase tracking-wider text-[var(--color-muted)] font-bold mb-2 block ml-1">Teléfono de Contacto</label>
                  <input type="tel" value={telefono} onChange={(e) => setTelefono(e.target.value)} className="w-full h-11 bg-[var(--color-cream)] rounded-xl px-4 text-[var(--color-primary)] text-sm focus:ring-1 focus:ring-[var(--color-primary)]/50 focus:outline-none" placeholder="999 999 999" />
               </div>
               <div>
                  <label className="text-[11px] uppercase tracking-wider text-[var(--color-muted)] font-bold mb-2 block ml-1">N° Historia</label>
                  <input type="text" value={historia} onChange={(e) => setHistoria(e.target.value)} className="w-full h-11 bg-[var(--color-cream)] rounded-xl px-4 text-[var(--color-primary)] text-sm focus:ring-1 focus:ring-[var(--color-primary)]/50 focus:outline-none" placeholder="Generado automático si vacío" />
               </div>
            </div>
            <div className="col-span-1 md:col-span-2">
               <label className="text-[11px] uppercase tracking-wider text-[var(--color-muted)] font-bold mb-2 block ml-1">Dirección</label>
               <div className="relative group">
                 <input type="text" value={direccion} onChange={(e) => setDireccion(e.target.value)} className="w-full h-11 bg-[var(--color-cream)] rounded-xl px-10 text-[var(--color-primary)] text-sm focus:ring-1 focus:ring-[var(--color-primary)]/50 focus:outline-none" placeholder="Av. Siempre Viva 123" />
                 <Home className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--color-primary)]/40" />
               </div>
            </div>

            <div className="col-span-1 md:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <fieldset className="min-w-0">
                <legend className="text-[11px] uppercase tracking-wider text-[var(--color-muted)] font-bold mb-2 block ml-1">Edad</legend>
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-xs text-[var(--color-muted)]">Años
                    <input type="number" aria-label="Edad en años" min="0" max="300" step="1" value={edadAnios} onChange={event => setEdadAnios(event.target.value)} placeholder="Ej: 2" className="mt-1 w-full min-w-0 h-11 bg-[var(--color-cream)] rounded-xl px-3 text-[var(--color-primary)] text-sm focus:ring-1 focus:ring-[var(--color-primary)]/50 focus:outline-none" />
                  </label>
                  <label className="text-xs text-[var(--color-muted)]">Meses
                    <select aria-label="Edad en meses" value={edadMeses} onChange={event => setEdadMeses(event.target.value)} className="mt-1 w-full min-w-0 h-11 bg-[var(--color-cream)] rounded-xl px-3 text-[var(--color-primary)] text-sm focus:ring-1 focus:ring-[var(--color-primary)]/50 focus:outline-none">
                      <option value="">Sin indicar</option>
                      {Array.from({ length: 12 }, (_, month) => <option key={month} value={month}>{month}</option>)}
                    </select>
                  </label>
                </div>
              </fieldset>
              <div>
                <label htmlFor="paciente-peso" className="text-[11px] uppercase tracking-wider text-[var(--color-muted)] font-bold mb-2 block ml-1">Peso actual</label>
                <div className="flex items-end gap-2 sm:pt-5">
                  <input
                    id="paciente-peso"
                    type="number"
                    min="0"
                    step="any"
                    value={peso}
                    onChange={(e) => setPeso(e.target.value === "" ? "" : Number(e.target.value))}
                    className="w-full min-w-0 h-11 bg-[var(--color-cream)] rounded-xl px-3 text-[var(--color-primary)] text-sm focus:ring-1 focus:ring-[var(--color-primary)]/50 focus:outline-none"
                    placeholder={unidadPeso === 'g' ? 'Ej: 250' : 'Ej: 4.5'}
                  />
                  <select aria-label="Unidad de peso" value={unidadPeso} onChange={event => {
                    const unit = event.target.value as WeightUnit;
                    setPeso(convertWeight(peso, unidadPeso, unit)); setUnidadPeso(unit);
                  }} className="h-11 shrink-0 bg-[var(--color-cream)] rounded-xl px-3 text-[var(--color-primary)] text-sm focus:ring-1 focus:ring-[var(--color-primary)]/50 focus:outline-none">
                    <option value="kg">kg</option>
                    <option value="g">g</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Foto de la Mascota */}
            <div className="col-span-1 md:col-span-2">
              <label className="text-[11px] uppercase tracking-wider text-[var(--color-muted)] font-bold mb-2 block ml-1 flex items-center gap-1.5">
                <Camera className="w-3.5 h-3.5" /> Foto de la Mascota
              </label>
              <div className="flex items-center gap-4">
                {/* Preview */}
                <div className="w-16 h-16 rounded-2xl bg-[var(--color-cream)] border border-[var(--color-border-strong)] overflow-hidden flex items-center justify-center shrink-0">
                  {subiendoFoto ? (
                    <Loader2 className="w-5 h-5 animate-spin text-[var(--color-primary)]" />
                  ) : fotoUrl ? (
                    <NextImage unoptimized width={400} height={400} src={fotoPreview || fotoUrl} alt="Foto mascota" className="w-full h-full object-cover" />
                  ) : (
                    <PawPrint className="w-6 h-6 text-[var(--color-muted)]" />
                  )}
                </div>
                {/* Input */}
                <label className="flex-1 cursor-pointer">
                  <div className="h-11 bg-[var(--color-cream)] border border-dashed border-[var(--color-border-strong)] rounded-xl flex items-center justify-center gap-2 text-[var(--color-primary)] text-sm font-medium hover:bg-[var(--color-accent-light)] hover:border-[var(--color-primary)]/40 transition-colors">
                    <Camera className="w-4 h-4" />
                    {fotoUrl ? 'Cambiar foto' : 'Subir foto'}
                  </div>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleFotoMascota}
                    className="hidden"
                    disabled={subiendoFoto}
                  />
                </label>
              </div>
            </div>
          </div>

          {especie === 'Exótico' && (
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} className="space-y-4 border-t border-[var(--color-sky)] pt-6 mt-2">
               <h4 className="text-[12px] uppercase tracking-widest text-[var(--color-primary)] font-bold mb-4 flex items-center gap-2">
                 <Dna className="w-4 h-4" /> Especificaciones para Animales Exóticos
               </h4>
               <div className="grid grid-cols-2 gap-4">
                  <div className="col-span-2">
                    <label className="text-[11px] text-[var(--color-primary)] font-bold mb-1 block uppercase">Nombre Científico</label>
                    <input type="text" value={nombreCientifico} onChange={(e) => setNombreCientifico(e.target.value)} className="w-full h-10 bg-[var(--color-warning-soft)]/50 rounded-lg px-4 text-[var(--color-primary)] text-sm border border-[var(--color-sky)] focus:outline-none focus:ring-1 focus:ring-[var(--color-sky)]" placeholder="Ej: Pogona vitticeps" />
                  </div>
                  <div>
                    <label className="text-[11px] text-[var(--color-primary)] font-bold mb-1 block uppercase">Tiempo Tenencia</label>
                    <input type="text" value={tiempoTenencia} onChange={(e) => setTiempoTenencia(e.target.value)} className="w-full h-10 bg-[var(--color-warning-soft)]/50 rounded-lg px-4 text-[var(--color-primary)] text-sm border border-[var(--color-sky)] placeholder:text-[var(--color-primary)]" placeholder="Ej: 2 años" />
                  </div>
                  <div>
                    <label className="text-[11px] text-[var(--color-primary)] font-bold mb-1 block uppercase flex items-center gap-1.5"><Apple className="w-3 h-3" /> Dieta Principal</label>
                    <input type="text" value={dieta} onChange={(e) => setDieta(e.target.value)} className="w-full h-10 bg-[var(--color-warning-soft)]/50 rounded-lg px-4 text-[var(--color-primary)] text-sm border border-[var(--color-sky)]" placeholder="Insectos, frutas, etc" />
                  </div>
                  <div className="col-span-2">
                    <label className="text-[11px] text-[var(--color-primary)] font-bold mb-1 block uppercase flex items-center gap-1.5"><Home className="w-3 h-3" /> Hábitat / Terrario</label>
                    <textarea value={habitat} onChange={(e) => setHabitat(e.target.value)} rows={2} className="w-full bg-[var(--color-warning-soft)]/50 rounded-lg p-3 text-[var(--color-primary)] text-sm border border-[var(--color-sky)] focus:outline-none" placeholder="Dimensiones y parámetros" />
                  </div>
               </div>
            </motion.div>
          )}

          <button type="submit" disabled={enviando} className={`w-full rounded-2xl text-white font-medium text-[16px] h-14 mt-6 shadow-lg transition-all active:scale-95 disabled:opacity-50 flex items-center justify-center gap-2 ${editandoId ? 'bg-gradient-to-r from-[var(--color-primary)] to-[var(--color-primary-hover)] shadow-[var(--color-sky)]' : 'bg-gradient-to-r from-[var(--color-primary)] to-[var(--color-primary-hover)] shadow-[0_8px_25px_rgba(31,78,107,0.2)]'}`}>
            {enviando ? <Loader2 className="w-6 h-6 animate-spin mx-auto" /> : editandoId ? "Guardar Cambios" : "Completar Registro"}
          </button>
        </form>
      </ModalBase>

      {/* MODAL HISTORIA CLINICA */}
      <MedicalRecordModal key={verHistorialPaciente?.id ?? "none"} paciente={verHistorialPaciente} onClose={() => setVerHistorialPaciente(null)} />

      {/* MODAL CONSULTA RÁPIDA / WALK-IN */}
      <ModalBase
        open={!!pacienteWalkIn}
        onClose={() => {
          setPacienteWalkIn(null);
          setNotasWalkIn(""); setTipoConsultaWalkIn("");
          setDiagnosticoWalkIn(""); setTratamientoWalkIn("");
          setObservacionesWalkIn(""); setRecomendacionesWalkIn("");
        }}
        maxWidth="max-w-2xl"
      >
        {/* Cabecera */}
        <div className="flex items-center gap-4 mb-7 relative z-10">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[var(--color-success-soft)] to-[var(--color-success-soft)] flex items-center justify-center shadow-sm">
            <Zap className="w-6 h-6 text-[var(--color-success)]" />
          </div>
          <div>
            <h3 className="text-[var(--color-ink)] font-medium text-xl">Consulta Sin Cita</h3>
            <p className="text-[13px] text-[var(--color-muted)] font-light mt-0.5">
              Paciente: <span className="font-medium text-[var(--color-ink)]">{pacienteWalkIn?.nombre}</span> • {pacienteWalkIn?.dueno}
            </p>
          </div>
        </div>

        <div className="space-y-5 relative z-10 max-h-[70vh] overflow-y-auto pr-1 custom-scrollbar">
          {/* Tipo de consulta + Notas */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="text-[11px] uppercase tracking-wider text-[var(--color-muted)] font-bold mb-2 block ml-1">Tipo de Consulta</label>
              <input
                type="text"
                value={tipoConsultaWalkIn}
                onChange={(e) => setTipoConsultaWalkIn(e.target.value)}
                placeholder="Ej: Consulta general, urgencia..."
                className="w-full h-11 bg-[var(--color-cream)] rounded-xl px-4 text-[var(--color-ink)] text-sm focus:ring-1 focus:ring-[var(--color-primary)]/50 focus:outline-none border border-transparent focus:border-[var(--color-sage)] transition-all"
              />
            </div>
            <div>
              <label className="text-[11px] uppercase tracking-wider text-[var(--color-muted)] font-bold mb-2 block ml-1">Motivo / Notas</label>
              <input
                type="text"
                value={notasWalkIn}
                onChange={(e) => setNotasWalkIn(e.target.value)}
                placeholder="Ej: Llegó con vómitos..."
                className="w-full h-11 bg-[var(--color-cream)] rounded-xl px-4 text-[var(--color-ink)] text-sm focus:ring-1 focus:ring-[var(--color-primary)]/50 focus:outline-none border border-transparent focus:border-[var(--color-sage)] transition-all"
              />
            </div>
          </div>

          {/* Procedimiento Realizado */}
          <div className="p-5 bg-[var(--color-success-soft)]/40 border border-[var(--color-sage)]/60 rounded-[20px]">
            <p className="text-[11px] text-[var(--color-success)] font-bold uppercase tracking-widest mb-3 flex items-center gap-2">
              <Stethoscope className="w-4 h-4" /> Procedimiento Realizado
            </p>
            <textarea
              value={diagnosticoWalkIn}
              onChange={(e) => setDiagnosticoWalkIn(e.target.value)}
              rows={3}
              placeholder="Describe el procedimiento realizado..."
              className="w-full bg-white border border-[var(--color-sage)] rounded-xl p-3 text-[var(--color-primary-hover)] text-[14px] leading-relaxed focus:outline-none focus:ring-2 focus:ring-[var(--color-sage)] resize-none"
            />
          </div>

          {/* Tratamiento / Receta */}
          <div className="p-5 bg-[var(--color-success-soft)]/40 border border-[var(--color-sage)]/60 rounded-[20px]">
            <p className="text-[11px] text-[var(--color-success)] font-bold uppercase tracking-widest mb-3 flex items-center gap-2">
              <FileText className="w-4 h-4" /> Tratamiento / Receta
            </p>
            <textarea
              value={tratamientoWalkIn}
              onChange={(e) => setTratamientoWalkIn(e.target.value)}
              rows={3}
              placeholder="Describe el tratamiento o receta médica..."
              className="w-full bg-white border border-[var(--color-sage)] rounded-xl p-3 text-[var(--color-primary-hover)] text-[14px] leading-relaxed focus:outline-none focus:ring-2 focus:ring-[var(--color-sage)] resize-none"
            />
          </div>

          {/* Observaciones y Recomendaciones */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-5 bg-[var(--color-primary-light)]/60 border border-[var(--color-sky)]/60 rounded-[20px]">
              <p className="text-[11px] text-[var(--color-primary)] font-bold uppercase tracking-widest mb-3 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4" /> Observaciones
              </p>
              <textarea
                value={observacionesWalkIn}
                onChange={(e) => setObservacionesWalkIn(e.target.value)}
                rows={3}
                placeholder="Observaciones relevantes..."
                className="w-full bg-white border border-[var(--color-sky)] rounded-xl p-3 text-[var(--color-muted)] text-[13px] leading-relaxed focus:outline-none focus:ring-2 focus:ring-[var(--color-sky)] resize-none"
              />
            </div>
            <div className="p-5 bg-[var(--color-primary-light)]/40 border border-[var(--color-sky)]/60 rounded-[20px]">
              <p className="text-[11px] text-[var(--color-primary)] font-bold uppercase tracking-widest mb-3 flex items-center gap-2">
                <Info className="w-4 h-4" /> Recomendaciones
              </p>
              <textarea
                value={recomendacionesWalkIn}
                onChange={(e) => setRecomendacionesWalkIn(e.target.value)}
                rows={3}
                placeholder="Recomendaciones para el dueño..."
                className="w-full bg-white border border-[var(--color-sky)] rounded-xl p-3 text-[var(--color-muted)] text-[13px] leading-relaxed focus:outline-none focus:ring-2 focus:ring-[var(--color-sky)] resize-none"
              />
            </div>
          </div>

          {/* Botón guardar */}
          <button
            onClick={confirmarConsultaRapida}
            disabled={iniciandoConsulta}
            className="w-full h-14 bg-gradient-to-r from-[var(--color-primary)] to-[var(--color-primary-hover)] hover:from-[var(--color-primary)] hover:to-[var(--color-primary-hover)] text-white font-semibold text-[15px] rounded-2xl shadow-[0_8px_25px_rgba(31,78,107,0.25)] hover:shadow-[0_12px_30px_rgba(31,78,107,0.35)] transition-all active:scale-95 disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {iniciandoConsulta
              ? <Loader2 className="w-5 h-5 animate-spin" />
              : <><Zap className="w-5 h-5" /> Guardar Consulta</>
            }
          </button>
        </div>
      </ModalBase>

      {/* MODAL ELIMINAR PACIENTE */}
      <ConfirmDialog
        open={!!pacienteAEliminar}
        onClose={() => setPacienteAEliminar(null)}
        onConfirm={eliminarPaciente}
        icon={<Trash2 className="w-8 h-8 text-[var(--color-danger)]" />}
        title="¿Eliminar Registro?"
        message={<>Estás a punto de borrar definitivamente la ficha de <strong className="font-medium text-[var(--color-primary)]">{pacienteAEliminar?.nombre}</strong>. Se perderá todo su historial médico.</>}
        confirmText="Eliminar de por vida"
        cancelText="Conservar"
        confirmColor="rose"
      />
    </>
  );
}
