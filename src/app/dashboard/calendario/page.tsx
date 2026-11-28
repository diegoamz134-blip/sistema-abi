"use client";

import DateFilter from '@/components/DateFilter';
import { useDateFilter } from '@/lib/use-date-filter';
import { datedKey } from '@/lib/date-filters';
import { formatDate } from '@/lib/dates';
import DataError from '@/components/DataError';
import ModalBase from "@/components/ModalBase";
import PetAutocomplete from "@/components/PetAutocomplete";
import TimePickerInput from "@/components/TimePickerInput";
import { supabase } from "@/lib/supabase";
import type { Cita } from "@/types";
import { AnimatePresence,motion } from "framer-motion";
import { AlertTriangle,Calendar as CalendarIcon,CheckCircle2,Clock,FileText,Home,Loader2,Phone,Plus,Stethoscope,User,X } from "lucide-react";
import { useMemo,useState } from "react";
import { toast } from "sonner";

import { calendarDate,pickerTime,timeMinutes } from '@/lib/dates';
import { fetcher } from '@/lib/fetchers';
import { useClinicToday } from '@/lib/use-clinic-today';
import useSWR from 'swr';

export default function CalendarioPage() {
  const hoy = useClinicToday();

  const dateFilter = useDateFilter('month');
  const fechaActual = new Date((dateFilter.anchor || hoy || '2000-01-01').slice(0, 7) + '-01T12:00:00Z');

  // Modal Agendamiento
  const [mostrarModalForm, setMostrarModalForm] = useState(false);
  const [fechaSeleccionada, setFechaSeleccionada] = useState("");
  const [mascota, setMascota] = useState("");
  const [pacienteId, setPacienteId] = useState<string | null>(null);
  const [dueno, setDueno] = useState("");
  const [tipo, setTipo] = useState("");
  const [telefono, setTelefono] = useState("");
  const [direccion, setDireccion] = useState("");
  const [notas, setNotas] = useState("");
  const [horaSeleccionada, setHoraSeleccionada] = useState("10");
  const [minutoSeleccionado, setMinutoSeleccionado] = useState("00");
  const [amPm, setAmPm] = useState("AM");
  const [enviando, setEnviando] = useState(false);

  // Modal Detalle Cita
  const [citaSeleccionada, setCitaSeleccionada] = useState<Cita | null>(null);

  const key = datedKey('citas', dateFilter.range, 'fecha', false, { order: ['fecha', { ascending: true }] });
  const { data, error: pageError, isLoading: cargando, mutate } = useSWR(key, fetcher);
  const citas = useMemo(() => [...(data || []) as Cita[]].sort((a, b) => timeMinutes(a.hora) - timeMinutes(b.hora)), [data]);

  const mesActualStr = fechaActual.toLocaleString('es-PE', { timeZone: 'UTC', month: 'long', year: 'numeric' });
  const daysInMonth = new Date(Date.UTC(fechaActual.getUTCFullYear(), fechaActual.getUTCMonth() + 1, 0)).getUTCDate();
  const startDay = new Date(Date.UTC(fechaActual.getUTCFullYear(), fechaActual.getUTCMonth(), 1)).getUTCDay();

  const agendarFecha = (isoDate: string) => {
    setFechaSeleccionada(isoDate); setPacienteId(null); setHoraSeleccionada("10"); setMinutoSeleccionado("00"); setAmPm("AM");
    setMascota(""); setDueno(""); setTelefono(""); setDireccion(""); setTipo(""); setNotas("");
    setMostrarModalForm(true);
  };

  const agendarCitaDesdeCalendario = (dia: number) => agendarFecha(calendarDate(new Date(Date.UTC(fechaActual.getUTCFullYear(), fechaActual.getUTCMonth(), dia))));

  const guardarCita = async (e: React.FormEvent) => {
    e.preventDefault(); if (enviando) return;
    if (!pacienteId || !dueno.trim() || !tipo.trim()) { toast.error('Selecciona un paciente registrado e indica el motivo.'); return; }
    let hora: string;
    try { hora = pickerTime(horaSeleccionada, minutoSeleccionado, amPm); }
    catch { toast.error('Completa una hora válida.'); return; }
    setEnviando(true);
    const waWindow = telefono.trim() ? window.open('', '_blank') : null;
    try {
      const { error } = await supabase.from('citas').insert([{ paciente_id: pacienteId, mascota, dueno, telefono, direccion, fecha: fechaSeleccionada, hora, tipo: tipo.trim(), notas, estado: 'Pendiente', activa: true }]);
      if (error) throw error;
      if (waWindow) {
        const digits = telefono.replace(/\D/g, '');
        const phone = digits.length === 9 ? '51' + digits : digits;
        const message = 'Confirmamos la cita para ' + mascota + '\nFecha: ' + fechaSeleccionada.split('-').reverse().join('/') + '\nHora: ' + hora + '\nMotivo: ' + tipo + '\nDirección: ' + direccion;
        waWindow.location.href = 'https://wa.me/' + phone + '?text=' + encodeURIComponent(message);
      }
      toast.success('Cita agendada'); setMostrarModalForm(false); await mutate();
    } catch { waWindow?.close(); toast.error('No se pudo guardar la cita. Tus datos permanecen en el formulario.'); }
    finally { setEnviando(false); }
  };

  const verDetalle = (e: React.MouseEvent, cita: Cita) => {
    e.stopPropagation();
    setCitaSeleccionada(cita);
  };

  if (pageError) return <DataError />;

  return (
    <>
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8 }} className="max-w-[1400px] mx-auto space-y-8 relative z-10 pb-20">
         <div className="flex flex-col lg:flex-row lg:justify-between lg:items-end gap-6 mb-8">
            <div>
              <h2 className="text-[var(--color-ink)] font-light text-2xl md:text-3xl tracking-wide flex items-center gap-3">Calendario Interactivo {cargando && <Loader2 className="w-5 h-5 animate-spin text-[var(--color-primary)]"/>}</h2>
              <p className="text-[var(--color-muted)] font-light mt-2 text-[14px] md:text-[15px]">Visualiza tus turnos en un formato mensual ampliado.</p>
            </div>
            <p className="text-sm text-[var(--color-muted)]">{dateFilter.mode === "month" ? mesActualStr : "Agenda del período"}</p>

         </div>

         <div className="mb-5"><DateFilter filter={dateFilter} label="Fecha de agenda" /></div>
         <button type="button" className="mb-5 rounded-xl bg-[var(--color-primary)] px-4 py-2 text-white" onClick={() => agendarFecha(dateFilter.range?.start || hoy)}>Agendar cita</button>
         {dateFilter.mode === 'month' ? (
         <div className="bg-white rounded-3xl border border-[var(--color-border)] shadow-[0_8px_40px_rgba(0,0,0,0.02)] overflow-hidden">
            <div className="grid grid-cols-7 border-b border-[var(--color-border)] bg-[var(--color-cream)]/50">
               {['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'].map(d => (
                 <div key={d} className="py-2 md:py-4 text-center text-[10px] md:text-[12px] uppercase tracking-widest font-bold text-[var(--color-muted)]">{d}</div>
               ))}
            </div>
            <div className="grid grid-cols-7 auto-rows-[100px] md:auto-rows-[160px]">
               {Array.from({ length: startDay }).map((_, i) => (
                 <div key={`empty-${i}`} className="border-b border-r border-[var(--color-border)]/50 bg-[var(--color-cream)]/20"></div>
               ))}
               {Array.from({ length: daysInMonth }).map((_, i) => {
                 const dia = i + 1;
                 const jsDate = new Date(Date.UTC(fechaActual.getUTCFullYear(), fechaActual.getUTCMonth(), dia));
                 const isoDate = calendarDate(jsDate);
                 const citasDelDia = citas.filter(c => c.fecha === isoDate);
                 const esHoy = hoy === isoDate;
                 
                 return (
                   <div key={dia} onClick={() => agendarCitaDesdeCalendario(dia)} className="border-b border-r border-[var(--color-border)]/50 p-1 md:p-3 relative group hover:bg-[var(--color-primary-light)]/30 cursor-pointer transition-colors overflow-hidden flex flex-col">
                      <span className={`text-[12px] md:text-sm font-medium w-6 h-6 md:w-8 md:h-8 rounded-full flex items-center justify-center mb-1 md:mb-2 ${esHoy ? 'bg-[var(--color-primary)] text-white shadow-md' : 'text-[var(--color-muted)] group-hover:text-[var(--color-primary)]'}`}>
                        {dia}
                      </span>
                      <div className="flex-1 overflow-y-auto hide-scrollbar space-y-1 md:space-y-1.5 pr-1 pb-1">
                        {citasDelDia.map(c => (
                          <div key={c.id} onClick={(e) => verDetalle(e, c)} className={`text-[8px] md:text-[11px] px-1 md:px-2 py-1 md:py-1.5 rounded-md md:rounded-lg font-medium truncate flex items-center gap-1 shadow-sm border hover:scale-[1.02] transition-transform
                            ${c.estado === 'Completada' ? 'bg-[var(--color-success-soft)] text-[var(--color-success)] border-[var(--color-sage)]' : c.estado === 'Cancelada' ? 'bg-[var(--color-danger-soft)] text-[var(--color-danger)] border-[var(--color-border)] line-through opacity-70 hover:opacity-100' : 'bg-white border-[var(--color-sky)] text-[var(--color-primary)] hover:border-[var(--color-sky)]'}`}>
                             {c.estado === 'Pendiente' ? <div className="hidden md:block w-1.5 h-1.5 rounded-full bg-[var(--color-primary)] shrink-0"></div> : null}
                             <span className="truncate">{c.mascota}</span> <span className="font-light opacity-70 hidden md:inline shrink-0">{c.hora.split(' ')[0]}</span>
                          </div>
                        ))}
                      </div>
                      <div className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity hidden md:block">
                        <Plus className="w-4 h-4 text-[var(--color-primary)]" />
                      </div>
                   </div>
                 );
               })}
            </div>
         </div>
         ) : (
           <div className="space-y-4">
             {!cargando && citas.length === 0 && <p className="bg-white border rounded-2xl p-6 text-sm">No hay citas en el período seleccionado.</p>}
             {[...new Set(citas.map(cita => cita.fecha))].sort().map(fecha => <section key={fecha} className="bg-white rounded-2xl p-4 border border-[var(--color-border)]">
               <div className="flex justify-between gap-2 items-center mb-3"><h3 className="font-medium">{formatDate(fecha)}</h3><button type="button" className="text-sm text-[var(--color-muted)]" onClick={() => agendarFecha(fecha)}>Agendar este día</button></div>
               {citas.filter(cita => cita.fecha === fecha).map(cita => <button type="button" key={cita.id} onClick={event => verDetalle(event, cita)} className="flex flex-wrap justify-between gap-2 w-full text-left rounded-xl bg-[var(--color-accent-light)] p-3 mt-2 text-sm"><span>{cita.hora} · {cita.mascota} ({cita.dueno})</span><span>{cita.tipo} · {cita.estado}</span></button>)}
             </section>)}
           </div>
         )}
      </motion.div>

      {/* MODAL DETALLE CITA */}
      <AnimatePresence>
        {citaSeleccionada && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[400] bg-[var(--color-ink)]/30 backdrop-blur-sm flex items-center justify-center p-4">
            <motion.div initial={{ opacity: 0, scale: 0.95, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95, y: 20 }} transition={{ type: "spring", stiffness: 300, damping: 25 }} className="bg-white/95 backdrop-blur-3xl rounded-[2.5rem] p-8 md:p-12 max-w-[450px] w-full shadow-[0_30px_100px_rgba(31,78,107,0.2)] border border-[var(--color-neutral-soft)] text-left relative overflow-hidden">
              <button onClick={() => setCitaSeleccionada(null)} className="absolute top-6 right-6 w-10 h-10 rounded-full flex items-center justify-center bg-[var(--color-cream)] hover:bg-[var(--color-danger-soft)] text-[var(--color-muted)] hover:text-[var(--color-danger)] transition-colors z-[350]"><X className="w-5 h-5"/></button>
              
              <div className="flex items-center gap-5 mb-8">
                 <div className={`w-16 h-16 rounded-full border flex items-center justify-center font-medium text-2xl
                    ${citaSeleccionada.estado === 'Completada' ? 'bg-[var(--color-success-soft)] text-[var(--color-success)] border-[var(--color-sage)]' :
                      citaSeleccionada.estado === 'Cancelada' ? 'bg-[var(--color-danger-soft)] text-[var(--color-danger)] border-[var(--color-border-strong)]' : 'bg-[var(--color-primary-light)] border-[var(--color-sky)] text-[var(--color-primary)]'}`}>
                    {citaSeleccionada.estado === 'Completada' ? <CheckCircle2 className="w-8 h-8" strokeWidth={2}/> : citaSeleccionada.estado === 'Cancelada' ? <X className="w-8 h-8" strokeWidth={2}/> : (citaSeleccionada.mascota ? citaSeleccionada.mascota[0].toUpperCase() : '?')}
                 </div>
                 <div>
                    <h3 className={`text-2xl font-light tracking-wide ${citaSeleccionada.estado === 'Cancelada' ? 'line-through text-[var(--color-danger)]' : 'text-[var(--color-ink)]'}`}>{citaSeleccionada.mascota}</h3>
                    <p className="text-[14px] text-[var(--color-muted)] font-light mt-0.5 uppercase tracking-widest">Dueño: {citaSeleccionada.dueno}</p>
                 </div>
              </div>

              <div className="space-y-5 border-t border-[var(--color-border)] pt-6">
                 <div className="flex items-center gap-4">
                   <div className="w-10 h-10 rounded-2xl bg-[var(--color-warning-soft)] flex items-center justify-center text-[var(--color-primary)]"><Clock className="w-5 h-5"/></div>
                   <div><p className="text-[12px] text-[var(--color-muted)] uppercase font-bold tracking-widest">Horario</p><p className="text-[var(--color-ink)] font-medium text-[15px]">{citaSeleccionada.fecha.split('-').reverse().join('/')} a las {citaSeleccionada.hora}</p></div>
                 </div>
                 <div className="flex items-center gap-4">
                   <div className="w-10 h-10 rounded-2xl bg-[var(--color-primary-light)] flex items-center justify-center text-[var(--color-primary)]"><Stethoscope className="w-5 h-5"/></div>
                   <div><p className="text-[12px] text-[var(--color-muted)] uppercase font-bold tracking-widest">Motivo</p><p className="text-[var(--color-ink)] font-medium text-[15px]">{citaSeleccionada.tipo}</p></div>
                 </div>
                 {citaSeleccionada.notas && (
                    <div className="bg-[var(--color-warning-soft)] rounded-2xl p-4 border border-[var(--color-sky)] flex items-start gap-3 mt-4">
                      <AlertTriangle className="w-5 h-5 text-[var(--color-primary)] shrink-0 mt-0.5"/>
                      <p className="text-[var(--color-primary)] text-[14px] leading-relaxed font-light">{citaSeleccionada.notas}</p>
                    </div>
                 )}
                 <div className="bg-[var(--color-cream)] rounded-2xl p-4 border border-[var(--color-border)] flex justify-between items-center mt-4">
                    <span className="text-[12px] text-[var(--color-muted)] uppercase font-bold tracking-widest">Estado</span>
                    <span className={`px-4 py-1.5 rounded-full text-[12px] uppercase font-bold tracking-widest ${citaSeleccionada.estado === 'Pendiente' ? 'bg-[var(--color-warning-soft)] text-[var(--color-primary)]' : citaSeleccionada.estado === 'Completada' ? 'bg-[var(--color-success-soft)] text-[var(--color-success)]' : 'bg-[var(--color-danger-soft)] text-[var(--color-danger)]'}`}>
                      {citaSeleccionada.estado}
                    </span>
                 </div>
              </div>

              <div className="mt-8">
                 <a href="/dashboard/citas" className="block w-full text-center py-4 rounded-2xl bg-[var(--color-neutral-soft)] border border-[var(--color-border-strong)] text-[var(--color-muted)] font-medium hover:bg-[var(--color-cream)] transition-colors">
                   Ir a modificar en Lista
                 </a>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* MODAL DE AGENDAMIENTO */}
      <ModalBase open={mostrarModalForm} onClose={() => setMostrarModalForm(false)}>
        <div className="flex items-center gap-4 mb-8 relative z-10 pr-12">
          <div className="w-14 h-14 rounded-[1.2rem] bg-[var(--color-accent-light)] flex items-center justify-center shadow-sm">
            <CalendarIcon className="w-6 h-6 text-[var(--color-primary)]" />
          </div>
          <div>
            <h3 className="text-[var(--color-ink)] font-medium text-2xl">Agendar Cita</h3>
            <p className="text-[13px] text-[var(--color-muted)] font-light mt-0.5">Reserva un espacio para el {fechaSeleccionada.split('-').reverse().join('/')}</p>
          </div>
        </div>
        <form onSubmit={guardarCita} className="space-y-6 relative z-10">
          <label className="block text-sm">Fecha de la cita<input aria-label="Fecha de la cita" type="date" required value={fechaSeleccionada} onChange={event => setFechaSeleccionada(event.target.value)} className="block mt-1 w-full border rounded-xl px-3 py-2" /></label>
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
              <label className="text-[11px] uppercase tracking-wider text-[var(--color-muted)] font-semibold mb-2 block ml-1">Fecha (Bloqueada)</label>
              <input type="date" disabled value={fechaSeleccionada} className="w-full h-11 bg-[var(--color-cream)] border-none rounded-xl px-4 text-[var(--color-primary)] text-sm opacity-60 cursor-not-allowed" />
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
          <button type="submit" disabled={enviando} className="w-full rounded-2xl text-white font-medium text-[16px] h-14 transition-all mt-8 flex items-center justify-center gap-2 border border-white/20 bg-gradient-to-r from-[var(--color-primary)] to-[var(--color-primary-hover)] shadow-[0_8px_20px_rgba(31,78,107,0.3)] hover:shadow-[0_12px_25px_rgba(31,78,107,0.4)] active:scale-95 disabled:opacity-70">
            {enviando ? <Loader2 className="w-6 h-6 animate-spin" /> : "Guardar Turno y Ver en Calendario"}
          </button>
        </form>
      </ModalBase>
    </>
  );
}
