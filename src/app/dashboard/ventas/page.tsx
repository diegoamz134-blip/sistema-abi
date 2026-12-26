"use client";

import DateFilter from '@/components/DateFilter';
import Pagination from '@/components/Pagination';
import { useDateFilter } from '@/lib/use-date-filter';
import { datedKey } from '@/lib/date-filters';
import DataError from '@/components/DataError';
import EmptyState from "@/components/EmptyState";
import ModalBase from "@/components/ModalBase";
import PetAutocomplete from "@/components/PetAutocomplete";
import { formatDateTime } from "@/lib/dates";
import { fetcher } from "@/lib/fetchers";
import { registerSale, restorePendingSale } from "@/lib/sales";
import { errorMessage, isDatabaseRejection } from '@/lib/errors';
import { supabase } from "@/lib/supabase";
import type { ArticuloInventario,Venta,VentaDetalle } from "@/types";
import { motion } from "framer-motion";
import { Banknote,Check,FileText,Package,Plus,Printer,Search,Stethoscope,Trash2 } from "lucide-react";
import { useMemo,useRef,useState } from "react";
import { toast } from "sonner";
import useSWR from "swr";

const INVENTARIO_KEY = 'inventario:{"order":["nombre",{"ascending":true}]}';

export default function VentasPage() {
  const dateFilter = useDateFilter();
  const [pagoFiltro, setPagoFiltro] = useState('');
  const [paginaActual, setPaginaActual] = useState(1);
  const VENTAS_KEY = datedKey('ventas', dateFilter.range, 'fecha', true, { order: ['fecha', { ascending: false }], ...(pagoFiltro ? { eq: ['metodo_pago', pagoFiltro] } : {}) });
  const { error: ventasError, data: ventasData, isLoading: ventasLoading, mutate: mutateVentas } = useSWR(VENTAS_KEY, fetcher);
  const { error: inventarioError, data: inventarioData, mutate: mutateInventario } = useSWR(INVENTARIO_KEY, fetcher);

  const ventas = useMemo(() => (ventasData || []) as Venta[], [ventasData]);
  const inventario = useMemo(() => (inventarioData || []) as ArticuloInventario[], [inventarioData]);

  const [modalAbierto, setModalAbierto] = useState(false);
  const [busqueda, setBusqueda] = useState("");

  const ventasFiltradas = useMemo(() => {
    return ventas.filter(v => 
      v.mascota.toLowerCase().includes(busqueda.toLowerCase()) || 
      v.dueno.toLowerCase().includes(busqueda.toLowerCase())
    );
  }, [ventas, busqueda]);

  const totalPaginas = Math.ceil(ventasFiltradas.length / 10);
  const paginaVisible = Math.min(paginaActual, Math.max(1, totalPaginas));
  const ventasPaginadas = ventasFiltradas.slice((paginaVisible - 1) * 10, paginaVisible * 10);

  const abrirModal = () => setModalAbierto(true);
  const cerrarModal = () => setModalAbierto(false);

  const imprimirTicket = async (venta: Venta) => {
    try {
    const { data: detalles, error } = await supabase.from('venta_detalles').select('*').eq('venta_id', venta.id);
    if (error || !detalles?.length) throw new Error('No hay detalles de la venta.');

    const { jsPDF } = await import("jspdf/dist/jspdf.umd.js");
    const doc = new jsPDF({ format: [80, Math.max(200, 140 + detalles.reduce((height, item) => height + 6 + Math.ceil(String(item.concepto).length / 22) * 4, 0))] }); // Formato ticket 80mm

    let currentY = 10;

    // Cargar Logo
    const img = new Image();
    await new Promise<void>((resolve) => {
      img.onload = () => resolve();
      img.onerror = () => resolve(); // Continuar aunque falle
      img.src = '/icons/logo-alvarez-exotico.png';
    });

    if (img.complete && img.naturalHeight !== 0) {
      const logoWidth = 42;
      const logoHeight = logoWidth * img.naturalHeight / img.naturalWidth;
      doc.addImage(img, 'PNG', (80 - logoWidth) / 2, 5, logoWidth, logoHeight, undefined, 'FAST');
      currentY = 10 + logoHeight;
    }

    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.text("Clínica Veterinaria", 40, currentY, { align: "center" });
    currentY += 5;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.text("Dra. Tamara Abigail Alvarez Flores", 40, currentY, { align: "center" });
    currentY += 5;
    
    doc.setLineDashPattern([1, 1], 0);
    doc.line(5, currentY, 75, currentY);
    doc.setLineDashPattern([], 0);
    currentY += 5;

    doc.text(`Fecha (Lima): ${formatDateTime(venta.fecha)}`, 5, currentY);
    currentY += 5;
    doc.text(`Cliente: ${venta.dueno}`, 5, currentY);
    currentY += 5;
    doc.text(`Paciente: ${venta.mascota}`, 5, currentY);
    currentY += 5;
    
    doc.line(5, currentY, 75, currentY);
    currentY += 5;
    
    doc.setFont("helvetica", "bold");
    doc.text("CANT", 5, currentY);
    doc.text("DESCRIPCIÓN", 20, currentY);
    doc.text("SUBT", 65, currentY);
    doc.setFont("helvetica", "normal");
    
    let y = currentY + 5;
    detalles.forEach((det: VentaDetalle) => {
      doc.text(`${det.cantidad}`, 5, y);
      const desc = doc.splitTextToSize(det.concepto, 40);
      doc.text(desc, 20, y);
      doc.text(`S/ ${det.subtotal.toFixed(2)}`, 65, y);
      y += desc.length * 4 + 2;
    });

    doc.line(5, y, 75, y);
    y += 5;
    
    doc.setFontSize(11);
    doc.setFont("helvetica", "bold");
    doc.text(`TOTAL: S/ ${venta.total.toFixed(2)}`, 65, y, { align: "right" });
    y += 8;
    
    doc.setFontSize(8);
    doc.setFont("helvetica", "normal");
    doc.text(`Método: ${venta.metodo_pago}`, 5, y);
    y += 10;
    
    doc.text("¡Gracias por su preferencia!", 40, y, { align: "center" });

    doc.save(`Ticket_Venta_${venta.id.slice(0,6)}.pdf`);

    } catch { toast.error('No se pudo generar el ticket. Intenta nuevamente.'); }
  };

  if (ventasError || inventarioError) return <DataError />;

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6 w-full min-w-0">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold text-[var(--color-ink)] tracking-tight">Punto de Venta</h1>
          <p className="text-[var(--color-muted)] text-sm md:text-base mt-1">Registra cobros y administra tus ingresos</p>
        </div>
        <button
          onClick={abrirModal}
          className="bg-[var(--color-primary)] hover:bg-[var(--color-primary-hover)] text-white px-5 py-2.5 rounded-xl text-sm font-medium transition-all shadow-sm flex items-center gap-2"
        >
          <Plus size={18} />
          Nueva Venta
        </button>
      </div>

      <DateFilter filter={dateFilter} label="Fecha de venta" onChange={() => setPaginaActual(1)} />
      <div className="flex flex-wrap gap-3 items-center justify-between">
        <label className="text-sm">Método de pago <select aria-label="Filtrar método de pago" className="ml-2 border rounded-xl px-3 py-2 bg-white" value={pagoFiltro} onChange={event => { setPagoFiltro(event.target.value); setPaginaActual(1); }}><option value="">Todos</option>{['Efectivo','Tarjeta','Transferencia','Yape','Plin'].map(method => <option key={method}>{method}</option>)}</select></label>
        <p role="status" className="text-sm text-[var(--color-muted)]">{ventasFiltradas.length} ventas · Total del filtro: S/ {ventasFiltradas.reduce((total, sale) => total + Number(sale.total), 0).toFixed(2)}</p>
      </div>
      <div className="bg-white p-4 rounded-2xl shadow-sm border border-[var(--color-border)] flex items-center gap-3">
        <Search className="text-[var(--color-muted)] w-5 h-5 ml-2" />
        <input
          type="text"
          placeholder="Buscar por dueño o mascota..."
          value={busqueda}
          onChange={e => { setBusqueda(e.target.value); setPaginaActual(1); }}
          className="flex-1 bg-transparent border-none focus:outline-none text-[var(--color-ink)] placeholder:text-[var(--color-muted)] text-sm"
        />
      </div>

      <div className="bg-white border border-[var(--color-border)] rounded-[1.5rem] overflow-hidden shadow-sm w-full min-w-0">
        <div className="w-full overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[var(--color-cream)] border-b border-[var(--color-border)]">
                <th className="py-4 px-6 text-xs font-semibold text-[var(--color-muted)] uppercase tracking-wider">Fecha y hora (Lima)</th>
                <th className="py-4 px-6 text-xs font-semibold text-[var(--color-muted)] uppercase tracking-wider">Cliente / Mascota</th>
                <th className="py-4 px-6 text-xs font-semibold text-[var(--color-muted)] uppercase tracking-wider">Método Pago</th>
                <th className="py-4 px-6 text-xs font-semibold text-[var(--color-muted)] uppercase tracking-wider">Total</th>
                <th className="py-4 px-6 text-xs font-semibold text-[var(--color-muted)] uppercase tracking-wider text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {ventasLoading ? (
                <tr><td colSpan={5} className="p-10 text-center text-[var(--color-muted)]">Cargando ventas...</td></tr>
              ) : ventasFiltradas.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-0">
                    <EmptyState 
                      title="No hay ventas registradas" 
                      description={busqueda ? "No encontramos coincidencias para tu búsqueda." : "Crea tu primera venta para empezar a llevar el control."} 
                    />
                  </td>
                </tr>
              ) : (
                ventasPaginadas.map((venta) => (
                  <tr key={venta.id} className="hover:bg-[var(--color-cream)]/50 transition-colors">
                    <td className="py-4 px-6 text-sm text-[var(--color-muted)]">
                      <time dateTime={venta.fecha} className="whitespace-nowrap">{formatDateTime(venta.fecha)}</time>
                    </td>
                    <td className="py-4 px-6">
                      <div className="flex flex-col">
                        <span className="text-sm font-medium text-[var(--color-ink)]">{venta.dueno}</span>
                        <span className="text-xs text-[var(--color-muted)]">{venta.mascota}</span>
                      </div>
                    </td>
                    <td className="py-4 px-6 text-sm text-[var(--color-ink)]">
                      <span className="inline-flex items-center px-2 py-1 rounded-md bg-[var(--color-neutral-soft)] text-[var(--color-muted)] text-xs font-medium">
                        {venta.metodo_pago}
                      </span>
                    </td>
                    <td className="py-4 px-6 text-sm font-bold text-[var(--color-success)]">
                      S/ {venta.total.toFixed(2)}
                    </td>
                    <td className="py-4 px-6 text-right">
                      <button
                        onClick={() => imprimirTicket(venta)}
                        className="p-2 text-[var(--color-muted)] hover:text-[var(--color-primary)] hover:bg-[var(--color-primary-light)] rounded-lg transition-colors inline-flex"
                        title="Imprimir Ticket"
                      >
                        <Printer size={18} />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Pagination paginaActual={paginaVisible} totalPaginas={totalPaginas} onPageChange={setPaginaActual} />
      {modalAbierto && <NuevaVentaModal
        open={modalAbierto}
        onClose={cerrarModal}
        inventario={inventario}
        onSuccess={() => { void mutateVentas(); void mutateInventario(); cerrarModal(); }}
      />}
    </motion.div>
  );
}

// ----------------------------------------------------
// Modal de Nueva Venta
// ----------------------------------------------------

type PendingSale = Parameters<typeof registerSale>[0];
function loadPendingSale(): PendingSale | null {
  try {
    return restorePendingSale(JSON.parse(sessionStorage.getItem('clinic-pending-sale') || 'null'));
  } catch { return null; }
}

function NuevaVentaModal({ open, onClose, inventario, onSuccess }: { open: boolean, onClose: () => void, inventario: ArticuloInventario[], onSuccess: () => void }) {
  const [pendingSale, setPendingSale] = useState(loadPendingSale);
  const [mascota, setMascota] = useState(pendingSale?.mascota || "");
  const [dueno, setDueno] = useState(pendingSale?.dueno || "");
  const [metodoPago, setMetodoPago] = useState(pendingSale?.metodoPago || "Efectivo");
  const [esConsumidorFinal, setEsConsumidorFinal] = useState(false);

  const toggleConsumidorFinal = (checked: boolean) => {
    setEsConsumidorFinal(checked);
    if (checked) {
      setMascota("General");
      setDueno("Consumidor Final");
    } else {
      setMascota("");
      setDueno("");
    }
  };

  // Formularios de detalle
  type TipoItem = "Servicio" | "Producto";
  const [tipoItem, setTipoItem] = useState<TipoItem>("Servicio");
  
  // Estado para Servicio
  const [conceptoServicio, setConceptoServicio] = useState("");
  const [precioServicio, setPrecioServicio] = useState("");
  
  // Estado para Producto
  const [productoSeleccionado, setProductoSeleccionado] = useState("");
  const [cantidadProducto, setCantidadProducto] = useState("1");

  // Lista temporal
  const [detalles, setDetalles] = useState<Omit<VentaDetalle, 'id' | 'venta_id'>[]>(pendingSale?.detalles || []);
  const [guardando, setGuardando] = useState(false);
  const processing = useRef(false);

  const total = detalles.reduce((acc, d) => acc + d.subtotal, 0);

  const agregarServicio = () => {
    if (!conceptoServicio || !precioServicio) return toast.error("Ingresa el concepto y precio");
    const p = parseFloat(precioServicio);
    if (!Number.isFinite(p) || p <= 0 || p > 99999999.99) return toast.error("Precio inválido");
    
    setDetalles([...detalles, { concepto: conceptoServicio.trim(), cantidad: 1, precio_compra: 0, precio_unitario: Math.round(p * 100) / 100, subtotal: Math.round(p * 100) / 100 }]);
    setConceptoServicio("");
    setPrecioServicio("");
  };

  const agregarProducto = () => {
    if (!productoSeleccionado) return toast.error("Selecciona un producto");
    const prod = inventario.find(i => i.id === productoSeleccionado);
    if (!prod) return;
    
    const cant = Number(cantidadProducto);
    if (!Number.isSafeInteger(cant) || cant <= 0) return toast.error("Cantidad inválida");
    const enCarrito = detalles.filter(d => d.articulo_id === prod.id).reduce((sum, d) => sum + d.cantidad, 0);
    if (cant + enCarrito > prod.cantidad) return toast.error(`Solo hay ${prod.cantidad - enCarrito} unidades disponibles`);
    
    const precio = prod.precio_venta || 0;
    if (precio <= 0) return toast.error("Configura el precio de venta del producto antes de venderlo");
    
    setDetalles([...detalles, { 
      concepto: prod.nombre, 
      articulo_id: prod.id,
      cantidad: cant, 
      precio_compra: prod.precio_compra || 0,
      precio_unitario: precio, 
      subtotal: cant * precio 
    }]);
    
    setProductoSeleccionado("");
    setCantidadProducto("1");
  };

  const eliminarDetalle = (index: number) => {
    const nuevos = [...detalles];
    nuevos.splice(index, 1);
    setDetalles(nuevos);
  };

  const procesarVenta = async () => {
    if (processing.current) return;
    if (!mascota.trim() || !dueno.trim()) return toast.error('Debes seleccionar una mascota y dueño');
    if (!detalles.length) return toast.error('Agrega al menos un servicio o producto');
    processing.current = true;
    setGuardando(true);
    const sale = pendingSale || { mascota, dueno, metodoPago, detalles, solicitudId: crypto.randomUUID() };
    setPendingSale(sale);
    try { sessionStorage.setItem('clinic-pending-sale', JSON.stringify(sale)); } catch { /* In-memory retries remain available. */ }
    try {
      await registerSale(sale);
      setPendingSale(null);
      try { sessionStorage.removeItem('clinic-pending-sale'); } catch { /* Optional browser storage. */ }
      toast.success('Venta procesada con éxito');
      onSuccess();
    } catch (error) {
      // A database rejection confirms rollback. A lost response must reuse the request.
      if (isDatabaseRejection(error)) {
        setPendingSale(null);
        try { sessionStorage.removeItem('clinic-pending-sale'); } catch { /* Optional browser storage. */ }
      }
      toast.error(errorMessage(error, 'No se confirmó la venta. Reintenta para verificar el resultado.'));
    } finally {
      processing.current = false;
      setGuardando(false);
    }
  };

  return (
    <ModalBase open={open} onClose={() => {
      if (guardando || pendingSale) { toast.error('Confirma la venta con Reintentar antes de cerrar. Así evitamos cobrarla dos veces.'); return; }
      onClose();
    }} maxWidth="max-w-4xl">
      {pendingSale && <p role="status" className="mb-4 rounded-xl bg-[var(--color-warning-soft)] p-3 text-sm text-[var(--color-primary)]">Venta pendiente de confirmación. Reintenta para verificar el resultado sin duplicar el cobro.</p>}
      <div className="mb-6 flex items-center gap-3">
        <div className="w-12 h-12 rounded-xl bg-[var(--color-primary-light)] text-[var(--color-primary)] flex items-center justify-center shrink-0">
          <Banknote size={24} />
        </div>
        <div>
          <h2 className="text-2xl font-bold text-[var(--color-ink)]">Registrar Venta</h2>
          <p className="text-[var(--color-muted)] text-sm">Crea una nueva venta y genera un ticket</p>
        </div>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 w-full min-w-0">
        
        {/* Lado Izquierdo: Formulario de entrada */}
        <fieldset disabled={guardando || Boolean(pendingSale)} className="space-y-6 min-w-0">
          {/* Cliente */}
          <div className="bg-[var(--color-cream)] p-4 rounded-xl border border-[var(--color-border)] space-y-4">
             <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[var(--color-ink)] flex items-center gap-2">
                  1. Cliente
                </h3>
                <label className="flex items-center gap-2 text-xs font-medium text-[var(--color-muted)] cursor-pointer">
                  <input 
                    type="checkbox" 
                    checked={esConsumidorFinal} 
                    onChange={(e) => toggleConsumidorFinal(e.target.checked)}
                    className="rounded border-[var(--color-border-strong)] text-[var(--color-primary)] focus:ring-[var(--color-primary)] w-4 h-4 cursor-pointer"
                  />
                  Consumidor Final
                </label>
             </div>
             {!esConsumidorFinal ? (
               <PetAutocomplete 
                 value={mascota}
                 onChange={(val) => setMascota(val)}
                 onSelectPet={(n, d) => { setMascota(n); setDueno(d); }}
                 placeholder="Busca una mascota..."
               />
             ) : (
               <div className="text-sm text-[var(--color-muted)] bg-white border border-[var(--color-border)] px-4 py-2.5 rounded-xl">
                 Venta a nombre de <strong className="text-[var(--color-ink)]">Consumidor Final</strong>
               </div>
             )}
          </div>

          {/* Agregar Ítems */}
          <div className="bg-[var(--color-cream)] p-4 rounded-xl border border-[var(--color-border)] space-y-4">
             <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[var(--color-ink)]">2. Agregar Ítems</h3>
                <div className="flex bg-white rounded-lg p-1 shadow-sm border border-[var(--color-border-strong)]">
                  <button type="button" onClick={() => setTipoItem("Servicio")} className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${tipoItem === "Servicio" ? 'bg-[var(--color-primary)] text-white' : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'}`}>Servicio</button>
                  <button type="button" onClick={() => setTipoItem("Producto")} className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${tipoItem === "Producto" ? 'bg-[var(--color-primary)] text-white' : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'}`}>Producto</button>
                </div>
             </div>

             {tipoItem === "Servicio" ? (
               <div className="space-y-3">
                 <div>
                   <label className="block text-xs font-medium text-[var(--color-muted)] mb-1">Concepto</label>
                   <input type="text" placeholder="Ej: Consulta General" value={conceptoServicio} onChange={e=>setConceptoServicio(e.target.value)} className="w-full bg-white border border-[var(--color-border-strong)] rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-[var(--color-primary)]" />
                 </div>
                 <div className="flex gap-2">
                    <div className="flex-1">
                      <label className="block text-xs font-medium text-[var(--color-muted)] mb-1">Precio (S/)</label>
                      <input type="number" step="0.01" value={precioServicio} onChange={e=>setPrecioServicio(e.target.value)} className="w-full bg-white border border-[var(--color-border-strong)] rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-[var(--color-primary)]" />
                    </div>
                    <button type="button" onClick={agregarServicio} className="mt-5 bg-[var(--color-primary)] text-white px-4 rounded-xl text-sm font-medium hover:bg-[var(--color-primary)] transition-colors flex items-center gap-2">
                       Añadir <Plus size={16}/>
                    </button>
                 </div>
               </div>
             ) : (
               <div className="space-y-3">
                 <div>
                   <label className="block text-xs font-medium text-[var(--color-muted)] mb-1">Producto del Inventario</label>
                   <select value={productoSeleccionado} onChange={e=>setProductoSeleccionado(e.target.value)} className="w-full bg-white border border-[var(--color-border-strong)] rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-[var(--color-primary)]">
                     <option value="">-- Seleccionar Producto --</option>
                     {inventario.filter(i => i.cantidad > 0).map(item => (
                       <option key={item.id} value={item.id}>{item.nombre} (Disp: {item.cantidad} | Precio: S/ {item.precio_venta || 0})</option>
                     ))}
                   </select>
                 </div>
                 <div className="flex gap-2">
                    <div className="flex-1">
                      <label className="block text-xs font-medium text-[var(--color-muted)] mb-1">Cantidad</label>
                      <input type="number" min="1" value={cantidadProducto} onChange={e=>setCantidadProducto(e.target.value)} className="w-full bg-white border border-[var(--color-border-strong)] rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-[var(--color-primary)]" />
                    </div>
                    <button type="button" onClick={agregarProducto} className="mt-5 bg-[var(--color-primary)] text-white px-4 rounded-xl text-sm font-medium hover:bg-[var(--color-primary)] transition-colors flex items-center gap-2">
                       Añadir <Plus size={16}/>
                    </button>
                 </div>
               </div>
             )}
          </div>
        </fieldset>

        {/* Lado Derecho: Resumen / Carrito */}
        <div className="bg-white rounded-2xl border border-[var(--color-border)] shadow-[0_4px_24px_rgba(0,0,0,0.02)] flex flex-col overflow-hidden h-[450px]">
           <div className="bg-[var(--color-cream)] border-b border-[var(--color-border)] p-4">
             <h3 className="font-semibold text-[var(--color-ink)] flex items-center gap-2"><FileText size={18} className="text-[var(--color-muted)]"/> Resumen de Venta</h3>
           </div>
           
           <div className="flex-1 overflow-y-auto p-4 space-y-3 custom-scrollbar">
             {detalles.length === 0 ? (
               <div className="h-full flex flex-col items-center justify-center text-[var(--color-muted)] space-y-2">
                 <Package size={32} opacity={0.5}/>
                 <p className="text-sm">No hay ítems en la venta</p>
               </div>
             ) : (
               detalles.map((d, idx) => (
                 <div key={idx} className="flex items-center justify-between bg-white border border-[var(--color-border)] p-3 rounded-xl shadow-sm">
                   <div className="flex items-center gap-3">
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${d.articulo_id ? 'bg-[var(--color-warning-soft)] text-[var(--color-primary)]' : 'bg-[var(--color-success-soft)] text-[var(--color-success)]'}`}>
                         {d.articulo_id ? <Package size={16}/> : <Stethoscope size={16}/>}
                      </div>
                      <div>
                        <p className="text-sm font-medium text-[var(--color-ink)] leading-tight">{d.concepto}</p>
                        <p className="text-xs text-[var(--color-muted)] mt-0.5">{d.cantidad} x S/ {d.precio_unitario.toFixed(2)}</p>
                      </div>
                   </div>
                   <div className="flex items-center gap-3">
                      <span className="text-sm font-bold text-[var(--color-success)]">S/ {d.subtotal.toFixed(2)}</span>
                      <button disabled={guardando || Boolean(pendingSale)} onClick={() => eliminarDetalle(idx)} className="text-[var(--color-danger)] hover:text-[var(--color-danger)] hover:bg-[var(--color-danger-soft)] p-1.5 rounded-lg transition-colors"><Trash2 size={16}/></button>
                   </div>
                 </div>
               ))
             )}
           </div>

           {/* Total y Checkout */}
           <div className="bg-[var(--color-cream)] border-t border-[var(--color-border)] p-5 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-[var(--color-muted)] font-medium">Método de Pago:</span>
                <select disabled={guardando || Boolean(pendingSale)} value={metodoPago} onChange={e=>setMetodoPago(e.target.value)} className="bg-white border border-[var(--color-border-strong)] rounded-lg px-2 py-1 text-sm font-medium text-[var(--color-ink)] focus:outline-none focus:border-[var(--color-primary)]">
                  <option>Efectivo</option>
                  <option>Transferencia</option>
                  <option>Tarjeta</option>
                  <option>Yape</option>
                  <option>Plin</option>
                </select>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-lg font-bold text-[var(--color-ink)]">Total a cobrar:</span>
                <span className="text-2xl font-black text-[var(--color-success)]">S/ {total.toFixed(2)}</span>
              </div>
              <button 
                onClick={procesarVenta} 
                disabled={detalles.length === 0 || guardando}
                className="w-full bg-[var(--color-primary)] hover:bg-[var(--color-primary-hover)] disabled:bg-[var(--color-mist)] disabled:cursor-not-allowed text-white py-3 rounded-xl font-bold text-sm transition-all shadow-sm flex items-center justify-center gap-2"
              >
                {guardando ? 'Procesando...' : pendingSale ? 'Reintentar confirmación' : <><Check size={18}/> Procesar y Cobrar</>}
              </button>
           </div>
        </div>

      </div>
    </ModalBase>
  );
}
