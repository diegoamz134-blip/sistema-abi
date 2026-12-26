"use client";

import { writeClinicalSections } from '@/lib/clinical-pdf';
import DateFilter from '@/components/DateFilter';
import { useDateFilter } from '@/lib/use-date-filter';
import { inDateRange } from '@/lib/date-filters';
import { supabase } from "@/lib/supabase";
import type { ArchivoAdjunto,Cita,HistorialClinico,Paciente,Vacuna } from "@/types";
import { AnimatePresence,motion } from "framer-motion";
import { Activity,AlertTriangle,Calendar,CheckCircle2,ChevronRight,Clock,Download,File,FileText,Info,Loader2,Pencil,Plus,Save,Stethoscope,Syringe,Trash2,X } from "lucide-react";
import { useState } from "react";
import useSWR from "swr";
import DataError from "./DataError";
import { toast } from "sonner";
import ModalBase from "./ModalBase";

import { clinicDate,clinicTimestamp,formatDate,formatDateTime } from '@/lib/dates';
import { removeAttachments,resolveAttachments,uploadAttachment } from '@/lib/storage';
import { isDatabaseRejection } from '@/lib/errors';
import { saveAppointment, WriteConflictError } from '@/lib/guarded-writes';
import AttachmentLink from './AttachmentLink';
import { fetcher } from '@/lib/fetchers';

interface Props {
  paciente: Paciente | null;
  onClose: () => void;
}

export default function MedicalRecordModal({ paciente, onClose }: Props) {
  const dateFilter = useDateFilter();
  const [activeTab, setActiveTab] = useState<'timeline' | 'vacunas' | 'archivos'>('timeline');
  
  // Data
  const [citaDetalle, setCitaDetalle] = useState<Cita | null>(null);
  
  // Forms
  const [mostrarFormVacuna, setMostrarFormVacuna] = useState(false);
  const [nuevaVacuna, setNuevaVacuna] = useState({ tipo: 'Vacuna', nombre: '', fecha_aplicacion: '', proxima_dosis: '', notas: '' });
  const [subiendoArchivo, setSubiendoArchivo] = useState(false);
  const [guardandoVacuna, setGuardandoVacuna] = useState(false);

  // Estado para edición de consulta
  const [editandoCita, setEditandoCita] = useState(false);
  const [editForm, setEditForm] = useState({ diagnostico: '', tratamiento: '', observaciones: '', recomendaciones: '' });
  const [guardandoCita, setGuardandoCita] = useState(false);
  const [eliminandoCita, setEliminandoCita] = useState(false);
  const [confirmandoEliminar, setConfirmandoEliminar] = useState(false);

  const { data: record, error: recordError, isLoading: cargando, mutate: reloadRecord } = useSWR<{ historial: HistorialClinico[]; vacunas: Vacuna[]; citas: Cita[] }>(
    paciente ? ['clinical-record', paciente.id] : null,
    async ([, patientId]: [string, string]) => {
      const [history, vaccines, appointments] = await Promise.all([
        fetcher('historial_clinico:' + JSON.stringify({ eq: ['paciente_id', patientId], order: ['fecha', { ascending: false }] })),
        fetcher('vacunas:' + JSON.stringify({ eq: ['paciente_id', patientId], order: ['fecha_aplicacion', { ascending: false }] })),
        fetcher('citas:' + JSON.stringify({ eq: ['paciente_id', patientId], order: ['fecha', { ascending: false }] })),
      ]);
      return {
        historial: await Promise.all((history as HistorialClinico[]).map(async item => ({ ...item, archivos: await resolveAttachments(item.archivos || []) }))),
        vacunas: vaccines as Vacuna[],
        citas: await Promise.all((appointments as Cita[]).map(async item => ({ ...item, archivos: await resolveAttachments(item.archivos || []) }))),
      };
    }
  );
  const historial = record?.historial ?? [];
  const vacunas = record?.vacunas ?? [];
  const citas = record?.citas ?? [];
  const cargarDatos = async () => {
    await reloadRecord().catch(() => toast.error('No se pudo actualizar el expediente. Vuelve a abrirlo.'));
  };
  const setCitas = (update: (previous: Cita[]) => Cita[]) => {
    void reloadRecord(previous => previous ? { ...previous, citas: update(previous.citas) } : previous, { revalidate: false });
  };

  const handleSubirArchivo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file || !paciente || subiendoArchivo) return;
    setSubiendoArchivo(true);
    let uploaded: ArchivoAdjunto | undefined;
    let saved = false;
    let saveStarted = false;
    try {
      uploaded = await uploadAttachment(file, paciente.id);
      saveStarted = true;
      const { error } = await supabase.from('historial_clinico').insert([{ paciente_id: paciente.id, fecha: new Date().toISOString(), tipo: 'Archivo Adjunto', titulo: 'Documento: ' + file.name, archivos: [uploaded] }]);
      if (error) throw error;
      saved = true;
      toast.success('Archivo guardado'); await cargarDatos();
    } catch (error) {
      if (uploaded && !saved && (!saveStarted || isDatabaseRejection(error))) await removeAttachments([uploaded]).catch(() => toast.error('No se pudo limpiar el archivo. Contacta al administrador.'));
      toast.error(error instanceof Error ? error.message : 'No se pudo guardar el archivo.');
    } finally { setSubiendoArchivo(false); e.target.value = ''; }
  };

  const guardarVacuna = async (e: React.FormEvent) => {
    e.preventDefault(); if (!paciente || guardandoVacuna) return;
    const application = nuevaVacuna.fecha_aplicacion || clinicDate();
    if (!nuevaVacuna.nombre.trim() || (nuevaVacuna.proxima_dosis && nuevaVacuna.proxima_dosis < application)) {
      toast.error('Revisa el producto y las fechas: la próxima dosis no puede ser anterior a la aplicación.'); return;
    }
    setGuardandoVacuna(true);
    try {
      const { error } = await supabase.from('vacunas').insert([{ ...nuevaVacuna, nombre: nuevaVacuna.nombre.trim(), paciente_id: paciente.id, fecha_aplicacion: application, proxima_dosis: nuevaVacuna.proxima_dosis || null }]);
      if (error) throw error;
      toast.success('Registro guardado'); setMostrarFormVacuna(false);
      setNuevaVacuna({ tipo: 'Vacuna', nombre: '', fecha_aplicacion: '', proxima_dosis: '', notas: '' });
      await cargarDatos();
    } catch { toast.error('No se pudo guardar el registro. Tus datos permanecen en el formulario.'); }
    finally { setGuardandoVacuna(false); }
  };

  const eliminarVacuna = async (id: string) => {
    try {
      const { error } = await supabase.from('vacunas').delete().eq('id', id).select('id').single();
      if (error) throw error;
      toast.success('Registro eliminado'); await cargarDatos();
    } catch { toast.error('No se pudo eliminar el registro.'); }
  };

  const eliminarCita = async () => {
    if (!citaDetalle) return;
    setEliminandoCita(true);
    try {
      const { error } = await supabase.from('citas').delete().eq('id', citaDetalle.id).select('id').single();
      if (error) throw error;
      // Quitar de la lista local
      setCitas(prev => prev.filter(c => c.id !== citaDetalle.id));
      setCitaDetalle(null);
      setConfirmandoEliminar(false);
      setEditandoCita(false);
      toast.success("Consulta eliminada del historial");
    } catch  {
      toast.error("Error al eliminar la consulta");
    } finally {
      setEliminandoCita(false);
    }
  };

  const iniciarEdicionCita = () => {
    if (!citaDetalle) return;
    setEditForm({
      diagnostico: citaDetalle.diagnostico || '',
      tratamiento: citaDetalle.tratamiento || '',
      observaciones: citaDetalle.observaciones || '',
      recomendaciones: citaDetalle.recomendaciones || '',
    });
    setEditandoCita(true);
  };

  const cancelarEdicionCita = () => {
    setEditandoCita(false);
  };

  const guardarCitaEditada = async () => {
    if (!citaDetalle) return;
    setGuardandoCita(true);
    try {
      await saveAppointment(citaDetalle, {
          diagnostico: editForm.diagnostico,
          tratamiento: editForm.tratamiento,
          observaciones: editForm.observaciones,
          recomendaciones: editForm.recomendaciones,
        });

      // Actualizar localmente el citaDetalle
      setCitaDetalle(prev => prev ? {
        ...prev,
        diagnostico: editForm.diagnostico,
        tratamiento: editForm.tratamiento,
        observaciones: editForm.observaciones,
        recomendaciones: editForm.recomendaciones,
      } : null);

      // Actualizar también en la lista local de citas
      setCitas(prev => prev.map(c => c.id === citaDetalle.id ? {
        ...c,
        diagnostico: editForm.diagnostico,
        tratamiento: editForm.tratamiento,
        observaciones: editForm.observaciones,
        recomendaciones: editForm.recomendaciones,
      } : c));

      toast.success("Consulta actualizada correctamente");
      setEditandoCita(false);
    } catch (error) {
      toast.error(error instanceof WriteConflictError ? error.message : "Error al guardar los cambios");
      if (error instanceof WriteConflictError) await cargarDatos();
    } finally {
      setGuardandoCita(false);
    }
  };

  const filteredHistory = historial.filter(item => inDateRange(item.fecha, dateFilter.range));
  const filteredVaccines = vacunas.filter(item => inDateRange(item.fecha_aplicacion, dateFilter.range));
  const filteredAppointments = citas.filter(item => inDateRange(item.fecha, dateFilter.range));

  // Combinar historial, citas y vacunas para el timeline
  const timelineItems = [
    ...filteredHistory.map(h => ({ ...h, source: 'historial', timestamp: clinicTimestamp(h.fecha), dateLabel: formatDateTime(h.fecha) })),
    ...filteredVaccines.map(v => ({ id: v.id, titulo: `${v.tipo}: ${v.nombre}`, descripcion: v.notas, fecha: v.fecha_aplicacion, source: 'vacuna', timestamp: clinicTimestamp(v.fecha_aplicacion), dateLabel: formatDate(v.fecha_aplicacion) })),
    ...filteredAppointments.filter(c => c.estado === 'Completada').map(c => ({ id: c.id, titulo: `Consulta: ${c.tipo}`, descripcion: c.diagnostico, fecha: c.fecha, archivos: c.archivos, source: 'cita', timestamp: clinicTimestamp(c.fecha, c.hora), dateLabel: `${formatDate(c.fecha)} · ${c.hora}` }))
  ].sort((a, b) => ((Number.isFinite(b.timestamp) ? b.timestamp : -Infinity) - (Number.isFinite(a.timestamp) ? a.timestamp : -Infinity)) || 0);

  const archivosAll = [...filteredHistory, ...filteredAppointments].flatMap(item => item.archivos || []);

  const compartirWhatsApp = async () => {
    if (!citaDetalle || !paciente) return;
    const tab = window.open('', '_blank');
    const freshFiles = await resolveAttachments(citaDetalle.archivos || []);
    if (freshFiles.some(file => !file.url)) { tab?.close(); toast.error('No se pudieron abrir algunos adjuntos. Revisa los archivos antes de compartir.'); return; }
    
    const telefonoRaw = paciente.telefono || '';
    const phoneInfo = telefonoRaw.replace(/\D/g, '');
    const phone = phoneInfo.startsWith('51') ? phoneInfo : `51${phoneInfo}`;

    const PAW    = '\uD83D\uDC3E'; // 🐾
    const STET   = '\uD83E\uDE7A'; // 🩺
    const PILL   = '\uD83D\uDC8A'; // 💊
    const WARN   = '\u26A0\uFE0F';  // ⚠️
    const INFO   = '\u2139\uFE0F';  // ℹ️
    const HOSP   = '\uD83C\uDFE5'; // 🏥
    const DOC    = '\uD83D\uDCCE'; // 📎

    let mensaje = `${PAW} *Resumen de Consulta Veterinaria*\n`;
    mensaje += `*Paciente:* ${paciente.nombre}\n`;
    mensaje += `*Dueño:* ${paciente.dueno}\n`;
    mensaje += `*Fecha de atención:* ${citaDetalle.fecha.split('-').reverse().join('/')}\n\n`;
    
    if (citaDetalle.diagnostico) mensaje += `${STET} *Procedimiento Realizado:*\n${citaDetalle.diagnostico}\n\n`;
    if (citaDetalle.tratamiento) mensaje += `${PILL} *Tratamiento / Receta:*\n${citaDetalle.tratamiento}\n\n`;
    if (citaDetalle.observaciones) mensaje += `${WARN} *Observaciones:*\n${citaDetalle.observaciones}\n\n`;
    if (citaDetalle.recomendaciones) mensaje += `${INFO} *Recomendaciones:*\n${citaDetalle.recomendaciones}\n\n`;
    
    if (citaDetalle.archivos && citaDetalle.archivos.length > 0) {
      mensaje += `${DOC} *Documentos adjuntos:*\n`;
      freshFiles.forEach((file, idx) => {
        mensaje += `${idx + 1}. ${file.nombre || 'Archivo'}: ${file.url}\n`;
      });
      mensaje += '\n';
    }

    mensaje += `${HOSP} *Veterinaria Dra. Exotic*`;

    const url = `https://wa.me/${phone}?text=${encodeURIComponent(mensaje)}`;
    if (tab) { tab.opener = null; tab.location.href = url; }
    else toast.error('Permite abrir ventanas para compartir la consulta.');
  };

  const generarRecetaPDF = async (incluirTratamiento: boolean = true) => {
    try {
    if (!citaDetalle || !paciente) return;
    
    const { jsPDF } = await import('jspdf/dist/jspdf.umd.js');
    const doc = new jsPDF();
    
    // Cargar Logo
    const img = new Image();
    await new Promise<void>((resolve) => {
      img.onload = () => resolve();
      img.onerror = () => resolve(); // Continue even if image fails
      img.src = '/icons/logo-alvarez-exotico.png';
    });

    if (img.complete && img.naturalHeight !== 0) {
      // Dibujar logo arriba a la derecha
      doc.addImage(img, 'PNG', 154, 7, 36, 36 * img.naturalHeight / img.naturalWidth, undefined, 'FAST');
    }
    
    // Título y Cabecera
    doc.setFontSize(22);
    doc.setTextColor(31, 78, 107); // Color primario
    doc.text("Clínica Veterinaria", 20, 20);
    doc.setFontSize(10);
    doc.setTextColor(79, 114, 137);
    doc.text("Dra. Tamara Abigail Alvarez Flores", 20, 28);
    
    // Línea separadora
    doc.setDrawColor(201, 206, 214);
    doc.setLineWidth(0.5);
    doc.line(20, 32, 190, 32);

    // Datos del Paciente en una caja
    doc.setFillColor(247, 247, 245); // bg-[var(--color-cream)]
    doc.setDrawColor(201, 206, 214); // border-[var(--color-border-strong)]
    doc.roundedRect(15, 38, 180, 26, 3, 3, "FD");
    
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.setTextColor(31, 78, 107);
    doc.text("Datos del Paciente", 20, 46);
    
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.setTextColor(79, 114, 137);
    doc.text("Paciente:", 20, 54);
    doc.setTextColor(31, 78, 107);
    doc.text(`${paciente.nombre} (${paciente.especie})`, 38, 54);
    
    doc.setTextColor(79, 114, 137);
    doc.text("Dueño:", 20, 60);
    doc.setTextColor(31, 78, 107);
    doc.text(`${paciente.dueno || 'No especificado'}`, 35, 60);
    
    doc.setTextColor(79, 114, 137);
    doc.text("Fecha:", 140, 54);
    doc.setTextColor(31, 78, 107);
    doc.text(`${citaDetalle.fecha.split('-').reverse().join('/')}`, 153, 54);

    writeClinicalSections(doc, [
      { title: 'Procedimiento Realizado:', text: citaDetalle.diagnostico },
      ...(incluirTratamiento ? [{ title: 'Tratamiento / Receta Médica:', text: citaDetalle.tratamiento }] : []),
      { title: 'Observaciones:', text: citaDetalle.observaciones },
      { title: 'Recomendaciones:', text: citaDetalle.recomendaciones },
    ], paciente.nombre + ' · ' + citaDetalle.fecha);

    const prefijo = incluirTratamiento ? 'Receta' : 'Informe';
    doc.save(`${prefijo}_${paciente.nombre}_${citaDetalle.fecha}.pdf`);

    } catch { toast.error('No se pudo generar el documento. Intenta nuevamente.'); }
  };

  if (!paciente) return null;

  return (
    <>
    <ModalBase open={!!paciente} onClose={onClose} maxWidth="max-w-5xl" shadowColor="rgba(31,78,107,0.1)" borderColor="border-[var(--color-border)]" blobColor="bg-[var(--color-primary-light)]">
      {/* Cabecera */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 mb-8 relative z-10">
        <div className="flex items-center gap-3 min-w-0 pr-7">
          <div className="w-16 h-16 shrink-0 rounded-[1.5rem] bg-[var(--color-primary-light)] flex items-center justify-center text-[var(--color-primary)] shadow-sm border border-white">
            <Activity className="w-7 h-7" />
          </div>
          <div className="min-w-0 break-words">
            <h3 className="text-[var(--color-ink)] font-medium text-xl md:text-2xl">Historia Clínica</h3>
            <p className="text-[14px] text-[var(--color-muted)] font-normal mt-0.5">{paciente.nombre} ({paciente.especie}) • Dueño: {paciente.dueno}</p>
          </div>
        </div>
        <div className="bg-[var(--color-cream)] px-5 py-3 rounded-2xl border border-[var(--color-border)] shadow-sm flex items-center gap-4">
          <div className="text-center group pr-4 border-r border-[var(--color-border)]">
            <p className="text-[10px] text-[var(--color-muted)] uppercase font-bold tracking-widest mb-0.5">N° Historia</p>
            <p className="text-[var(--color-ink)] font-medium text-sm">{paciente.numero_historial}</p>
          </div>
          <div className="text-center">
            <p className="text-[10px] text-[var(--color-muted)] uppercase font-bold tracking-widest mb-0.5">Consultas</p>
            <p className="text-[var(--color-ink)] font-medium text-sm">{filteredAppointments.length}</p>
          </div>
        </div>
      </div>

      <div className="mb-5"><DateFilter filter={dateFilter} label="Fecha de atención o registro clínico" /></div>
      {/* Tabs */}
      <div className="flex flex-wrap gap-2 mb-6 bg-[var(--color-cream)]/50 p-1.5 rounded-2xl border border-[var(--color-border)] relative z-10 w-full">
        <button onClick={() => setActiveTab('timeline')} className={`px-5 py-2.5 rounded-xl text-sm font-medium transition-all flex items-center gap-2 ${activeTab === 'timeline' ? 'bg-white text-[var(--color-primary)] shadow-sm border border-[var(--color-border)]' : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'}`}>
          <Clock className="w-4 h-4" /> Línea de Tiempo
        </button>
        <button onClick={() => setActiveTab('vacunas')} className={`px-5 py-2.5 rounded-xl text-sm font-medium transition-all flex items-center gap-2 ${activeTab === 'vacunas' ? 'bg-white text-[var(--color-success)] shadow-sm border border-[var(--color-border)]' : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'}`}>
          <Syringe className="w-4 h-4" /> Vacunas & Desparasitación
        </button>
        <button onClick={() => setActiveTab('archivos')} className={`px-5 py-2.5 rounded-xl text-sm font-medium transition-all flex items-center gap-2 ${activeTab === 'archivos' ? 'bg-white text-[var(--color-primary)] shadow-sm border border-[var(--color-border)]' : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'}`}>
          <FileText className="w-4 h-4" /> Archivos Adjuntos
        </button>
      </div>

      {/* Contenido */}
      <div className="relative z-10 min-h-[400px] max-h-[600px] overflow-y-auto custom-scrollbar pr-2">
        {recordError ? <DataError /> : cargando ? (
          <div className="flex flex-col items-center justify-center h-40 text-[var(--color-primary)] gap-3">
            <Loader2 className="w-8 h-8 animate-spin" />
            <p className="text-xs font-medium tracking-wide">Cargando expediente...</p>
          </div>
        ) : (
          <AnimatePresence mode="wait">
            
            {/* TAB: TIMELINE */}
            {activeTab === 'timeline' && (
              <motion.div key="timeline" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-6 pl-4 border-l-2 border-[var(--color-border)] ml-4 py-2">
                {timelineItems.length === 0 ? (
                  <div className="text-center p-10 -ml-4">
                    <p className="text-[var(--color-muted)] italic text-sm font-medium">No hay registros clínicos previos.</p>
                  </div>
                ) : (
                  timelineItems.map((item, idx) => (
                    <div key={`${item.source}-${item.id}-${idx}`} className="relative">
                      {/* Nodo del timeline */}
                      <div className={`absolute -left-[27px] w-5 h-5 rounded-full border-2 border-white shadow-sm flex items-center justify-center ${item.source === 'vacuna' ? 'bg-[var(--color-primary)]' : item.source === 'cita' ? 'bg-[var(--color-primary)]' : 'bg-[var(--color-primary)]'}`}>
                        <div className="w-1.5 h-1.5 bg-white rounded-full"></div>
                      </div>
                      
                      <div 
                        className={`bg-white border border-[var(--color-border)] rounded-2xl p-5 shadow-sm transition-shadow ${item.source === 'cita' ? 'hover:border-[var(--color-primary)] cursor-pointer hover:shadow-md' : 'hover:border-[var(--color-primary-light)]'}`}
                        onClick={() => {
                           if (item.source === 'cita') {
                              const citaEncontrada = citas.find(c => c.id === item.id);
                              if (citaEncontrada) setCitaDetalle(citaEncontrada);
                           }
                        }}
                      >
                        <div className="flex justify-between items-start mb-2">
                          <h4 className="text-[var(--color-ink)] font-medium text-[15px]">{item.titulo}</h4>
                          <span className="text-xs font-medium text-[var(--color-muted)] bg-[var(--color-cream)] px-2 py-1 rounded-md">{item.dateLabel}</span>
                        </div>
                        {item.descripcion && <p className="text-[var(--color-muted)] text-sm leading-relaxed">{item.descripcion}</p>}
                        
                        {item.source === 'cita' && (
                           <div className="mt-3">
                              <span className="text-xs text-[var(--color-primary)] font-medium flex items-center gap-1">Ver detalles de la consulta <ChevronRight className="w-3 h-3" /></span>
                           </div>
                        )}
                        
                        {'archivos' in item && item.archivos && item.archivos.length > 0 && (
                          <div className="mt-4 flex flex-wrap gap-2 pt-3 border-t border-[var(--color-border)]">
                            {item.archivos.map((archivo, aIdx) => (
                              <AttachmentLink key={aIdx} archivo={archivo} className="flex items-center gap-1.5 text-xs font-medium text-[var(--color-primary)] bg-[var(--color-primary-light)] px-3 py-1.5 rounded-lg hover:bg-[var(--color-primary-light)] transition-colors">
                                <File className="w-3.5 h-3.5" /> {archivo.nombre}
                              </AttachmentLink>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </motion.div>
            )}

            {/* TAB: VACUNAS */}
            {activeTab === 'vacunas' && (
              <motion.div key="vacunas" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-6">
                <div className="flex justify-between items-center bg-[var(--color-success-soft)]/50 p-4 rounded-2xl border border-[var(--color-sage)]/50">
                  <div className="flex items-center gap-3 text-[var(--color-success)]">
                    <Syringe className="w-5 h-5" />
                    <div>
                      <h4 className="font-medium text-sm">Calendario de Prevención</h4>
                      <p className="text-xs text-[var(--color-success)]/70">Control de vacunas y desparasitaciones</p>
                    </div>
                  </div>
                  <button onClick={() => setMostrarFormVacuna(!mostrarFormVacuna)} className="bg-[var(--color-primary)] text-white px-4 py-2 rounded-xl text-sm font-medium hover:bg-[var(--color-primary)] transition-colors flex items-center gap-2">
                    <Plus className="w-4 h-4" /> Registrar
                  </button>
                </div>

                <AnimatePresence>
                  {mostrarFormVacuna && (
                    <motion.form initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} onSubmit={guardarVacuna} className="bg-white p-5 rounded-2xl border border-[var(--color-border)] shadow-sm mb-6 overflow-hidden">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                        <div>
                          <label className="text-xs font-medium text-[var(--color-muted)] mb-1.5 block">Tipo</label>
                          <select value={nuevaVacuna.tipo} onChange={e => setNuevaVacuna({...nuevaVacuna, tipo: e.target.value})} className="w-full h-10 bg-[var(--color-cream)] border border-[var(--color-border)] rounded-lg px-3 text-sm focus:border-[var(--color-primary)] focus:outline-none">
                            <option>Vacuna</option>
                            <option>Desparasitación Interna</option>
                            <option>Desparasitación Externa</option>
                          </select>
                        </div>
                        <div>
                          <label className="text-xs font-medium text-[var(--color-muted)] mb-1.5 block">Nombre del Producto</label>
                          <input type="text" required value={nuevaVacuna.nombre} onChange={e => setNuevaVacuna({...nuevaVacuna, nombre: e.target.value})} className="w-full h-10 bg-[var(--color-cream)] border border-[var(--color-border)] rounded-lg px-3 text-sm focus:border-[var(--color-primary)] focus:outline-none" placeholder="Ej: Séxtuple, NexGard..." />
                        </div>
                        <div>
                          <label htmlFor="vacuna-fecha-aplicacion" className="text-xs font-medium text-[var(--color-muted)] mb-1.5 block">Fecha de Aplicación</label>
                          <input id="vacuna-fecha-aplicacion" type="date" required value={nuevaVacuna.fecha_aplicacion} onChange={e => setNuevaVacuna({...nuevaVacuna, fecha_aplicacion: e.target.value})} className="w-full h-10 bg-[var(--color-cream)] border border-[var(--color-border)] rounded-lg px-3 text-sm focus:border-[var(--color-primary)] focus:outline-none" />
                        </div>
                        <div>
                          <label htmlFor="vacuna-proxima-dosis" className="text-xs font-medium text-[var(--color-muted)] mb-1.5 block">Próxima Dosis (Alerta)</label>
                          <input id="vacuna-proxima-dosis" type="date" value={nuevaVacuna.proxima_dosis} onChange={e => setNuevaVacuna({...nuevaVacuna, proxima_dosis: e.target.value})} className="w-full h-10 bg-[var(--color-cream)] border border-[var(--color-border)] rounded-lg px-3 text-sm focus:border-[var(--color-primary)] focus:outline-none" />
                        </div>
                        <div className="md:col-span-2">
                          <label className="text-xs font-medium text-[var(--color-muted)] mb-1.5 block">Notas adicionales</label>
                          <input type="text" value={nuevaVacuna.notas} onChange={e => setNuevaVacuna({...nuevaVacuna, notas: e.target.value})} className="w-full h-10 bg-[var(--color-cream)] border border-[var(--color-border)] rounded-lg px-3 text-sm focus:border-[var(--color-primary)] focus:outline-none" placeholder="Lote, peso del paciente, etc." />
                        </div>
                      </div>
                      <div className="flex justify-end gap-2">
                        <button type="button" onClick={() => setMostrarFormVacuna(false)} className="px-4 py-2 text-sm font-medium text-[var(--color-muted)] hover:bg-[var(--color-cream)] rounded-lg">Cancelar</button>
                        <button type="submit" disabled={guardandoVacuna} className="px-4 py-2 text-sm font-medium text-white bg-[var(--color-primary)] hover:bg-[var(--color-primary)] rounded-lg shadow-sm">Guardar Registro</button>
                      </div>
                    </motion.form>
                  )}
                </AnimatePresence>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {filteredVaccines.length === 0 ? (
                    <div className="col-span-full text-center p-8 bg-[var(--color-cream)] rounded-2xl border border-dashed border-[var(--color-border)]">
                      <p className="text-[var(--color-muted)] text-sm font-medium">No hay vacunas ni desparasitaciones registradas.</p>
                    </div>
                  ) : (
                    filteredVaccines.map(v => {
                      const proxima = v.proxima_dosis;
                      const vencida = proxima && proxima < clinicDate();
                      
                      return (
                        <div key={v.id} className="bg-white border border-[var(--color-border)] p-4 rounded-2xl shadow-sm flex flex-col relative group">
                          <div className="flex justify-between items-start mb-3">
                            <div>
                              <span className="text-[10px] uppercase font-bold text-[var(--color-success)] bg-[var(--color-success-soft)] px-2 py-0.5 rounded-md tracking-wider">{v.tipo}</span>
                              <h4 className="font-medium text-[var(--color-ink)] text-[15px] mt-1.5">{v.nombre}</h4>
                            </div>
                            <button onClick={() => eliminarVacuna(v.id)} className="text-[var(--color-muted)] hover:text-[var(--color-danger)] opacity-0 group-hover:opacity-100 transition-opacity">
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                          
                          <div className="mt-auto space-y-1.5 bg-[var(--color-cream)] p-3 rounded-xl border border-[var(--color-border)]/50">
                            <p className="text-xs text-[var(--color-muted)] flex justify-between">
                              <span>Aplicada:</span> <span className="font-medium text-[var(--color-ink)]">{formatDate(v.fecha_aplicacion)}</span>
                            </p>
                            {proxima && (
                              <p className={`text-xs flex justify-between ${vencida ? 'text-[var(--color-danger)] font-medium' : 'text-[var(--color-muted)]'}`}>
                                <span>Próxima Dosis:</span> <span className={vencida ? 'font-bold' : 'font-medium text-[var(--color-ink)]'}>{formatDate(proxima)} {vencida && '(!)'}</span>
                              </p>
                            )}
                          </div>
                        </div>
                      )
                    })
                  )}
                </div>
              </motion.div>
            )}

            {/* TAB: ARCHIVOS */}
            {activeTab === 'archivos' && (
              <motion.div key="archivos" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-6">
                <div className="border-2 border-dashed border-[var(--color-border)] rounded-2xl p-8 text-center bg-[var(--color-cream)] relative group hover:border-[var(--color-primary-light)] transition-colors">
                  <input type="file" onChange={handleSubirArchivo} disabled={subiendoArchivo} className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed" />
                  {subiendoArchivo ? (
                    <div className="flex flex-col items-center text-[var(--color-primary)]">
                      <Loader2 className="w-8 h-8 animate-spin mb-2" />
                      <span className="text-sm font-medium">Subiendo archivo...</span>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center text-[var(--color-muted)] group-hover:text-[var(--color-primary)] transition-colors">
                      <Download className="w-8 h-8 mb-2" />
                      <p className="text-sm font-medium text-[var(--color-ink)]">Haz clic o arrastra archivos aquí</p>
                      <p className="text-xs mt-1">PDFs, Imágenes de Radiografías, Resultados (Max 10MB)</p>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  {archivosAll.length === 0 ? (
                    <div className="col-span-full text-center py-6">
                       <p className="text-[var(--color-muted)] text-sm font-medium">No hay archivos adjuntos en el historial.</p>
                    </div>
                  ) : (
                    archivosAll.map((archivo, idx) => (
                      <AttachmentLink key={idx} archivo={archivo} className="bg-white border border-[var(--color-border)] p-4 rounded-2xl shadow-sm hover:shadow-md hover:border-[var(--color-sky)] transition-all flex flex-col items-center text-center group">
                        <div className="w-12 h-12 bg-[var(--color-primary-light)] rounded-xl flex items-center justify-center text-[var(--color-primary)] mb-3 group-hover:scale-110 transition-transform">
                          <FileText className="w-6 h-6" />
                        </div>
                        <p className="text-xs font-medium text-[var(--color-ink)] line-clamp-2 break-words w-full" title={archivo.nombre}>{archivo.nombre}</p>
                      </AttachmentLink>
                    ))
                  )}
                </div>
              </motion.div>
            )}

          </AnimatePresence>
        )}
      </div>
    </ModalBase>

    {/* MODAL DETALLE DE CITA (Vista Completa) */}
    <ModalBase 
       open={!!citaDetalle} 
       onClose={() => { setCitaDetalle(null); setEditandoCita(false); }}
       maxWidth="max-w-2xl"
    >
       {citaDetalle && (
          <div className="space-y-5 max-h-[600px] overflow-y-auto pr-2 custom-scrollbar pb-6">
             <div className="flex flex-col md:flex-row justify-between md:items-center gap-4 bg-[var(--color-cream)]/50 p-5 rounded-3xl border border-[var(--color-border)]/60">
                <div className="flex items-center gap-4">
                   <div className={`w-14 h-14 rounded-2xl flex items-center justify-center border-2 ${citaDetalle.estado === 'Completada' ? 'bg-[var(--color-success-soft)] border-white text-[var(--color-success)] shadow-sm' : 'bg-[var(--color-neutral-soft)] border-white text-[var(--color-muted)]'}`}>
                      {citaDetalle.estado === 'Completada' ? <CheckCircle2 className="w-7 h-7"/> : <Clock className="w-7 h-7"/>}
                   </div>
                   <div>
                      <h4 className="text-[var(--color-ink)] font-bold text-lg flex items-center gap-2 uppercase tracking-wide">
                         {citaDetalle.tipo}
                      </h4>
                      <div className="flex items-center gap-2 mt-1">
                         <p className="text-[var(--color-muted)] text-[13px] font-medium flex items-center gap-1.5"><Calendar className="w-3.5 h-3.5" /> {citaDetalle.fecha.split('-').reverse().join('/')} • {citaDetalle.hora}</p>
                         <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${citaDetalle.estado === 'Completada' ? 'bg-[var(--color-success-soft)] text-[var(--color-success)]' : 'bg-[var(--color-mist)] text-[var(--color-muted)]'}`}>{citaDetalle.estado}</span>
                      </div>
                   </div>
                </div>
                
                <div className="flex flex-wrap items-center gap-3">
                   {!editandoCita ? (
                     <button
                        onClick={iniciarEdicionCita}
                        className="flex items-center gap-2 px-4 py-2 bg-[var(--color-warning-soft)] text-[var(--color-primary)] rounded-xl font-medium text-sm hover:bg-[var(--color-warning-soft)] transition-colors shadow-sm whitespace-nowrap"
                        title="Editar consulta"
                     >
                        <Pencil className="w-4 h-4" />
                        Editar
                     </button>
                   ) : (
                     <>
                       <button
                          onClick={guardarCitaEditada}
                          disabled={guardandoCita}
                          className="flex items-center gap-2 px-4 py-2 bg-[var(--color-primary)] text-white rounded-xl font-medium text-sm hover:bg-[var(--color-primary)] transition-colors shadow-sm whitespace-nowrap disabled:opacity-50"
                          title="Guardar cambios"
                       >
                          {guardandoCita ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                          Guardar
                       </button>
                       <button
                          onClick={cancelarEdicionCita}
                          disabled={guardandoCita}
                          className="flex items-center gap-2 px-4 py-2 bg-[var(--color-neutral-soft)] text-[var(--color-muted)] rounded-xl font-medium text-sm hover:bg-[var(--color-mist)] transition-colors shadow-sm whitespace-nowrap"
                          title="Cancelar edición"
                       >
                          <X className="w-4 h-4" />
                          Cancelar
                       </button>
                     </>
                   )}

                   <button
                      onClick={() => generarRecetaPDF(true)}
                      className="flex items-center gap-2 px-4 py-2 bg-[var(--color-primary-light)] text-[var(--color-primary)] rounded-xl font-medium text-sm hover:bg-[var(--color-primary-light)] transition-colors shadow-sm whitespace-nowrap"
                      title="Descargar PDF con Tratamiento"
                   >
                      <FileText className="w-4 h-4" />
                      Receta
                   </button>
                   
                   <button
                      onClick={() => generarRecetaPDF(false)}
                      className="flex items-center gap-2 px-4 py-2 bg-[var(--color-neutral-soft)] text-[var(--color-muted)] rounded-xl font-medium text-sm hover:bg-[var(--color-mist)] transition-colors shadow-sm whitespace-nowrap"
                      title="Descargar PDF sin Tratamiento"
                   >
                      <Download className="w-4 h-4" />
                      Informe
                   </button>
                   
                   <button
                      onClick={compartirWhatsApp}
                      className="flex items-center gap-2 px-4 py-2 bg-[var(--color-success)]/10 text-[var(--color-success)] rounded-xl font-medium text-sm hover:bg-[var(--color-success)]/20 transition-colors shadow-sm whitespace-nowrap"
                      title="Compartir por WhatsApp"
                   >
                      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                         <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.888-.788-1.489-1.761-1.662-2.06-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51a12.8 12.8 0 0 0-.57-.01c-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413Z"/>
                      </svg>
                      Enviar
                   </button>

                   {/* Botón Eliminar con confirmación inline */}
                   {!editandoCita && (
                     confirmandoEliminar ? (
                       <div className="flex items-center gap-2 bg-[var(--color-danger-soft)] border border-[var(--color-border-strong)] rounded-xl px-3 py-1.5">
                         <span className="text-[12px] text-[var(--color-danger)] font-medium whitespace-nowrap">¿Eliminar?</span>
                         <button
                           onClick={eliminarCita}
                           disabled={eliminandoCita}
                           className="flex items-center gap-1 px-3 py-1 bg-[var(--color-primary)] text-white rounded-lg text-[12px] font-semibold hover:bg-[var(--color-primary)] transition-colors disabled:opacity-50"
                         >
                           {eliminandoCita ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                           Sí, borrar
                         </button>
                         <button
                           onClick={() => setConfirmandoEliminar(false)}
                           disabled={eliminandoCita}
                           className="px-2 py-1 text-[12px] text-[var(--color-muted)] hover:text-[var(--color-ink)] font-medium"
                         >
                           No
                         </button>
                       </div>
                     ) : (
                       <button
                         onClick={() => setConfirmandoEliminar(true)}
                         className="flex items-center gap-2 px-4 py-2 bg-[var(--color-danger-soft)] text-[var(--color-danger)] rounded-xl font-medium text-sm hover:bg-[var(--color-danger-soft)] transition-colors shadow-sm whitespace-nowrap"
                         title="Eliminar esta consulta del historial"
                       >
                         <Trash2 className="w-4 h-4" />
                         Eliminar
                       </button>
                     )
                   )}
                </div>
             </div>

             {/* Procedimiento */}
             <div className="p-6 bg-[var(--color-success-soft)]/40 border border-[var(--color-sage)]/60 rounded-[24px]">
                <p className="text-[11px] text-[var(--color-success)] font-bold uppercase tracking-widest mb-3 flex items-center gap-2"><Stethoscope className="w-4 h-4"/> Procedimiento Realizado</p>
                {editandoCita ? (
                  <textarea
                    value={editForm.diagnostico}
                    onChange={e => setEditForm(f => ({ ...f, diagnostico: e.target.value }))}
                    rows={4}
                    placeholder="Describe el procedimiento realizado..."
                    className="w-full bg-white border border-[var(--color-sage)] rounded-xl p-3 text-[var(--color-primary-hover)] text-[14px] leading-relaxed focus:outline-none focus:ring-2 focus:ring-[var(--color-sage)] resize-none"
                  />
                ) : (
                  <p className="text-[var(--color-primary-hover)] text-[15px] leading-relaxed font-light italic whitespace-pre-line">{citaDetalle.diagnostico || 'Sin información detallada del procedimiento.'}</p>
                )}
             </div>

             {/* Receta / Tratamiento */}
             <div className="p-6 bg-[var(--color-success-soft)]/40 border border-[var(--color-sage)]/60 rounded-[24px]">
                <p className="text-[11px] text-[var(--color-success)] font-bold uppercase tracking-widest mb-3 flex items-center gap-2"><FileText className="w-4 h-4"/> Tratamiento / Receta</p>
                {editandoCita ? (
                  <textarea
                    value={editForm.tratamiento}
                    onChange={e => setEditForm(f => ({ ...f, tratamiento: e.target.value }))}
                    rows={4}
                    placeholder="Describe el tratamiento o receta..."
                    className="w-full bg-white border border-[var(--color-sage)] rounded-xl p-3 text-[var(--color-primary-hover)] text-[14px] leading-relaxed focus:outline-none focus:ring-2 focus:ring-[var(--color-sage)] resize-none"
                  />
                ) : (
                  <p className="text-[var(--color-primary-hover)] text-[15px] leading-relaxed font-light whitespace-pre-line">{citaDetalle.tratamiento || 'No se prescribió ningún tratamiento.'}</p>
                )}
             </div>

             {/* Observaciones y Recomendaciones */}
             <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-6 bg-[var(--color-primary-light)]/60 border border-[var(--color-sky)]/60 rounded-[24px]">
                   <p className="text-[11px] text-[var(--color-primary)] font-bold uppercase tracking-widest mb-3 flex items-center gap-2"><AlertTriangle className="w-4 h-4"/> Observaciones</p>
                   {editandoCita ? (
                     <textarea
                       value={editForm.observaciones}
                       onChange={e => setEditForm(f => ({ ...f, observaciones: e.target.value }))}
                       rows={4}
                       placeholder="Observaciones relevantes..."
                       className="w-full bg-white border border-[var(--color-sky)] rounded-xl p-3 text-[var(--color-muted)] text-[13px] leading-relaxed focus:outline-none focus:ring-2 focus:ring-[var(--color-sky)] resize-none"
                     />
                   ) : (
                     <p className="text-[var(--color-muted)] text-[14px] leading-relaxed font-light whitespace-pre-line">{citaDetalle.observaciones || 'No se registraron observaciones adicionales para este procedimiento.'}</p>
                   )}
                </div>
                <div className="p-6 bg-[var(--color-primary-light)]/40 border border-[var(--color-sky)]/60 rounded-[24px]">
                   <p className="text-[11px] text-[var(--color-primary)] font-bold uppercase tracking-widest mb-3 flex items-center gap-2"><Info className="w-4 h-4"/> Recomendaciones</p>
                   {editandoCita ? (
                     <textarea
                       value={editForm.recomendaciones}
                       onChange={e => setEditForm(f => ({ ...f, recomendaciones: e.target.value }))}
                       rows={4}
                       placeholder="Recomendaciones para el dueño..."
                       className="w-full bg-white border border-[var(--color-sky)] rounded-xl p-3 text-[var(--color-muted)] text-[13px] leading-relaxed focus:outline-none focus:ring-2 focus:ring-[var(--color-sky)] resize-none"
                     />
                   ) : (
                     <p className="text-[var(--color-muted)] text-[14px] leading-relaxed font-light whitespace-pre-line">{citaDetalle.recomendaciones || 'El paciente no requiere recomendaciones específicas por el momento.'}</p>
                   )}
                </div>
             </div>
          </div>
       )}
    </ModalBase>
    </>
  );
}
