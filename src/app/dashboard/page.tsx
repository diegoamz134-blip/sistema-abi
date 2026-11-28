"use client";

import DateFilter from '@/components/DateFilter';
import { useDateFilter } from '@/lib/use-date-filter';
import { datedKey, dateBuckets, inDateRange } from '@/lib/date-filters';
import DataError from '@/components/DataError';
import EmptyState from "@/components/EmptyState";
import Skeleton from "@/components/Skeleton";
import StatCard from "@/components/StatCard";
import { clinicDate } from "@/lib/dates";
import { fetchCount,fetcher } from "@/lib/fetchers";
import { supabase } from "@/lib/supabase";
import type { AppointmentItemProps,ArticuloInventario,Cita,Recordatorio } from "@/types";
import { AnimatePresence,motion } from "framer-motion";
import { AlertTriangle,Calendar,Check,CheckCircle2,Loader2,Package,Pencil,Plus,Star,Trash2,User } from "lucide-react";
import Link from "next/link";
import { useMemo,useRef,useState } from "react";
import {
Area,
AreaChart,
CartesianGrid,
ResponsiveContainer,
Tooltip,
XAxis,
YAxis,
} from "recharts";
import { toast } from "sonner";
import useSWR,{ mutate } from "swr";

const INVENTARIO_KEY = 'inventario:{"order":["nombre",{"ascending":true}]}';

export default function Dashboard() {
  const dateFilter = useDateFilter('day');
  const CITAS_KEY = datedKey('citas', dateFilter.range, 'fecha', false, { order: ['fecha', { ascending: true }] });
  const PACIENTES_KEY = datedKey('pacientes', dateFilter.range, 'created_at', true, { select: 'id', count: 'exact' });
  const RECORDATORIOS_KEY = datedKey('recordatorios', dateFilter.range, 'fecha', false, { order: ['id', { ascending: false }] });
  const CONSULTAS_COMPLETADAS_KEY = datedKey('citas', dateFilter.range, 'fecha', false, { eq: ['estado', 'Completada'], select: 'id', count: 'exact' });
  const { error: citasError, data: citasData, isLoading: citasLoading } = useSWR(CITAS_KEY, fetcher);
  const { error: pacientesError, data: pacientesData, isLoading: pacientesLoading } = useSWR(PACIENTES_KEY, fetchCount);
  const { error: recordatoriosError, data: recordatoriosData, isLoading: recordatoriosLoading } = useSWR(RECORDATORIOS_KEY, fetcher);
  const { error: consultasError, data: consultasData, isLoading: consultasLoading } = useSWR(CONSULTAS_COMPLETADAS_KEY, fetchCount);
  const { data: inventarioData, error: inventarioError } = useSWR(INVENTARIO_KEY, fetcher);

  const citas = useMemo(() => (citasData || []) as Cita[], [citasData]);
  const recordatorios = useMemo(() => (recordatoriosData || []) as Recordatorio[], [recordatoriosData]);
  const articulos = useMemo(() => (inventarioData || []) as ArticuloInventario[], [inventarioData]);

  // Calcular productos con stock crítico
  const stockCritico = useMemo(() =>
    articulos.filter(a => a.cantidad <= a.stock_minimo),
    [articulos]
  );

  // Construir datos reales del gráfico agrupando citas por día
  const dataGrafico = useMemo(() => {
    return dateBuckets(dateFilter.range, citas.map(c => c.fecha)).map(({ label, start, end }) => {
      const citasDelDia = citas.filter(c => inDateRange(c.fecha, { start, end }));
      return {
        name: label,
        citas: citasDelDia.length,
        completadas: citasDelDia.filter(c => c.estado === 'Completada').length,
      };
    });
  }, [citas, dateFilter.range]);

  const stats = useMemo(() => ({
    pacientes: pacientesData ?? 0,
    consultas: consultasData ?? 0
  }), [pacientesData, consultasData]);

  const cargando = citasLoading || pacientesLoading || recordatoriosLoading || consultasLoading;
  const graficoCargando = citasLoading;

  const [nuevoTexto, setNuevoTexto] = useState("");
  const [creando, setCreando] = useState(false);
  const creatingReminder = useRef(false);
  const reminderLocks = useRef(new Set<string>());
  const [mostrandoInput, setMostrandoInput] = useState(false);
  
  const [editandoRecordatorioId, setEditandoRecordatorioId] = useState<string | null>(null);
  const [textoEditado, setTextoEditado] = useState("");

  const agregarRecordatorio = async (e: React.FormEvent) => {
    e.preventDefault();
    if(creatingReminder.current || !nuevoTexto.trim()) return;
    creatingReminder.current = true;
    setCreando(true);
    const nuevo = { 
      texto: nuevoTexto.trim(), 
      completado: false,
      fecha: clinicDate()
    };
    try {
      const { error } = await supabase.from("recordatorios").insert([nuevo]);
      if (error) throw error;
      setNuevoTexto(""); setMostrandoInput(false);
      toast.success("Tarea guardada");
      await mutate(RECORDATORIOS_KEY).catch(() => toast.error('La tarea se guardó. Vuelve a cargar el listado.'));
    } catch {
      toast.error('No se pudo guardar la tarea. Tus datos permanecen en el formulario.');
    } finally { creatingReminder.current = false; setCreando(false); }
  };

  const completarRecordatorio = async (id: string, actual: boolean) => {
    if (reminderLocks.current.has(id)) return;
    reminderLocks.current.add(id);
    try {
      const { error } = await supabase.from("recordatorios").update({ completado: !actual }).eq("id", id).select("id").single();
      if (error) throw error;
      await mutate(RECORDATORIOS_KEY).catch(() => toast.error('El estado se guardó. Vuelve a cargar el listado.'));
    } catch { toast.error("No se pudo actualizar la tarea."); }
    finally { reminderLocks.current.delete(id); }
  };

  const iniciarEdicionRecordatorio = (r: Recordatorio) => {
    setEditandoRecordatorioId(r.id);
    setTextoEditado(r.texto);
  };

  const guardarEdicionRecordatorio = async (e: React.FormEvent | React.FocusEvent, id: string) => {
    if(e && 'preventDefault' in e) e.preventDefault();
    if(!textoEditado.trim()) { setEditandoRecordatorioId(null); return; }
    if (reminderLocks.current.has(id)) return;
    reminderLocks.current.add(id);
    try {
      const { error } = await supabase.from("recordatorios").update({ texto: textoEditado.trim() }).eq("id", id).select("id").single();
      if (error) throw error;
      setEditandoRecordatorioId(null);
      await mutate(RECORDATORIOS_KEY).catch(() => toast.error('La tarea se guardó. Vuelve a cargar el listado.'));
    } catch { toast.error("No se pudo guardar la tarea."); }
    finally { reminderLocks.current.delete(id); }
  };

  const eliminarRecordatorio = async (id: string) => {
    if (reminderLocks.current.has(id)) return;
    reminderLocks.current.add(id);
    try {
      const { error } = await supabase.from("recordatorios").delete().eq("id", id).select("id").single();
      if (error) throw error;
      await mutate(RECORDATORIOS_KEY).catch(() => toast.error('La tarea se eliminó. Vuelve a cargar el listado.'));
    } catch { toast.error("No se pudo eliminar la tarea."); }
    finally { reminderLocks.current.delete(id); }
  };

  if (citasError || pacientesError || recordatoriosError || consultasError || inventarioError) return <DataError />;

  return (
    <motion.div 
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.8, ease: "easeOut" }}
      className="max-w-[1400px] mx-auto space-y-8 w-full min-w-0"
    >
      <DateFilter filter={dateFilter} label="Fecha del dashboard" />
      <p className="text-xs text-[var(--color-muted)]">Citas, consultas, pacientes nuevos y recordatorios del período seleccionado. Las alertas de stock muestran existencias actuales.</p>
      {/* Alerta de Stock Crítico */}
      <AnimatePresence>
        {stockCritico.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: -10, height: 0 }}
            animate={{ opacity: 1, y: 0, height: 'auto' }}
            exit={{ opacity: 0, y: -10, height: 0 }}
            transition={{ duration: 0.4 }}
          >
            <Link href="/dashboard/inventario">
              <div className="flex items-center gap-4 bg-[var(--color-danger-soft)] border border-[var(--color-border-strong)] rounded-2xl px-6 py-4 cursor-pointer hover:bg-[var(--color-danger-soft)]/60 transition-colors group">
                <div className="w-10 h-10 rounded-full bg-[var(--color-danger-soft)] flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5 text-[var(--color-danger)]" />
                </div>
                <div className="flex-1">
                  <p className="text-[var(--color-danger)] font-semibold text-sm">
                    ¡Stock crítico detectado!
                  </p>
                  <p className="text-[var(--color-danger)] text-xs mt-0.5">
                    {stockCritico.length} {stockCritico.length === 1 ? 'producto tiene' : 'productos tienen'} stock igual o por debajo del mínimo:{' '}
                    <span className="font-medium">
                      {stockCritico.slice(0, 3).map(a => a.nombre).join(', ')}
                      {stockCritico.length > 3 ? ` y ${stockCritico.length - 3} más` : ''}
                    </span>
                  </p>
                </div>
                <div className="flex items-center gap-2 text-[var(--color-danger)] text-xs font-semibold shrink-0 group-hover:gap-3 transition-all">
                  <Package className="w-4 h-4" />
                  Ver Inventario →
                </div>
              </div>
            </Link>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Tarjetas Superiores */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <StatCard icon={<User strokeWidth={1.5} />} title="Pacientes" value={cargando ? "-" : stats.pacientes.toString()} trend="Registrados en el período" color="green" />
        <StatCard icon={<Calendar strokeWidth={1.5} />} title="Citas del período" value={cargando ? "-" : citas.length.toString()} trend="Todas las citas" color="orange" />
        <StatCard icon={<CheckCircle2 strokeWidth={1.5} />} title="Consultas" value={cargando ? "-" : stats.consultas.toString()} trend="Finalizadas" color="teal" />
      </div>

      {/* Gráfico Analítico — Datos Reales */}
      <div className="bg-white rounded-[1.5rem] p-6 md:p-8 shadow-[0_4px_24px_rgba(0,0,0,0.02)] border border-[var(--color-border)]">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h3 className="text-[var(--color-ink)] font-medium text-lg tracking-tight">Actividad del período</h3>
            <p className="text-[var(--color-muted)] text-sm mt-1">Citas agrupadas dentro del período seleccionado</p>
          </div>
          {graficoCargando && <Loader2 className="w-4 h-4 animate-spin text-[var(--color-primary)]" />}
        </div>
        <div className="h-[250px] w-full overflow-hidden">
          {graficoCargando ? (
            <Skeleton className="h-full w-full rounded-xl" />
          ) : (
            <ResponsiveContainer initialDimension={{ width: 400, height: 300 }} width="100%" height="100%">
              <AreaChart data={dataGrafico} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorCitas" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--color-primary)" stopOpacity={0.3}/>
                    <stop offset="95%" stopColor="var(--color-primary)" stopOpacity={0}/>
                  </linearGradient>
                  <linearGradient id="colorCompletadas" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--color-sage)" stopOpacity={0.2}/>
                    <stop offset="95%" stopColor="var(--color-sage)" stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{fill: 'var(--color-muted)', fontSize: 12}} dy={10} />
                <YAxis axisLine={false} tickLine={false} tick={{fill: 'var(--color-muted)', fontSize: 12}} allowDecimals={false} />
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--color-border)" />
                <Tooltip 
                  contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 4px 20px rgba(0,0,0,0.08)' }}
                  itemStyle={{ color: 'var(--color-ink)', fontWeight: 500 }}
                  formatter={(value, name) => [
                    value,
                    name === 'citas' ? 'Total citas' : 'Completadas'
                  ]}
                />
                <Area type="monotone" dataKey="citas" stroke="var(--color-primary)" strokeWidth={3} fillOpacity={1} fill="url(#colorCitas)" name="citas" />
                <Area type="monotone" dataKey="completadas" stroke="var(--color-sage)" strokeWidth={2} fillOpacity={1} fill="url(#colorCompletadas)" strokeDasharray="4 2" name="completadas" />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>
        {/* Leyenda */}
        <div className="flex items-center gap-6 mt-4 ml-2">
          <div className="flex items-center gap-2">
            <span className="w-8 h-0.5 bg-[var(--color-primary)] rounded-full inline-block"></span>
            <span className="text-xs text-[var(--color-muted)]">Total citas</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-8 border-t-2 border-dashed border-[var(--color-sage)] inline-block"></span>
            <span className="text-xs text-[var(--color-muted)]">Completadas</span>
          </div>
        </div>
      </div>

      {/* Sección Inferior dividida en Columnas */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        
        {/* Próximas Citas */}
        <div className="xl:col-span-2 bg-white rounded-[1.5rem] p-6 md:p-8 border border-[var(--color-border)] shadow-[0_4px_24px_rgba(0,0,0,0.02)] relative overflow-hidden">
          <div className="flex flex-col md:flex-row md:justify-between items-start md:items-center mb-6 relative z-10 gap-4">
            <h3 className="text-[var(--color-ink)] font-medium text-lg tracking-tight flex items-center gap-2">
              Agenda del período
              {cargando && <Loader2 className="w-4 h-4 animate-spin text-[var(--color-primary)] ml-2" />}
            </h3>
            <Link href="/dashboard/calendario" className="text-[var(--color-primary)] text-sm font-medium hover:bg-[var(--color-primary-light)] px-4 py-2 rounded-lg transition-colors">
              Ver calendario completo
            </Link>
          </div>
          
          <div className="space-y-3 relative z-10 min-h-[150px]">
            {cargando ? (
              <div className="space-y-3">
                <Skeleton className="h-[72px] w-full rounded-xl" />
                <Skeleton className="h-[72px] w-full rounded-xl" />
              </div>
            ) : citas.length === 0 ? (
              <EmptyState 
                title="Agenda despejada" 
                description="No hay pacientes programados en el período seleccionado."
                className="py-10 border-none bg-[var(--color-cream)] rounded-xl"
              />
            ) : (
              citas.map((cita) => (
                <AppointmentItem 
                  key={cita.id}
                  pet={cita.mascota} 
                  owner={cita.dueno} 
                  time={cita.hora} 
                  type={cita.tipo} 
                  estado={cita.estado}
                />
              ))
            )}
          </div>
        </div>

        {/* Notificaciones / Recordatorios */}
        <div className="bg-[var(--color-cream)] border border-[var(--color-border)] rounded-[1.5rem] p-6 md:p-8 shadow-[0_4px_24px_rgba(0,0,0,0.02)] relative overflow-hidden flex flex-col h-[400px]">
          <div className="flex items-center justify-between mb-6 relative z-10">
            <div className="flex items-center gap-2 text-[var(--color-ink)]">
              <Star className="w-5 h-5 text-[var(--color-primary)]" fill="currentColor" strokeWidth={1} />
              <h3 className="font-medium text-lg tracking-tight">Tareas Pendientes</h3>
            </div>
            <button aria-label={mostrandoInput ? 'Cerrar nueva tarea' : 'Nueva tarea'} disabled={creando} onClick={() => setMostrandoInput(!mostrandoInput)} className="w-8 h-8 rounded-full bg-white border border-[var(--color-border)] flex items-center justify-center hover:bg-[var(--color-cream)] transition-colors shadow-sm text-[var(--color-ink)]">
              <Plus className={`w-4 h-4 transition-transform ${mostrandoInput ? 'rotate-45' : ''}`} />
            </button>
          </div>

          <div className="space-y-3 relative z-10 flex-1 overflow-y-auto pr-2 custom-scrollbar">
            <AnimatePresence>
              {mostrandoInput && (
                <motion.form initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} onSubmit={agregarRecordatorio} className="mb-4 overflow-hidden">
                   <div className="flex gap-2 p-1">
                     <input type="text" autoFocus disabled={creando} value={nuevoTexto} onChange={(e) => setNuevoTexto(e.target.value)} placeholder="Nueva tarea..." className="flex-1 bg-white rounded-xl p-3 border border-[var(--color-border)] text-[var(--color-ink)] placeholder:text-[var(--color-muted)] focus:outline-none focus:border-[var(--color-primary)] text-sm shadow-sm transition-colors w-full" />
                     <button type="submit" disabled={creando} className="bg-[var(--color-primary)] text-white px-4 rounded-xl text-sm font-medium hover:bg-[var(--color-primary-hover)] transition-colors shrink-0 shadow-sm">{creando ? <Loader2 className="w-4 h-4 animate-spin"/> : 'Guardar'}</button>
                   </div>
                </motion.form>
              )}
            </AnimatePresence>
          
            {cargando ? (
               <div className="flex justify-center items-center h-20 text-[var(--color-muted)]"><Loader2 className="w-5 h-5 animate-spin" /></div>
            ) : recordatorios.length === 0 ? (
               <p className="text-[var(--color-muted)] text-sm text-center mt-10 font-medium">No hay tareas pendientes.</p>
            ) : (
               <AnimatePresence>
                  {recordatorios.map(r => (
                     <motion.div layout key={r.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95 }} className={`relative bg-white rounded-xl p-4 border border-[var(--color-border)] transition-all flex items-start gap-3 group overflow-hidden shadow-sm ${r.completado ? 'opacity-60 bg-[var(--color-cream)]' : 'hover:border-[var(--color-primary-light)] hover:shadow-md'}`}>
                        <button onClick={() => completarRecordatorio(r.id, r.completado)} className={`w-5 h-5 rounded-full mt-0.5 border flex items-center justify-center shrink-0 transition-colors z-10 ${r.completado ? 'bg-[var(--color-primary)] border-[var(--color-primary)] text-white' : 'border-[var(--color-border-strong)] hover:border-[var(--color-primary)] bg-white text-transparent'}`}>
                           <Check className="w-3 h-3" strokeWidth={3} />
                        </button>
                        {editandoRecordatorioId === r.id ? (
                           <form onSubmit={(e) => guardarEdicionRecordatorio(e, r.id)} className="flex-1 -mt-1.5 -ml-1 z-10 relative">
                              <input type="text" autoFocus value={textoEditado} onChange={(e) => setTextoEditado(e.target.value)} onBlur={(e) => guardarEdicionRecordatorio(e, r.id)} className="w-full bg-[var(--color-cream)] rounded-lg p-2 border border-[var(--color-primary)] text-[var(--color-ink)] focus:outline-none text-sm" />
                           </form>
                        ) : (
                           <p className={`text-sm text-[var(--color-ink)] leading-relaxed flex-1 pr-12 ${r.completado ? 'line-through text-[var(--color-muted)]' : ''}`}>{r.texto}</p>
                        )}
                        
                        {!r.completado && editandoRecordatorioId !== r.id && (
                           <div className="absolute top-3 right-3 opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1.5 z-20">
                              <button onClick={() => iniciarEdicionRecordatorio(r)} className="w-7 h-7 rounded-md flex items-center justify-center bg-[var(--color-cream)] text-[var(--color-muted)] hover:bg-[var(--color-primary-light)] hover:text-[var(--color-primary)] transition-colors" title="Editar">
                                 <Pencil className="w-3 h-3" />
                              </button>
                              <button onClick={() => eliminarRecordatorio(r.id)} className="w-7 h-7 rounded-md flex items-center justify-center bg-[var(--color-cream)] text-[var(--color-muted)] hover:bg-[var(--color-danger-soft)] hover:text-[var(--color-danger)] transition-colors" title="Eliminar">
                                 <Trash2 className="w-3 h-3" />
                              </button>
                           </div>
                        )}
                     </motion.div>
                  ))}
               </AnimatePresence>
            )}
          </div>
        </div>

      </div>
    </motion.div>
  );
}

function AppointmentItem({ pet, owner, time, type, estado }: AppointmentItemProps) {
  const isCompleted = estado === 'Completada';
  const isCancelled = estado === 'Cancelada';

  return (
    <div className={`flex items-center justify-between p-4 rounded-xl transition-all border group ${isCompleted ? 'bg-[var(--color-success-soft)]/50 border-[var(--color-sage)] opacity-80' : isCancelled ? 'bg-[var(--color-cream)] border-[var(--color-border-strong)] opacity-60 grayscale-[20%]' : 'bg-white border-[var(--color-border)] hover:border-[var(--color-primary-light)] hover:shadow-sm'}`}>
      <div className="flex items-center gap-4">
        <div className={`w-11 h-11 rounded-full border flex items-center justify-center font-medium text-lg ${isCompleted ? 'bg-[var(--color-success-soft)] border-[var(--color-sage)] text-[var(--color-success)]' : isCancelled ? 'bg-[var(--color-mist)] border-[var(--color-border-strong)] text-[var(--color-muted)]' : 'bg-[var(--color-primary-light)] border-white text-[var(--color-primary)] shadow-sm'}`}>
          {pet ? pet[0].toUpperCase() : '?'}
        </div>
        <div>
          <h5 className={`font-medium text-[15px] flex items-center gap-2 ${isCancelled ? 'line-through text-[var(--color-muted)]' : 'text-[var(--color-ink)]'}`}>
            {pet} <span className="text-[var(--color-muted)] font-normal text-sm ml-1">({owner})</span>
          </h5>
          <p className="text-[13px] text-[var(--color-muted)] mt-0.5 font-normal">{type}</p>
        </div>
      </div>
      <div className={`text-sm font-medium px-3 py-1.5 rounded-lg ${isCompleted ? 'text-[var(--color-success)] bg-[var(--color-success-soft)]/50' : isCancelled ? 'text-[var(--color-muted)] bg-[var(--color-neutral-soft)]' : 'text-[var(--color-ink)] bg-[var(--color-cream)] group-hover:bg-[var(--color-primary)] group-hover:text-white transition-colors border border-[var(--color-border-strong)] group-hover:border-[var(--color-primary)]'}`}>
        {time}
      </div>
    </div>
  );
}
