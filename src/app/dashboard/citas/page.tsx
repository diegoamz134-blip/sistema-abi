"use client";

import DateFilter from '@/components/DateFilter';
import { useDateFilter } from '@/lib/use-date-filter';
import { datedKey } from '@/lib/date-filters';
import DataError from '@/components/DataError';
import ConfirmDialog from "@/components/ConfirmDialog";
import EmptyState from "@/components/EmptyState";
import ModalBase from "@/components/ModalBase";
import Pagination from "@/components/Pagination";
import PetAutocomplete from "@/components/PetAutocomplete";
import SearchInput from "@/components/SearchInput";
import Skeleton from "@/components/Skeleton";
import TimePickerInput from "@/components/TimePickerInput";
import { fetcher } from "@/lib/fetchers";
import { supabase } from "@/lib/supabase";
import type { ArchivoAdjunto,Cita } from "@/types";
import { AnimatePresence,motion } from "framer-motion";
import { AlertTriangle,Calendar as CalendarIcon,CalendarX,CheckCircle2,Clock,FileText,Home,Loader2,Pencil,Phone,Plus,Stethoscope,Trash2,UploadCloud,User,X } from "lucide-react";
import { useMemo,useState } from "react";
import { toast } from "sonner";
import useSWR from "swr";

import { addDays,clinicDate,parseTime,pickerTime,timeMinutes } from '@/lib/dates';
import { compressImage } from '@/lib/images';
import { isDatabaseRejection } from '@/lib/errors';
import { saveAppointment, WriteConflictError } from '@/lib/guarded-writes';
import { removeAttachments,uploadAttachment,validateAttachment } from '@/lib/storage';
import { useClinicToday } from '@/lib/use-clinic-today';


export default function CitasPage() {
  const dateFilter = useDateFilter();
  const [estadoFiltro, setEstadoFiltro] = useState('');
  const CITAS_ALL_KEY = datedKey('citas', dateFilter.range, 'fecha', false, { order: ['fecha', { ascending: false }], ...(estadoFiltro ? { eq: ['estado', estadoFiltro] } : {}) });
  const { error: pageError, data: citasData, isLoading: cargando, mutate } = useSWR(CITAS_ALL_KEY, fetcher);
  const citas = useMemo(() => (citasData || []) as Cita[], [citasData]);

  const [enviando, setEnviando] = useState(false);
  const [busqueda, setBusqueda] = useState("");
  const [paginaActual, setPaginaActual] = useState(1);
  const POR_PAGINA = 8;

  // Filtrado por búsqueda
  const citasFiltradas = useMemo(() => {
    const sorted = [...citas].sort((a, b) => b.fecha.localeCompare(a.fecha) || timeMinutes(a.hora) - timeMinutes(b.hora));
    if (!busqueda.trim()) return sorted;
    const q = busqueda.toLowerCase();
    return sorted.filter(c =>
      c.mascota?.toLowerCase().includes(q) ||
      c.dueno?.toLowerCase().includes(q) ||
      c.tipo?.toLowerCase().includes(q)
    );
  }, [citas, busqueda]);

  const [mostrarModalForm, setMostrarModalForm] = useState(false);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [original, setOriginal] = useState<Cita | null>(null);
  const [mascota, setMascota] = useState("");
  const [pacienteId, setPacienteId] = useState<string | null>(null);
  const [dueno, setDueno] = useState("");
  const [tipo, setTipo] = useState("");
  const [telefono, setTelefono] = useState("");
  const [direccion, setDireccion] = useState("");
  const [notas, setNotas] = useState("");
  const [estadoCita, setEstadoCita] = useState("Pendiente"); 

  const [citaAEliminar, setCitaAEliminar] = useState<Cita | null>(null);
  const [estadoAConfirmar, setEstadoAConfirmar] = useState<(Cita & { accion: string }) | null>(null);
  
  // Modal de Historial (Consulta Médica al completar)
  const [modalConsulta, setModalConsulta] = useState<Cita | null>(null);
  const [diagnostico, setDiagnostico] = useState("");
  const [tratamiento, setTratamiento] = useState("");
  const [observaciones, setObservaciones] = useState("");
  const [recomendaciones, setRecomendaciones] = useState("");
  const [archivosSeleccionados, setArchivosSeleccionados] = useState<File[]>([]);
  const [subiendoConsulta, setSubiendoConsulta] = useState(false);

  const [fecha, setFecha] = useState(clinicDate);
  const [horaSeleccionada, setHoraSeleccionada] = useState("10");
  const [minutoSeleccionado, setMinutoSeleccionado] = useState("00");
  const [amPm, setAmPm] = useState("AM");



  const agendarOActualizarCita = async (e: React.FormEvent) => {
    e.preventDefault(); if (enviando) return;
    if (!pacienteId || !dueno.trim() || !tipo.trim()) { toast.error('Selecciona un paciente registrado e indica el motivo.'); return; }
    let stringHora: string;
    try { stringHora = pickerTime(horaSeleccionada, minutoSeleccionado, amPm); }
    catch { toast.error('Completa una hora válida.'); return; }
    setEnviando(true);
    const waWindow = telefono.trim() ? window.open('', '_blank') : null;
    try {
      const datosCita = { paciente_id: pacienteId, mascota, dueno, telefono, direccion, fecha, hora: stringHora, tipo: tipo.trim(), notas, estado: estadoCita, activa: true };
      if (editandoId) {
        if (!original) throw new WriteConflictError();
        await saveAppointment(original, { ...datosCita, estado: original.estado });
      } else {
        const { error } = await supabase.from('citas').insert([datosCita]);
        if (error) throw error;
      }
      if (waWindow) {
        const digits = telefono.replace(/\D/g, '');
        const phone = digits.length === 9 ? '51' + digits : digits;
        const message = 'Hola, Dra. Exotic le saluda. Confirmamos la cita para ' + mascota + '\nFecha: ' + fecha.split('-').reverse().join('/') + '\nHora: ' + stringHora + '\nMotivo: ' + tipo + '\nDirección: ' + direccion;
        waWindow.location.href = 'https://wa.me/' + phone + '?text=' + encodeURIComponent(message);
      }
      toast.success(editandoId ? 'Cita actualizada' : 'Cita agendada');
      setMostrarModalForm(false); cancelarEdicion(); await mutate();
    } catch (error) {
      waWindow?.close(); toast.error(error instanceof WriteConflictError ? error.message : 'No se pudo guardar la cita. Revisa los datos e intenta nuevamente.');
      if (error instanceof WriteConflictError) await mutate().catch(() => toast.error('No se pudo actualizar la agenda. Vuelve a cargar la página.'));
    }
    finally { setEnviando(false); }
  };

  const solicitarCambioEstado = (cita: Cita, nuevoEstado: string) => {
    if (cita.estado === nuevoEstado) return;
    if (cita.estado === 'Completada' || cita.estado === 'Cancelada') return;
    if (nuevoEstado === 'Pendiente') {
      cambiarEstadoDirecto(cita.id, nuevoEstado);
    } else if (nuevoEstado === 'Completada') {
      setDiagnostico(""); setTratamiento(""); setObservaciones(""); setRecomendaciones(""); setArchivosSeleccionados([]);
      setModalConsulta(cita);
    } else {
      setEstadoAConfirmar({ ...cita, accion: nuevoEstado });
    }
  };

  const cambiarEstadoDirecto = async (id: string, nuevoEstado: string) => {
    const snapshot = citas.find(cita => cita.id === id);
    try {
      if (!snapshot) throw new WriteConflictError();
      await saveAppointment(snapshot, { estado: nuevoEstado as Cita['estado'] });
      toast.success(`Cita marcada como ${nuevoEstado}.`);
      await mutate().catch(() => toast.error('El estado se guardó. Vuelve a cargar el listado.'));
      return true;
    } catch (error) {
      toast.error(error instanceof WriteConflictError ? error.message : 'No se pudo actualizar el estado.');
      if (error instanceof WriteConflictError) await mutate().catch(() => toast.error('No se pudo actualizar la agenda.'));
      return false;
    }
  };

  const comprimirImagen = (file: File) => compressImage(file);

  const manejarArchivos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files) return;
    try {
      const files = Array.from(e.target.files);
      files.forEach(validateAttachment);
      const processed = await Promise.all(files.map(comprimirImagen));
      setArchivosSeleccionados(previous => [...previous, ...processed]);
    } catch (error) { toast.error(error instanceof Error ? error.message : 'No se pudieron procesar los archivos.'); }
    finally { e.target.value = ''; }
  };

  const guardarConsulta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalConsulta || subiendoConsulta) return;
    setSubiendoConsulta(true);
    const uploaded: ArchivoAdjunto[] = [];
    let saved = false;
    let saveStarted = false;
    try {
      for (const file of archivosSeleccionados) uploaded.push(await uploadAttachment(file, modalConsulta.paciente_id || modalConsulta.id));
      saveStarted = true;
      await saveAppointment(modalConsulta, { estado: 'Completada', diagnostico, tratamiento, observaciones, recomendaciones,
        archivos: [...(modalConsulta.archivos || []), ...uploaded] });
      saved = true;
      toast.success('Expediente clínico guardado y cita completada.');
      setModalConsulta(null);
      await mutate();
    } catch (error) {
      if (!saved && (!saveStarted || isDatabaseRejection(error))) await removeAttachments(uploaded).catch(() => toast.error('No se pudieron limpiar algunos archivos. Contacta al administrador.'));
      toast.error(error instanceof Error ? error.message : 'No se pudo guardar el expediente. Tus datos permanecen en el formulario.');
      if (error instanceof WriteConflictError) await mutate().catch(() => toast.error('No se pudo actualizar la agenda.'));
    } finally { setSubiendoConsulta(false); }
  };

  const ejecutarCambioEstado = async () => {
    if(!estadoAConfirmar) return;
    if (await cambiarEstadoDirecto(estadoAConfirmar.id, estadoAConfirmar.accion)) setEstadoAConfirmar(null);
  };

  const eliminarCita = async () => {
    if(!citaAEliminar) return;
    const { error } = await supabase.from("citas").delete().eq("id", citaAEliminar.id).select('id').single();
    if(error) toast.error("Error al eliminar el turno.");
    else { toast.success("Turno borrado de la agenda."); setCitaAEliminar(null); await mutate(); }
  };

  const iniciarEdicion = (cita: Cita) => {
    try {
      const time = parseTime(cita.hora);
      setHoraSeleccionada(time.hora); setMinutoSeleccionado(time.minuto); setAmPm(time.amPm);
      setEditandoId(cita.id); setPacienteId(cita.paciente_id ?? null);
      setOriginal({ ...cita });
      setMascota(cita.mascota); setDueno(cita.dueno); setTelefono(cita.telefono || ''); setDireccion(cita.direccion || '');
      setTipo(cita.tipo); setNotas(cita.notas || ''); setEstadoCita(cita.estado); setFecha(cita.fecha); setMostrarModalForm(true);
    } catch { toast.error('La hora de esta cita no es válida. Contacta al administrador para corregirla.'); }
  };

  const cancelarEdicion = () => {
    setOriginal(null);
    setEditandoId(null); setPacienteId(null); setMascota(''); setDueno(''); setTelefono(''); setDireccion(''); setTipo(''); setNotas(''); setEstadoCita('Pendiente');
    setFecha(clinicDate()); setHoraSeleccionada('10'); setMinutoSeleccionado('00'); setAmPm('AM');
  };

  const hoyStr = useClinicToday();
  const mananaStr = hoyStr ? addDays(hoyStr, 1) : '';

  // Agrupar por fecha usando las citas filtradas
  const citasHoy      = citasFiltradas.filter(c => c.fecha === hoyStr);
  const citasManana   = citasFiltradas.filter(c => c.fecha === mananaStr);
  const citasProximas = citasFiltradas.filter(c => c.fecha > mananaStr);
  const todasPasadas  = citasFiltradas.filter(c => c.fecha < hoyStr);
  const hayResultados = citasFiltradas.length > 0;

  // Paginación aplicada solo al histórico (que puede ser muy largo)
  const totalPaginas  = Math.ceil(todasPasadas.length / POR_PAGINA);
  const paginaVisible = Math.min(paginaActual, Math.max(1, totalPaginas));
  const citasPasadas = todasPasadas.slice((paginaVisible - 1) * POR_PAGINA, paginaVisible * POR_PAGINA);
  const totalHistorico = todasPasadas.length;

  const CitaCard = ({ cita }: { cita: Cita }) => {
    const isLocked = cita.estado === 'Completada' || cita.estado === 'Cancelada';
    return (
      <motion.div layout initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }} transition={{ duration: 0.3 }}
        className={`relative flex flex-col md:flex-row md:items-center justify-between p-6 rounded-2xl border transition-all group overflow-hidden 
          ${cita.estado === 'Completada' ? 'bg-[var(--color-success-soft)]/40 border-[var(--color-sage)] opacity-70' : cita.estado === 'Cancelada' ? 'bg-[var(--color-danger-soft)]/40 border-[var(--color-border)] opacity-60 grayscale-[30%]' : 'bg-white border-[var(--color-neutral-soft)] shadow-[0_4px_15px_rgba(0,0,0,0.015)] hover:shadow-[0_8px_25px_rgba(0,0,0,0.04)]'}`}
      >
        <div className="absolute top-4 right-4 opacity-0 group-hover:opacity-100 transition-opacity z-10 flex gap-2">
          {!isLocked && (
            <button onClick={() => iniciarEdicion(cita)} className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--color-success)] hover:bg-[var(--color-success-soft)] hover:text-[var(--color-success)] transition-colors bg-white/80 backdrop-blur-sm shadow-sm" title="Editar">
               <Pencil className="w-3.5 h-3.5" />
            </button>
          )}
          <button onClick={() => setCitaAEliminar(cita)} className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--color-danger)] hover:bg-[var(--color-danger-soft)] hover:text-[var(--color-danger)] transition-colors bg-white/80 backdrop-blur-sm shadow-sm" title="Eliminar">
             <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
        <div className="flex items-start md:items-center gap-5">
          <div className={`w-14 h-14 rounded-full border flex items-center justify-center font-medium text-xl transition-all duration-300
            ${cita.estado === 'Completada' ? 'bg-[var(--color-success-soft)] text-[var(--color-success)] border-[var(--color-sage)]' : cita.estado === 'Cancelada' ? 'bg-[var(--color-danger-soft)] text-[var(--color-danger)] border-[var(--color-border-strong)]' : 'border-[var(--color-border)] bg-[var(--color-accent-light)] text-[var(--color-primary)] group-hover:bg-[var(--color-primary)] group-hover:text-white'}`}>
            {cita.estado === 'Completada' ? <CheckCircle2 className="w-6 h-6" /> : cita.estado === 'Cancelada' ? <X className="w-6 h-6" /> : (cita.mascota ? cita.mascota[0].toUpperCase() : '?')}
          </div>
          <div>
            <h5 className={`font-medium text-[16px] flex items-center gap-2 ${cita.estado === 'Cancelada' ? 'line-through text-[var(--color-danger)]' : 'text-[var(--color-ink)]'}`}>
              {cita.mascota} <span className={`font-light text-sm ${cita.estado === 'Cancelada' ? 'text-[var(--color-danger)]' : 'text-[var(--color-muted)]'}`}>({cita.dueno})</span>
              <span className={`px-2.5 py-0.5 rounded-full text-[10px] uppercase font-bold tracking-widest ml-2
                ${cita.estado === 'Pendiente' || !cita.estado ? 'bg-[var(--color-warning-soft)] text-[var(--color-primary)]' : cita.estado === 'Completada' ? 'bg-[var(--color-success-soft)] text-[var(--color-success)]' : 'bg-[var(--color-danger-soft)] text-[var(--color-danger)]'}`}>
                {cita.estado || 'Pendiente'}
              </span>
            </h5>
            <div className="flex flex-wrap items-center gap-4 mt-1">
              <p className="text-[14px] text-[var(--color-muted)] font-light flex items-center gap-1.5"><Stethoscope className="w-3.5 h-3.5 text-[var(--color-primary)]/60" /> {cita.tipo}</p>
            </div>
          </div>
        </div>
        
        <div className="mt-5 md:mt-0 flex flex-col md:flex-row items-center gap-4 border-t md:border-t-0 md:border-l border-[var(--color-border)] pt-5 md:pt-0 pl-0 md:pl-6">
          <div className={`flex bg-[var(--color-cream)] p-1 rounded-xl w-full md:w-auto h-10 border transition-all ${isLocked ? 'opacity-50 pointer-events-none grayscale-[50%]' : 'border-[var(--color-border)]/60'}`}>
            <button onClick={() => solicitarCambioEstado(cita, 'Pendiente')} className={`flex-1 md:w-10 rounded-lg flex items-center justify-center transition-all ${(!cita.estado || cita.estado === 'Pendiente') ? 'bg-white shadow-sm text-[var(--color-primary)]' : 'text-[var(--color-muted)] hover:text-[var(--color-primary)]'}`}><Clock className="w-4 h-4" /></button>
            <button onClick={() => solicitarCambioEstado(cita, 'Completada')} className={`flex-1 md:w-10 rounded-lg flex items-center justify-center transition-all ${cita.estado === 'Completada' ? 'bg-white shadow-sm text-[var(--color-success)]' : 'text-[var(--color-muted)] hover:text-[var(--color-success)]'}`} title="Generar Expediente Clínico"><CheckCircle2 className="w-4 h-4" /></button>
            <button onClick={() => solicitarCambioEstado(cita, 'Cancelada')} className={`flex-1 md:w-10 rounded-lg flex items-center justify-center transition-all ${cita.estado === 'Cancelada' ? 'bg-white shadow-sm text-[var(--color-danger)]' : 'text-[var(--color-muted)] hover:text-[var(--color-danger)]'}`}><X className="w-4 h-4" /></button>
          </div>
          <div className="flex flex-col items-center md:items-end w-full md:w-32 shrink-0">
            <div className={`text-[15px] font-medium flex items-center gap-1.5 ${isLocked ? 'text-[var(--color-muted)]' : 'text-[var(--color-ink)]'}`}>
              {cita.fecha ? cita.fecha.split('-').reverse().slice(0,2).join('/') : '-'} <span className="text-[var(--color-muted)] mx-1">•</span> {cita.hora.split(' ')[0]}
            </div>
            <div className="text-[11px] font-bold text-[var(--color-muted)] uppercase tracking-wider mt-0.5">{cita.hora.split(' ')[1]}</div>
          </div>
        </div>
      </motion.div>
    );
  };

  if (pageError) return <DataError />;

  return (
    <>
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8 }} className="max-w-7xl mx-auto space-y-8 relative z-10 pb-20">
        <div className="flex flex-col lg:flex-row lg:justify-between lg:items-end gap-6 mb-10">
           <div>
            <h2 className="text-[var(--color-ink)] font-light text-3xl tracking-wide">Agenda de Turnos</h2>
            <p className="text-[var(--color-muted)] font-light mt-2 text-[15px]">Administra y visualiza el calendario completo de pacientes.</p>
          </div>
          <div className="flex flex-col md:flex-row items-center gap-4 w-full lg:w-auto">
             <SearchInput
               value={busqueda}
               onChange={(v) => { setBusqueda(v); setPaginaActual(1); }}
               placeholder="Buscar por mascota, dueño o motivo..."
             />
             <button onClick={() => { cancelarEdicion(); setMostrarModalForm(true); }} className="w-full md:w-auto whitespace-nowrap bg-gradient-to-r from-[var(--color-primary)] to-[var(--color-primary-hover)] text-white px-8 h-[52px] rounded-full font-medium text-[15px] shadow-sm hover:scale-[1.02] flex items-center justify-center gap-2"><Plus className="w-5 h-5" /> Agendar Turno</button>
          </div>
        </div>
        
        <DateFilter filter={dateFilter} label="Fecha de cita" onChange={() => setPaginaActual(1)} />
        <label className="block mb-4 text-sm">Estado <select aria-label="Filtrar estado de cita" className="ml-2 bg-white border rounded-xl px-3 py-2" value={estadoFiltro} onChange={event => { setEstadoFiltro(event.target.value); setPaginaActual(1); }}><option value="">Todos</option>{['Pendiente','Completada','Cancelada'].map(status => <option key={status}>{status}</option>)}</select></label>
        <div className="bg-transparent min-h-[500px]">
          {cargando ? (
            <div className="space-y-6">
              <Skeleton className="h-32 w-full" />
              <Skeleton className="h-32 w-full" />
              <Skeleton className="h-32 w-full" />
            </div>
          ) : citas.length === 0 ? (
            <EmptyState 
              title="No hay citas en el período seleccionado"
              description="Prueba otro período o restablece los filtros."
              icon={<CalendarX className="w-12 h-12 text-[var(--color-primary)]/20" />}
            />
          ) : !hayResultados ? (
            <EmptyState
              title="Sin resultados"
              description={`No se encontraron citas para "${busqueda}". Prueba con otro término.`}
              icon={<CalendarX className="w-12 h-12 text-[var(--color-primary)]/20" />}
            />
          ) : (
            <div className="w-full space-y-12">
              <AnimatePresence>
                {citasHoy.length > 0 && (<motion.div key="citas-hoy" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4"><h3 className="text-[14px] uppercase tracking-widest font-bold text-[var(--color-primary)] border-b border-[var(--color-border)] pb-3 flex items-center gap-2"><span className="w-2 h-2 rounded-full bg-[var(--color-primary)] animate-pulse"></span> Turnos para Hoy</h3><div className="flex flex-col gap-4">{citasHoy.map(c => <CitaCard key={c.id} cita={c} />)}</div></motion.div>)}
                {citasManana.length > 0 && (<motion.div key="citas-manana" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4"><h3 className="text-[14px] uppercase tracking-widest font-bold text-[var(--color-ink)]/60 border-b border-[var(--color-border-strong)] pb-3">Para Mañana</h3><div className="flex flex-col gap-4">{citasManana.map(c => <CitaCard key={c.id} cita={c} />)}</div></motion.div>)}
                {citasProximas.length > 0 && (<motion.div key="citas-proximas" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4"><h3 className="text-[14px] uppercase tracking-widest font-bold text-[var(--color-ink)]/60 border-b border-[var(--color-border-strong)] pb-3">Próximos Días</h3><div className="flex flex-col gap-4">{citasProximas.map(c => <CitaCard key={c.id} cita={c} />)}</div></motion.div>)}
                {citasPasadas.length > 0 && (<motion.div key="citas-pasadas" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4 opacity-70"><h3 className="text-[14px] uppercase tracking-widest font-bold text-[var(--color-muted)] border-b border-[var(--color-border-strong)] pb-3 flex items-center justify-between"><span>Historial Anterior</span><span className="text-[12px] font-medium text-[var(--color-muted)] normal-case tracking-normal">{totalHistorico} registros</span></h3><div className="flex flex-col gap-4">{citasPasadas.map(c => <CitaCard key={c.id} cita={c} />)}</div></motion.div>)}
              </AnimatePresence>
              
              {/* Paginación del histórico — funcional */}
              {totalPaginas > 1 && (
                <Pagination paginaActual={paginaVisible} totalPaginas={totalPaginas} onPageChange={setPaginaActual} />
              )}
            </div>
          )}
        </div>
      </motion.div>

      {/* MODAL DE HISTORIAL CLÍNICO */}
      <ModalBase open={!!modalConsulta} onClose={() => setModalConsulta(null)} maxWidth="max-w-2xl" shadowColor="rgba(31,78,107,0.3)" borderColor="border-[var(--color-sage)]" blobColor="bg-[var(--color-sage)]">
        <div className="flex items-center gap-4 mb-8 relative z-10">
          <div className="w-14 h-14 rounded-[1.2rem] bg-[var(--color-success-soft)] flex items-center justify-center shadow-sm">
            <Stethoscope className="w-6 h-6 text-[var(--color-success)]" />
          </div>
          <div>
            <h3 className="text-[var(--color-ink)] font-medium text-2xl">Expediente Clínico</h3>
            <p className="text-[13px] text-[var(--color-muted)] font-light mt-0.5">Completando turno de <strong className="text-[var(--color-success)] font-medium">{modalConsulta?.mascota}</strong></p>
          </div>
        </div>

        <form onSubmit={guardarConsulta} className="space-y-6 relative z-10">
           <div className="bg-[var(--color-success-soft)]/30 p-4 rounded-xl border border-[var(--color-sage)]/50">
             <label className="text-[11px] uppercase tracking-wider text-[var(--color-success)] font-bold mb-2 block ml-1 flex items-center gap-1.5"><Stethoscope className="w-3.5 h-3.5"/> Procedimiento Realizado</label>
             <textarea required value={diagnostico} onChange={(e) => setDiagnostico(e.target.value)} rows={3} className="w-full bg-white rounded-lg p-3 text-[14px] text-[var(--color-ink)] border border-[var(--color-sage)] focus:outline-none focus:border-[var(--color-sage)] focus:ring-1 focus:ring-[var(--color-sage)]" placeholder="Describe los síntomas y el procedimiento realizado..."></textarea>
           </div>

           <div className="bg-[var(--color-success-soft)]/30 p-4 rounded-xl border border-[var(--color-sage)]/50">
             <label className="text-[11px] uppercase tracking-wider text-[var(--color-success)] font-bold mb-2 block ml-1 flex items-center gap-1.5"><FileText className="w-3.5 h-3.5"/> Tratamiento / Receta</label>
             <textarea required value={tratamiento} onChange={(e) => setTratamiento(e.target.value)} rows={3} className="w-full bg-white rounded-lg p-3 text-[14px] text-[var(--color-ink)] border border-[var(--color-sage)] focus:outline-none focus:border-[var(--color-sage)] focus:ring-1 focus:ring-[var(--color-sage)]" placeholder="Indica los medicamentos, dosis y pasos a seguir..."></textarea>
           </div>

           <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-[var(--color-warning-soft)]/30 p-4 rounded-xl border border-[var(--color-sky)]/50">
                <label className="text-[11px] uppercase tracking-wider text-[var(--color-primary)] font-bold mb-2 block ml-1 flex items-center gap-1.5"><AlertTriangle className="w-3.5 h-3.5"/> Observaciones</label>
                <textarea value={observaciones} onChange={(e) => setObservaciones(e.target.value)} rows={3} className="w-full bg-white rounded-lg p-3 text-[14px] text-[var(--color-ink)] border border-[var(--color-sky)] focus:outline-none focus:border-[var(--color-sky)] focus:ring-1 focus:ring-[var(--color-sky)]" placeholder="Notas adicionales del paciente..."></textarea>
              </div>
              <div className="bg-[var(--color-primary-light)]/30 p-4 rounded-xl border border-[var(--color-sky)]/50">
                <label className="text-[11px] uppercase tracking-wider text-[var(--color-primary)] font-bold mb-2 block ml-1 flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5"/> Recomendaciones</label>
                <textarea value={recomendaciones} onChange={(e) => setRecomendaciones(e.target.value)} rows={3} className="w-full bg-white rounded-lg p-3 text-[14px] text-[var(--color-ink)] border border-[var(--color-sky)] focus:outline-none focus:border-[var(--color-sky)] focus:ring-1 focus:ring-[var(--color-sky)]" placeholder="Pasos a seguir por el dueño..."></textarea>
              </div>
           </div>

           <div className="bg-[var(--color-cream)]/40 p-4 rounded-xl border border-[var(--color-border)]/50 text-[var(--color-ink)]">
             <label className="text-[11px] uppercase tracking-wider text-[var(--color-muted)] font-bold mb-2 block ml-1 flex items-center gap-1.5"><UploadCloud className="w-3.5 h-3.5"/> Subir Análisis o PDF (Se comprime automático)</label>
             <div className="relative w-full h-24 border-2 border-dashed border-[var(--color-sky)] rounded-xl flex items-center justify-center bg-white hover:bg-[var(--color-primary-light)] transition-colors cursor-pointer overflow-hidden">
               <input type="file" multiple accept=".pdf,image/jpeg,image/png" onChange={manejarArchivos} className="absolute inset-0 opacity-0 cursor-pointer w-full h-full z-10" />
               <div className="text-center text-[var(--color-primary)]">
                  <UploadCloud className="w-6 h-6 mx-auto mb-1" />
                  <span className="text-[13px] font-medium">Toca o arrastra PDFs / Imágenes</span>
               </div>
             </div>
             {archivosSeleccionados.length > 0 && (
               <div className="mt-3 flex flex-wrap gap-2">
                  {archivosSeleccionados.map((f, i) => (
                     <span key={i} className="px-3 py-1.5 bg-[var(--color-primary-light)] text-[var(--color-primary)] text-[11px] font-medium rounded-lg truncate max-w-[150px] shadow-sm">{f.name}</span>
                  ))}
               </div>
             )}
           </div>

           <button type="submit" disabled={subiendoConsulta} className="w-full rounded-2xl text-white font-medium text-[16px] h-14 bg-gradient-to-r from-[var(--color-primary)] to-[var(--color-primary-hover)] disabled:opacity-50 mt-8 shadow-[0_8px_20px_rgba(31,78,107,0.3)] hover:shadow-[0_12px_25px_rgba(31,78,107,0.4)] transition-all flex items-center justify-center gap-2">
              {subiendoConsulta ? <Loader2 className="w-6 h-6 animate-spin mx-auto" /> : <><CheckCircle2 className="w-5 h-5"/> Guardar Expediente y Finalizar Cita</>}
           </button>
        </form>
      </ModalBase>

      {/* MODAL DE FORMULARIO DE CITA */}
      <ModalBase open={mostrarModalForm} onClose={() => setMostrarModalForm(false)}>
        <div className="flex items-center gap-4 mb-8 relative z-10 pr-12">
          <div className={`w-14 h-14 rounded-[1.2rem] flex items-center justify-center shadow-sm ${editandoId ? 'bg-[var(--color-success-soft)]' : 'bg-[var(--color-accent-light)]'}`}>
            {editandoId ? <Pencil className="w-6 h-6 text-[var(--color-success)]" /> : <CalendarIcon className="w-6 h-6 text-[var(--color-primary)]" />}
          </div>
          <div>
            <h3 className="text-[var(--color-ink)] font-medium text-2xl">{editandoId ? "Modificar Cita" : "Agendar Cita"}</h3>
            <p className="text-[13px] text-[var(--color-muted)] font-light mt-0.5">Reserva un espacio en la clínica</p>
          </div>
        </div>
        <form onSubmit={agendarOActualizarCita} className="space-y-6 relative z-10">
          <PetAutocomplete
            value={mascota}
            onChange={value => { setMascota(value); setPacienteId(null); }}
            onSelectPet={(nombre, duenoName, tel, dir, id) => {
              setPacienteId(id);
              setMascota(nombre); 
              setDueno(duenoName);
              setTelefono(tel);
              setDireccion(dir);
            }}
          />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="relative group">
              <input type="text" value={dueno} onChange={(e) => setDueno(e.target.value)} className="w-full h-11 bg-transparent border-b border-[var(--color-border)] focus:outline-none focus:border-[var(--color-primary)] text-[var(--color-primary)] pl-9 text-[15px]" placeholder="Nombre Dueño" />
              <User className="absolute left-0 top-1/2 -translate-y-1/2 w-5 h-5 text-[var(--color-primary)]/50" />
            </div>
            <div className="relative group">
              <input type="tel" value={telefono} onChange={(e) => setTelefono(e.target.value)} className="w-full h-11 bg-transparent border-b border-[var(--color-border)] focus:outline-none focus:border-[var(--color-primary)] text-[var(--color-primary)] pl-9 text-[15px]" placeholder="Teléfono" />
              <Phone className="absolute left-0 top-1/2 -translate-y-1/2 w-5 h-5 text-[var(--color-primary)]/50" />
            </div>
          </div>
          <div className="relative group">
            <input type="text" value={direccion} onChange={(e) => setDireccion(e.target.value)} className="w-full h-11 bg-transparent border-b border-[var(--color-border)] focus:outline-none focus:border-[var(--color-primary)] text-[var(--color-primary)] pl-9 text-[15px]" placeholder="Dirección" />
            <Home className="absolute left-0 top-1/2 -translate-y-1/2 w-5 h-5 text-[var(--color-primary)]/50" />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-[11px] uppercase tracking-wider text-[var(--color-muted)] font-semibold mb-2 block ml-1">Fecha</label>
              <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} className="w-full h-11 bg-[var(--color-cream)] border-none rounded-xl px-4 text-[var(--color-primary)] text-sm focus:ring-1 focus:ring-[var(--color-primary)]/50" />
            </div>
            <div>
              <label className="text-[11px] uppercase tracking-wider text-[var(--color-muted)] font-semibold mb-2 block ml-1">Hora</label>
              <TimePickerInput hora={horaSeleccionada} minuto={minutoSeleccionado} amPm={amPm} onHoraChange={setHoraSeleccionada} onMinutoChange={setMinutoSeleccionado} onAmPmChange={setAmPm} />
            </div>
          </div>
          <div className="relative group mt-2">
            <input type="text" value={tipo} onChange={(e) => setTipo(e.target.value)} className="w-full h-11 bg-transparent border-b border-[var(--color-border)] focus:outline-none focus:border-[var(--color-primary)] text-[var(--color-primary)] pl-9 text-[15px]" placeholder="Motivo de Consulta (Ej. Vacunación)" />
            <Stethoscope className="absolute left-0 top-1/2 -translate-y-1/2 w-5 h-5 text-[var(--color-primary)]/50" />
          </div>
          <div className="relative group mt-6 bg-[var(--color-accent-light)]/30 p-4 rounded-xl border border-[var(--color-border)]/30">
            <label className="text-[11px] uppercase tracking-wider text-[var(--color-primary)] font-semibold mb-2 flex items-center gap-1.5"><FileText className="w-3.5 h-3.5"/> Condiciones / Notas</label>
            <textarea value={notas} onChange={(e) => setNotas(e.target.value)} rows={3} className="w-full bg-transparent border-none focus:outline-none focus:ring-0 text-[var(--color-ink)] placeholder:text-[var(--color-muted)] font-light text-[14px] resize-none" placeholder="Observaciones previas..." />
          </div>
          <button type="submit" disabled={enviando} className={`w-full rounded-2xl text-white font-medium text-[16px] h-14 transition-all mt-8 flex items-center justify-center gap-2 border border-white/20
              ${editandoId ? 'bg-gradient-to-r from-[var(--color-primary)] to-[var(--color-primary-hover)] shadow-[0_8px_20px_rgba(31,78,107,0.3)] hover:shadow-[0_12px_25px_rgba(31,78,107,0.4)]' : 'bg-gradient-to-r from-[var(--color-primary)] to-[var(--color-primary-hover)] shadow-[0_8px_20px_rgba(31,78,107,0.3)] hover:shadow-[0_12px_25px_rgba(31,78,107,0.4)]'} active:scale-95 disabled:opacity-70`}>
            {enviando ? <Loader2 className="w-6 h-6 animate-spin" /> : editandoId ? "Actualizar Registro" : "Guardar Turno y Salir"}
          </button>
        </form>
      </ModalBase>

      {/* MODAL DE CONFIRMACION DE ESTADO */}
      <ConfirmDialog
        open={!!estadoAConfirmar}
        onClose={() => setEstadoAConfirmar(null)}
        onConfirm={ejecutarCambioEstado}
        icon={estadoAConfirmar?.accion === 'Cancelada' ? <AlertTriangle className="w-8 h-8 text-[var(--color-danger)]" /> : <CheckCircle2 className="w-8 h-8 text-[var(--color-success)]" />}
        title={`¿Marcar como ${estadoAConfirmar?.accion}?`}
        message={<>Esta acción bloqueará el turno de <strong className="font-medium text-[var(--color-primary)]">{estadoAConfirmar?.mascota}</strong> y no podrás revertirlo.</>}
        confirmText="Confirmar"
        cancelText="Volver"
        confirmColor={estadoAConfirmar?.accion === 'Cancelada' ? 'rose' : 'emerald'}
      />

      {/* MODAL ELIMINAR CITA */}
      <ConfirmDialog
        open={!!citaAEliminar}
        onClose={() => setCitaAEliminar(null)}
        onConfirm={eliminarCita}
        icon={<Trash2 className="w-8 h-8 text-[var(--color-danger)]" />}
        title="¿Eliminar turno?"
        message={<>Estás a punto de borrar definitivamente el turno de <strong className="font-medium text-[var(--color-primary)]">{citaAEliminar?.mascota}</strong>. Esto no se puede deshacer.</>}
        confirmText="Eliminar"
        cancelText="Cancelar"
        confirmColor="rose"
      />
    </>
  );
}
