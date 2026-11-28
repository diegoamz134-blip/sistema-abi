"use client";

import DateFilter from '@/components/DateFilter';
import { useDateFilter } from '@/lib/use-date-filter';
import { datedKey } from '@/lib/date-filters';
import DataError from '@/components/DataError';
import ConfirmDialog from "@/components/ConfirmDialog";
import EmptyState from "@/components/EmptyState";
import ModalBase from "@/components/ModalBase";
import Pagination from "@/components/Pagination";
import SearchInput from "@/components/SearchInput";
import Skeleton from "@/components/Skeleton";
import { fetcher } from "@/lib/fetchers";
import { supabase } from "@/lib/supabase";
import { saveInventoryArticle, WriteConflictError } from '@/lib/guarded-writes';
import type { ArticuloInventario } from "@/types";
import { motion } from "framer-motion";
import { AlertTriangle,BarChart3,Database,Loader2,Package,Pencil,Plus,Tag,Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import useSWR from "swr";


export default function InventarioPage() {
  const dateFilter = useDateFilter();
  const INVENTARIO_KEY = datedKey('inventario', dateFilter.range, 'created_at', true, { order: ['nombre', { ascending: true }] });
  const [busqueda, setBusqueda] = useState("");
  const [categoriaFiltro, setCategoriaFiltro] = useState('');
  const [stockFiltro, setStockFiltro] = useState('');
  const [paginaActual, setPaginaActual] = useState(1);
  const POR_PAGINA = 10;

  const { data, error: pageError, isLoading, mutate } = useSWR(INVENTARIO_KEY, fetcher);
  const articulos = (data || []) as ArticuloInventario[];

  // Filtrado y Paginación Local
  const articulosFiltrados = articulos.filter(a =>
    (a.nombre.toLowerCase().includes(busqueda.toLowerCase()) || a.categoria.toLowerCase().includes(busqueda.toLowerCase())) &&
    (!categoriaFiltro || a.categoria === categoriaFiltro) &&
    (!stockFiltro || (stockFiltro === 'low' ? a.cantidad <= a.stock_minimo : stockFiltro === 'empty' ? a.cantidad === 0 : a.cantidad > a.stock_minimo))
  );
  const totalArticulos = articulosFiltrados.length;
  const totalPaginas = Math.ceil(totalArticulos / POR_PAGINA);
  const paginaVisible = Math.min(paginaActual, Math.max(1, totalPaginas));
  const articulosPaginados = articulosFiltrados.slice((paginaVisible - 1) * POR_PAGINA, paginaVisible * POR_PAGINA);

  // Modales y Estados de Formulario
  const [mostrarModal, setMostrarModal] = useState(false);
  const [articuloAEliminar, setArticuloAEliminar] = useState<ArticuloInventario | null>(null);
  
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [original, setOriginal] = useState<ArticuloInventario | null>(null);
  const [nombre, setNombre] = useState("");
  const [categoria, setCategoria] = useState("Medicamento");
  const [cantidad, setCantidad] = useState<number>(0);
  const [unidadMedida, setUnidadMedida] = useState("Unidad");
  const [precioCompra, setPrecioCompra] = useState<number>(0);
  const [precioVenta, setPrecioVenta] = useState<number>(0);
  const [stockMinimo, setStockMinimo] = useState<number>(5);
  const [enviando, setEnviando] = useState(false);

  const stats = {
    total: articulos.length,
    bajoStock: articulos.filter(a => a.cantidad <= a.stock_minimo).length,
    medicamentos: articulos.filter(a => a.categoria === 'Medicamento').length,
  };

  const limpiarFormulario = () => {
    setEditandoId(null);
    setOriginal(null);
    setNombre(""); setCategoria("Medicamento"); setCantidad(0);
    setUnidadMedida("Unidad"); setPrecioCompra(0); setPrecioVenta(0); setStockMinimo(5);
  };

  const iniciarEdicion = (a: ArticuloInventario) => {
    setOriginal({ ...a });
    setEditandoId(a.id);
    setNombre(a.nombre);
    setCategoria(a.categoria);
    setCantidad(a.cantidad);
    setUnidadMedida(a.unidad_medida || "Unidad");
    setPrecioCompra(a.precio_compra || 0);
    setPrecioVenta(a.precio_venta || 0);
    setStockMinimo(a.stock_minimo);
    setMostrarModal(true);
  };

  const guardarArticulo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (enviando) return;
    if (!nombre.trim() || !Number.isSafeInteger(cantidad) || cantidad < 0 || !Number.isSafeInteger(stockMinimo) || stockMinimo < 0 || !Number.isFinite(precioCompra) || precioCompra < 0 || !Number.isFinite(precioVenta) || precioVenta < 0) {
      toast.error("Revisa el nombre, las cantidades y los precios. No se permiten valores negativos.");
      return;
    }
    setEnviando(true);

    const articuloData = {
      nombre, categoria, cantidad, unidad_medida: unidadMedida,
      precio_compra: precioCompra, precio_venta: precioVenta, stock_minimo: stockMinimo
    };

    try {
      if (editandoId) {
        if (!original) throw new WriteConflictError();
        await saveInventoryArticle(original, articuloData);
        toast.success("Artículo actualizado");
      } else {
        const { error } = await supabase.from("inventario").insert([articuloData]);
        if (error) throw error;
        toast.success("Artículo registrado");
      }
      setMostrarModal(false);
      limpiarFormulario();
      await mutate().catch(() => toast.error('El artículo se guardó. No se pudo actualizar el listado; vuelve a cargar la página.'));
    } catch (error) {
      toast.error(error instanceof WriteConflictError ? error.message : "Error al guardar el artículo");
      if (error instanceof WriteConflictError) await mutate().catch(() => toast.error('No se pudo actualizar el listado. Vuelve a cargar la página.'));
    } finally {
      setEnviando(false);
    }
  };

  const eliminarArticulo = async () => {
    if (!articuloAEliminar) return;
    try {
      const { error } = await supabase.from("inventario").delete().eq("id", articuloAEliminar.id).select('id').single();
      if (error) throw error;
      toast.success("Artículo eliminado");
      await mutate().catch(() => toast.error('El artículo se eliminó. Vuelve a cargar el listado.'));
    } catch  {
      toast.error("No se pudo eliminar. Si el artículo tiene ventas, conserva el registro y ajusta su stock.");
    } finally {
      setArticuloAEliminar(null);
    }
  };

  if (pageError) return <DataError />;

  return (
    <>
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="max-w-[1400px] mx-auto space-y-8 pb-12">
        {/* Header */}
        <div className="flex flex-col lg:flex-row lg:justify-between lg:items-end gap-6">
          <div>
            <h2 className="text-[var(--color-ink)] font-medium text-3xl tracking-tight flex items-center gap-3">
              <Package className="w-8 h-8 text-[var(--color-primary)]" />
              Inventario Clínico
            </h2>
            <p className="text-[var(--color-muted)] font-normal mt-2 text-[15px]">Control de stock de medicamentos, alimentos y suministros.</p>
          </div>
          <div className="flex flex-col md:flex-row items-center gap-4 w-full lg:w-auto">
            <SearchInput value={busqueda} onChange={(v) => { setBusqueda(v); setPaginaActual(1); }} placeholder="Buscar producto..." />
            <button onClick={() => { limpiarFormulario(); setMostrarModal(true); }} className="w-full md:w-auto bg-[var(--color-primary)] text-white px-6 h-12 rounded-xl font-medium text-[14px] shadow-sm hover:bg-[var(--color-primary-hover)] flex items-center justify-center gap-2 transition-colors">
              <Plus className="w-5 h-5" /> Nuevo Artículo
            </button>
          </div>
        </div>

        <DateFilter filter={dateFilter} label="Fecha de registro del artículo" onChange={() => setPaginaActual(1)} />
        <p className="text-xs text-[var(--color-muted)]">El filtro usa la fecha de registro. Las existencias mostradas son las actuales.</p>
        <div className="flex flex-wrap gap-3">
          <label className="text-sm">Categoría <select aria-label="Filtrar categoría" className="ml-2 border rounded-xl bg-white px-3 py-2" value={categoriaFiltro} onChange={event => { setCategoriaFiltro(event.target.value); setPaginaActual(1); }}><option value="">Todas</option>{[...new Set([...articulos.map(item => item.categoria), ...(categoriaFiltro ? [categoriaFiltro] : [])])].sort().map(category => <option key={category}>{category}</option>)}</select></label>
          <label className="text-sm">Stock <select aria-label="Filtrar stock" className="ml-2 border rounded-xl bg-white px-3 py-2" value={stockFiltro} onChange={event => { setStockFiltro(event.target.value); setPaginaActual(1); }}><option value="">Todos</option><option value="low">Bajo o agotado</option><option value="empty">Agotado</option><option value="available">Sobre el mínimo</option></select></label>
        </div>
        {/* Stats */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-white rounded-[1.5rem] p-6 border border-[var(--color-border)] shadow-sm flex items-center gap-5">
             <div className="w-14 h-14 rounded-full bg-[var(--color-cream)] flex items-center justify-center text-[var(--color-muted)] border border-[var(--color-border)]">
                <Database className="w-6 h-6" />
             </div>
             <div>
                <p className="text-[13px] text-[var(--color-muted)] font-medium uppercase tracking-wide">Total de Productos</p>
                <h4 className="text-2xl font-bold text-[var(--color-ink)] mt-0.5">{isLoading ? "-" : stats.total}</h4>
             </div>
          </div>
          <div className="bg-white rounded-[1.5rem] p-6 border border-[var(--color-border)] shadow-sm flex items-center gap-5">
             <div className="w-14 h-14 rounded-full bg-[var(--color-danger-soft)] flex items-center justify-center text-[var(--color-danger)] border border-[var(--color-border)]">
                <AlertTriangle className="w-6 h-6" />
             </div>
             <div>
                <p className="text-[13px] text-[var(--color-muted)] font-medium uppercase tracking-wide">Stock Crítico</p>
                <h4 className="text-2xl font-bold text-[var(--color-danger)] mt-0.5">{isLoading ? "-" : stats.bajoStock}</h4>
             </div>
          </div>
          <div className="bg-white rounded-[1.5rem] p-6 border border-[var(--color-border)] shadow-sm flex items-center gap-5">
             <div className="w-14 h-14 rounded-full bg-[var(--color-primary-light)] flex items-center justify-center text-[var(--color-primary)] border border-[var(--color-sky)]">
                <BarChart3 className="w-6 h-6" />
             </div>
             <div>
                <p className="text-[13px] text-[var(--color-muted)] font-medium uppercase tracking-wide">Medicamentos</p>
                <h4 className="text-2xl font-bold text-[var(--color-ink)] mt-0.5">{isLoading ? "-" : stats.medicamentos}</h4>
             </div>
          </div>
        </div>

        {/* Listado */}
        <div className="bg-white rounded-[1.5rem] border border-[var(--color-border)] shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[var(--color-cream)] border-b border-[var(--color-border)]">
                  <th className="px-6 py-4 text-[13px] font-medium text-[var(--color-muted)] uppercase tracking-wider">Producto</th>
                  <th className="px-6 py-4 text-[13px] font-medium text-[var(--color-muted)] uppercase tracking-wider">Categoría</th>
                  <th className="px-6 py-4 text-[13px] font-medium text-[var(--color-muted)] uppercase tracking-wider">Stock</th>
                  <th className="px-6 py-4 text-[13px] font-medium text-[var(--color-muted)] uppercase tracking-wider">P. Compra</th>
                  <th className="px-6 py-4 text-[13px] font-medium text-[var(--color-muted)] uppercase tracking-wider">P. Venta</th>
                  <th className="px-6 py-4 text-[13px] font-medium text-[var(--color-muted)] uppercase tracking-wider text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)]">
                {isLoading ? (
                  [...Array(5)].map((_, i) => (
                    <tr key={i}>
                      <td colSpan={5} className="px-6 py-4"><Skeleton className="h-10 w-full rounded-lg" /></td>
                    </tr>
                  ))
                ) : articulosPaginados.length === 0 ? (
                  <tr>
                    <td colSpan={5}>
                      <EmptyState title="Inventario Vacío" description="No se encontraron artículos con esos criterios." />
                    </td>
                  </tr>
                ) : (
                  articulosPaginados.map((articulo) => (
                    <tr key={articulo.id} className="hover:bg-[var(--color-cream)] transition-colors">
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <div className={`w-10 h-10 rounded-lg flex items-center justify-center border ${articulo.cantidad <= articulo.stock_minimo ? 'bg-[var(--color-danger-soft)] border-[var(--color-border)] text-[var(--color-danger)]' : 'bg-[var(--color-cream)] border-[var(--color-border)] text-[var(--color-muted)]'}`}>
                            <Tag className="w-5 h-5" />
                          </div>
                          <div>
                            <p className="font-medium text-[var(--color-ink)] text-sm">{articulo.nombre}</p>
                            <p className="text-xs text-[var(--color-muted)] mt-0.5">Mínimo: {articulo.stock_minimo}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <span className="px-3 py-1 bg-[var(--color-neutral-soft)] text-[var(--color-muted)] rounded-md text-xs font-medium">{articulo.categoria}</span>
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-2">
                          <span className={`font-semibold ${articulo.cantidad <= articulo.stock_minimo ? 'text-[var(--color-danger)]' : 'text-[var(--color-ink)]'}`}>
                            {articulo.cantidad}
                          </span>
                          <span className="text-xs text-[var(--color-muted)]">{articulo.unidad_medida}</span>
                        </div>
                      </td>
                      <td className="px-6 py-4 text-xs font-normal text-[var(--color-muted)]">
                        S/ {articulo.precio_compra?.toFixed(2) || '0.00'}
                      </td>
                      <td className="px-6 py-4 font-medium text-[var(--color-primary)]">
                        S/ {articulo.precio_venta?.toFixed(2) || '0.00'}
                      </td>
                      <td className="px-6 py-4 text-right">
                        <div className="flex justify-end gap-2">
                          <button aria-label={`Editar ${articulo.nombre}`} onClick={() => iniciarEdicion(articulo)} className="p-2 text-[var(--color-muted)] hover:text-[var(--color-primary)] hover:bg-[var(--color-primary-light)] rounded-lg transition-colors">
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button aria-label={`Eliminar ${articulo.nombre}`} onClick={() => setArticuloAEliminar(articulo)} className="p-2 text-[var(--color-muted)] hover:text-[var(--color-danger)] hover:bg-[var(--color-danger-soft)] rounded-lg transition-colors">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {totalPaginas > 1 && (
            <div className="p-4 border-t border-[var(--color-border)]">
              <Pagination paginaActual={paginaVisible} totalPaginas={totalPaginas} onPageChange={setPaginaActual} />
            </div>
          )}
        </div>
      </motion.div>

      {/* Modal Formulario */}
      <ModalBase open={mostrarModal} onClose={() => setMostrarModal(false)} maxWidth="max-w-[600px]">
        <div className="flex items-center gap-4 mb-6">
          <div className="w-12 h-12 rounded-xl bg-[var(--color-primary-light)] flex items-center justify-center text-[var(--color-primary)] border border-white shadow-sm">
            {editandoId ? <Pencil className="w-6 h-6" /> : <Package className="w-6 h-6" />}
          </div>
          <div>
            <h3 className="text-[var(--color-ink)] font-medium text-xl">{editandoId ? "Editar Artículo" : "Registrar Artículo"}</h3>
            <p className="text-[13px] text-[var(--color-muted)] mt-1">Completa los datos del producto en inventario.</p>
          </div>
        </div>

        <form onSubmit={guardarArticulo} className="space-y-5">
          <div>
            <label className="text-xs font-medium text-[var(--color-muted)] mb-1.5 block">Nombre del Producto</label>
            <input type="text" required value={nombre} onChange={(e) => setNombre(e.target.value)} className="w-full h-11 bg-white border border-[var(--color-border)] rounded-xl px-4 text-[var(--color-ink)] text-sm focus:border-[var(--color-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--color-primary)] transition-all" placeholder="Ej: Vacuna Sextuple" />
          </div>
          
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-medium text-[var(--color-muted)] mb-1.5 block">Categoría</label>
              <select value={categoria} onChange={(e) => setCategoria(e.target.value)} className="w-full h-11 bg-white border border-[var(--color-border)] rounded-xl px-4 text-[var(--color-ink)] text-sm focus:border-[var(--color-primary)] focus:outline-none transition-all">
                <option>Medicamento</option>
                <option>Alimento</option>
                <option>Accesorio</option>
                <option>Insumo Médico</option>
                <option>Vacuna</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-[var(--color-muted)] mb-1.5 block">Unidad de Medida</label>
              <select value={unidadMedida} onChange={(e) => setUnidadMedida(e.target.value)} className="w-full h-11 bg-white border border-[var(--color-border)] rounded-xl px-4 text-[var(--color-ink)] text-sm focus:border-[var(--color-primary)] focus:outline-none transition-all">
                <option>Unidad</option>
                <option>Caja</option>
                <option>Frasco</option>
                <option>Dosis</option>
                <option>Kg</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-medium text-[var(--color-muted)] mb-1.5 block">Cantidad Actual</label>
              <input type="number" min="0" required value={cantidad} onChange={(e) => setCantidad(Number(e.target.value))} className="w-full h-11 bg-white border border-[var(--color-border)] rounded-xl px-4 text-[var(--color-ink)] text-sm focus:border-[var(--color-primary)] focus:outline-none transition-all" />
            </div>
            <div>
              <label className="text-xs font-medium text-[var(--color-muted)] mb-1.5 block">Stock Mínimo</label>
              <input type="number" min="0" required value={stockMinimo} onChange={(e) => setStockMinimo(Number(e.target.value))} className="w-full h-11 bg-white border border-[var(--color-border)] rounded-xl px-4 text-[var(--color-ink)] text-sm focus:border-[var(--color-primary)] focus:outline-none transition-all" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-medium text-[var(--color-muted)] mb-1.5 block">Precio Compra (S/)</label>
              <input type="number" min="0" step="0.01" value={precioCompra} onChange={(e) => setPrecioCompra(Number(e.target.value))} className="w-full h-11 bg-white border border-[var(--color-border)] rounded-xl px-4 text-[var(--color-ink)] text-sm focus:border-[var(--color-primary)] focus:outline-none transition-all" />
            </div>
            <div>
              <label className="text-xs font-medium text-[var(--color-muted)] mb-1.5 block">Precio Venta (S/)</label>
              <input type="number" min="0" step="0.01" value={precioVenta} onChange={(e) => setPrecioVenta(Number(e.target.value))} className="w-full h-11 bg-white border border-[var(--color-border)] rounded-xl px-4 text-[var(--color-ink)] text-sm focus:border-[var(--color-primary)] focus:outline-none transition-all" />
            </div>
          </div>

          <button type="submit" disabled={enviando} className="w-full h-12 bg-[var(--color-primary)] text-white rounded-xl font-medium mt-4 shadow-sm hover:bg-[var(--color-primary-hover)] transition-colors disabled:opacity-50 flex justify-center items-center">
            {enviando ? <Loader2 className="w-5 h-5 animate-spin" /> : "Guardar Producto"}
          </button>
        </form>
      </ModalBase>

      {/* Modal Confirmación Eliminación */}
      <ConfirmDialog
        open={!!articuloAEliminar}
        onClose={() => setArticuloAEliminar(null)}
        onConfirm={eliminarArticulo}
        icon={<Trash2 className="w-8 h-8 text-[var(--color-danger)]" />}
        title="¿Eliminar Producto?"
        message={<>Estás a punto de borrar <strong>{articuloAEliminar?.nombre}</strong> del inventario. Esta acción no se puede deshacer.</>}
        confirmText="Eliminar"
        cancelText="Cancelar"
        confirmColor="rose"
      />
    </>
  );
}
