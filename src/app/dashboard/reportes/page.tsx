"use client";

import DateFilter from '@/components/DateFilter';
import { useDateFilter } from '@/lib/use-date-filter';
import { dateBuckets, datedKey, inDateRange } from '@/lib/date-filters';
import { saleDetailsFor } from '@/lib/report-data';
import DataError from '@/components/DataError';
import Skeleton from "@/components/Skeleton";
import { fetcher } from "@/lib/fetchers";
import type { Cita,Paciente,Venta,VentaDetalle } from "@/types";
import { AnimatePresence,motion } from "framer-motion";
import { Banknote,BarChart3,CalendarCheck,CreditCard,Package,PawPrint,Stethoscope,TrendingUp,Users,Wallet } from "lucide-react";
import { useMemo,useState } from "react";
import {
Area,
AreaChart,
Bar,
BarChart,
CartesianGrid,
Cell,
Legend,
Pie,
PieChart,
ResponsiveContainer,
Tooltip,
XAxis,YAxis
} from "recharts";
import useSWR from "swr";

const COLORES_ESPECIE = ['var(--color-primary)', 'var(--color-sky)', 'var(--color-sage)', 'var(--color-mist)', 'var(--color-muted)'];
const COLORES_FINANZAS = ['var(--color-primary)', 'var(--color-sage)', 'var(--color-sky)', 'var(--color-mist)', 'var(--color-muted)'];

// Custom tooltip elegante
const CustomTooltip = ({ active, payload, label }: { active?: boolean; payload?: { name: string; value: number | string; color?: string }[]; label?: string | number }) => {
  if (active && payload && payload.length) {
    return (
      <div className="bg-white border border-[var(--color-border)] rounded-2xl px-4 py-3 shadow-lg text-sm">
        <p className="font-semibold text-[var(--color-ink)] mb-1">{label}</p>
        {payload.map((entry, i: number) => (
          <p key={i} className="font-medium text-[var(--color-ink)] flex items-center gap-2">
            <span aria-hidden="true" className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: entry.color }} />
            <span>{entry.name}: {entry.name.includes("Ingreso") || entry.name.includes("Total") || entry.name.includes("Facturado") || entry.name.includes("Margen") || entry.name.includes("Ganancia") || entry.name.includes("Ganancias") ? `S/ ${Number(entry.value).toFixed(2)}` : entry.value}</span>
          </p>
        ))}
      </div>
    );
  }
  return null;
};

export default function ReportesPage() {
  const dateFilter = useDateFilter('sixMonths');
  const CITAS_KEY = datedKey('citas', dateFilter.range, 'fecha', false, { order: ['fecha', { ascending: true }] });
  const VENTAS_KEY = datedKey('ventas', dateFilter.range, 'fecha', true, { order: ['fecha', { ascending: true }] });
  const PACIENTES_KEY = datedKey('pacientes', dateFilter.range, 'created_at', true, { order: ['created_at', { ascending: true }] });
  const [tabActiva, setTabActiva] = useState<"clinicos" | "finanzas">("clinicos");

  // Fetching de datos
  const { error: citasError, data: citasData, isLoading: citasLoading } = useSWR(CITAS_KEY, fetcher);
  const { error: pacientesError, data: pacientesData, isLoading: pacientesLoading } = useSWR(PACIENTES_KEY, fetcher);
  const { error: ventasError, data: ventasData, isLoading: ventasLoading } = useSWR(VENTAS_KEY, fetcher);
  const saleIds = useMemo(() => ((ventasData || []) as Venta[]).map(sale => sale.id), [ventasData]);
  const { error: detallesError, data: detallesData, isLoading: detallesLoading } = useSWR(ventasData ? ['report-sale-details', saleIds] : null, ([, ids]: [string, string[]]) => saleDetailsFor(ids));

  const citas = useMemo(() => (citasData || []) as Cita[], [citasData]);
  const pacientes = useMemo(() => (pacientesData || []) as Paciente[], [pacientesData]);
  const ventas = useMemo(() => (ventasData || []) as Venta[], [ventasData]);
  const detalles = useMemo(() => (detallesData || []) as VentaDetalle[], [detallesData]);

  const cargandoClinicos = citasLoading || pacientesLoading;
  const cargandoFinanzas = ventasLoading || detallesLoading;

  const BUCKETS = useMemo(() => dateBuckets(dateFilter.range, [...citas.map(item => item.fecha), ...ventas.map(item => item.fecha), ...pacientes.map(item => item.created_at)]), [dateFilter.range, citas, ventas, pacientes]);

  // ── MÓDULO CLÍNICO ──
  const citasPorMes = useMemo(() =>
    BUCKETS.map(({ label, start, end }) => {
      const del_mes = citas.filter(c => inDateRange(c.fecha, { start, end }));
      return {
        name: label,
        total: del_mes.length,
        completadas: del_mes.filter(c => c.estado === 'Completada').length,
        canceladas: del_mes.filter(c => c.estado === 'Cancelada').length,
      };
    }), [citas, BUCKETS]);

  const pacientesPorMes = useMemo(() =>
    BUCKETS.map(({ label, start, end }) => ({
      name: label,
      nuevos: pacientes.filter(p => inDateRange(p.created_at, { start, end })).length,
    })), [pacientes, BUCKETS]);

  const especieConteo = useMemo(() => {
    const mapa: Record<string, number> = {};
    pacientes.forEach(p => {
      mapa[p.especie] = (mapa[p.especie] || 0) + 1;
    });
    return Object.entries(mapa).map(([name, value]) => ({ name, value }));
  }, [pacientes]);

  const topMotivos = useMemo(() => {
    const mapa: Record<string, number> = {};
    citas.forEach(c => {
      if (c.tipo) mapa[c.tipo] = (mapa[c.tipo] || 0) + 1;
    });
    return Object.entries(mapa)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([name, value]) => ({ name: name.length > 20 ? name.slice(0, 18) + '…' : name, value }));
  }, [citas]);

  const kpisClinicos = useMemo(() => ({
    totalCitas: citas.length,
    completadas: citas.filter(c => c.estado === 'Completada').length,
    canceladas: citas.filter(c => c.estado === 'Cancelada').length,
    tasaExito: citas.length > 0 ? Math.round((citas.filter(c => c.estado === 'Completada').length / citas.length) * 100) : 0,
    totalPacientes: pacientes.length,
    exoticos: pacientes.filter(p => p.especie === 'Exótico').length,
  }), [citas, pacientes]);

  // ── MÓDULO FINANCIERO ──
  const kpisFinanzas = useMemo(() => {
    const total = ventas.reduce((sum, v) => sum + (Number(v.total) || 0), 0);
    
    // Separamos detalles filtrando por la existencia de venta relacionada en el periodo
    const idsVentasPeriodo = new Set(ventas.map(v => v.id));
    const detallesPeriodo = detalles.filter(d => idsVentasPeriodo.has(d.venta_id));

    let totalServicios = 0;
    let totalProductos = 0;
    let totalCosto = 0;

    detallesPeriodo.forEach(d => {
      const costo = (Number(d.precio_compra) || 0) * (Number(d.cantidad) || 0);
      totalCosto += costo;
      if (d.articulo_id) {
        totalProductos += (Number(d.subtotal) || 0);
      } else {
        totalServicios += (Number(d.subtotal) || 0);
      }
    });

    const gananciaNeta = total - totalCosto;
    const ticketPromedio = ventas.length > 0 ? (total / ventas.length) : 0;

    return {
      total,
      totalServicios,
      totalProductos,
      totalCosto,
      gananciaNeta,
      ticketPromedio,
      cantidadVentas: ventas.length
    };
  }, [ventas, detalles]);

  const ingresosPorMes = useMemo(() =>
    BUCKETS.map(({ label, start, end }) => {
      const del_mes = ventas.filter(v => inDateRange(v.fecha, { start, end }));
      const total = del_mes.reduce((sum, v) => sum + (Number(v.total) || 0), 0);
      
      const idsDelMes = new Set(del_mes.map(v => v.id));
      const detallesDelMes = detalles.filter(d => idsDelMes.has(d.venta_id));
      const costoDelMes = detallesDelMes.reduce((sum, d) => sum + ((Number(d.precio_compra) || 0) * (Number(d.cantidad) || 0)), 0);
      const ganancia = total - costoDelMes;

      return {
        name: label,
        Ingresos: total,
        Ganancias: ganancia,
      };
    }), [ventas, detalles, BUCKETS]);

  const distribucionConcepto = useMemo(() => {
    return [
      { name: "Servicios", value: kpisFinanzas.totalServicios },
      { name: "Productos", value: kpisFinanzas.totalProductos },
    ].filter(item => item.value > 0);
  }, [kpisFinanzas]);

  const metodosPagoData = useMemo(() => {
    const mapa: Record<string, number> = {};
    ventas.forEach(v => {
      const mp = v.metodo_pago || "Efectivo";
      mapa[mp] = (mapa[mp] || 0) + (Number(v.total) || 0);
    });
    return Object.entries(mapa).map(([name, value]) => ({ name, value }));
  }, [ventas]);

  const topVentasArticulos = useMemo(() => {
    const idsVentasPeriodo = new Set(ventas.map(v => v.id));
    const detallesPeriodo = detalles.filter(d => idsVentasPeriodo.has(d.venta_id));

    const mapa: Record<string, number> = {};
    detallesPeriodo.forEach(d => {
      const ganancia = (Number(d.subtotal) || 0) - ((Number(d.precio_compra) || 0) * (Number(d.cantidad) || 0));
      mapa[d.concepto] = (mapa[d.concepto] || 0) + ganancia;
    });
    return Object.entries(mapa)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([name, value]) => ({ name: name.length > 15 ? name.slice(0, 13) + '…' : name, value }));
  }, [ventas, detalles]);

  if (citasError || pacientesError || ventasError || detallesError) return <DataError />;

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.7 }}
      className="max-w-[1400px] mx-auto space-y-8 pb-16"
    >
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-[var(--color-ink)] font-light text-3xl tracking-wide flex items-center gap-3">
            <BarChart3 className="w-8 h-8 text-[var(--color-primary)]" />
            Reportes & Inteligencia
          </h2>
          <p className="text-[var(--color-muted)] font-light mt-2 text-[15px]">
            Visualiza el estado clínico y el rendimiento financiero de tu clínica en tiempo real.
          </p>
        </div>

        {/* Tabs de navegación */}
        <div className="flex bg-white border border-[var(--color-border)] p-1.5 rounded-2xl shadow-sm shrink-0 self-start md:self-center">
          <button
            onClick={() => setTabActiva("clinicos")}
            className={`px-4 py-2.5 rounded-xl text-sm font-medium transition-all flex items-center gap-2 cursor-pointer ${
              tabActiva === "clinicos"
                ? "bg-[var(--color-primary)] text-white shadow-sm"
                : "text-[var(--color-muted)] hover:text-[var(--color-ink)]"
            }`}
          >
            <Stethoscope size={16} />
            Clínica
          </button>
          <button
            onClick={() => setTabActiva("finanzas")}
            className={`px-4 py-2.5 rounded-xl text-sm font-medium transition-all flex items-center gap-2 cursor-pointer ${
              tabActiva === "finanzas"
                ? "bg-[var(--color-primary)] text-white shadow-sm"
                : "text-[var(--color-muted)] hover:text-[var(--color-ink)]"
            }`}
          >
            <Wallet size={16} />
            Finanzas
          </button>
        </div>
      </div>

      <DateFilter filter={dateFilter} label="Fecha del reporte" />
      <p className="text-xs text-[var(--color-muted)]">El período se aplica a la fecha de atención de las citas, registro de pacientes y realización de ventas.</p>
      <AnimatePresence mode="wait">
        {tabActiva === "clinicos" ? (
          <motion.div
            key="clinicos"
            initial={{ opacity: 0, x: -15 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 15 }}
            transition={{ duration: 0.3 }}
            className="space-y-8"
          >
            {/* KPIs Clínicos */}
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
              {[
                { label: 'Total Citas', value: kpisClinicos.totalCitas, icon: <CalendarCheck className="w-5 h-5" />, color: 'text-[var(--color-primary)]', bg: 'bg-[var(--color-primary-light)]' },
                { label: 'Completadas', value: kpisClinicos.completadas, icon: <Stethoscope className="w-5 h-5" />, color: 'text-[var(--color-success)]', bg: 'bg-[var(--color-success-soft)]' },
                { label: 'Canceladas', value: kpisClinicos.canceladas, icon: <TrendingUp className="w-5 h-5 rotate-180" />, color: 'text-[var(--color-danger)]', bg: 'bg-[var(--color-danger-soft)]' },
                { label: 'Tasa Éxito', value: `${kpisClinicos.tasaExito}%`, icon: <TrendingUp className="w-5 h-5" />, color: 'text-[var(--color-primary)]', bg: 'bg-[var(--color-primary-light)]' },
                { label: 'Pacientes', value: kpisClinicos.totalPacientes, icon: <Users className="w-5 h-5" />, color: 'text-[var(--color-primary)]', bg: 'bg-[var(--color-primary-light)]' },
                { label: 'Exóticos', value: kpisClinicos.exoticos, icon: <PawPrint className="w-5 h-5" />, color: 'text-[var(--color-primary)]', bg: 'bg-[var(--color-warning-soft)]' },
              ].map((kpi, i) => (
                <div
                  key={i}
                  className="bg-white rounded-2xl p-5 border border-[var(--color-border)] shadow-sm flex flex-col gap-3"
                >
                  <div className={`w-10 h-10 rounded-xl ${kpi.bg} flex items-center justify-center ${kpi.color}`}>
                    {kpi.icon}
                  </div>
                  <div>
                    {cargandoClinicos
                      ? <Skeleton className="h-7 w-12 rounded-lg mb-1" />
                      : <p className={`text-2xl font-bold ${kpi.color}`}>{kpi.value}</p>
                    }
                    <p className="text-[11px] text-[var(--color-muted)] font-medium uppercase tracking-wide mt-0.5">{kpi.label}</p>
                  </div>
                </div>
              ))}
            </div>

            {/* Fila 1 Clínicos */}
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
              {/* Citas por mes */}
              <div className="bg-white rounded-[1.5rem] p-6 md:p-8 border border-[var(--color-border)] shadow-sm">
                <h3 className="text-[var(--color-ink)] font-medium text-lg mb-1">Citas del período</h3>
                <p className="text-[var(--color-muted)] text-sm mb-6">Desglose por estado dentro del período seleccionado</p>
                {cargandoClinicos ? <Skeleton className="h-[240px] w-full rounded-xl" /> : (
                  <ResponsiveContainer initialDimension={{ width: 400, height: 300 }} width="100%" height={240}>
                    <BarChart data={citasPorMes} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--color-border)" />
                      <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: 'var(--color-muted)', fontSize: 12 }} />
                      <YAxis axisLine={false} tickLine={false} tick={{ fill: 'var(--color-muted)', fontSize: 12 }} allowDecimals={false} />
                      <Tooltip content={<CustomTooltip />} />
                      <Legend formatter={value => <span className="text-[var(--color-ink)]">{value}</span>} wrapperStyle={{ fontSize: 12, paddingTop: 12 }} />
                      <Bar dataKey="completadas" name="Completadas" fill="var(--color-sage)" radius={[6, 6, 0, 0]} />
                      <Bar dataKey="canceladas" name="Canceladas" fill="var(--color-mist)" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>

              {/* Pacientes nuevos por mes */}
              <div className="bg-white rounded-[1.5rem] p-6 md:p-8 border border-[var(--color-border)] shadow-sm">
                <h3 className="text-[var(--color-ink)] font-medium text-lg mb-1">Nuevos Pacientes</h3>
                <p className="text-[var(--color-muted)] text-sm mb-6">Registros dentro del período seleccionado</p>
                {cargandoClinicos ? <Skeleton className="h-[240px] w-full rounded-xl" /> : (
                  <ResponsiveContainer initialDimension={{ width: 400, height: 300 }} width="100%" height={240}>
                    <AreaChart data={pacientesPorMes} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                      <defs>
                        <linearGradient id="gradPacientes" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="var(--color-primary)" stopOpacity={0.3} />
                          <stop offset="95%" stopColor="var(--color-primary)" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--color-border)" />
                      <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: 'var(--color-muted)', fontSize: 12 }} />
                      <YAxis axisLine={false} tickLine={false} tick={{ fill: 'var(--color-muted)', fontSize: 12 }} allowDecimals={false} />
                      <Tooltip content={<CustomTooltip />} />
                      <Area type="monotone" dataKey="nuevos" name="Nuevos" stroke="var(--color-primary)" strokeWidth={3} fill="url(#gradPacientes)" />
                    </AreaChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            {/* Fila 2 Clínicos */}
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
              {/* Distribución por especie */}
              <div className="bg-white rounded-[1.5rem] p-6 md:p-8 border border-[var(--color-border)] shadow-sm">
                <h3 className="text-[var(--color-ink)] font-medium text-lg mb-1">Distribución por Especie</h3>
                <p className="text-[var(--color-muted)] text-sm mb-6">Composición de la base de pacientes</p>
                {cargandoClinicos ? <Skeleton className="h-[240px] w-full rounded-xl" /> : especieConteo.length === 0 ? (
                  <div className="flex items-center justify-center h-[240px] text-[var(--color-muted)] text-sm">Sin datos suficientes</div>
                ) : (
                  <div className="flex flex-col md:flex-row items-center gap-6">
                    <ResponsiveContainer initialDimension={{ width: 400, height: 300 }} width="100%" height={200}>
                      <PieChart>
                        <Pie data={especieConteo} cx="50%" cy="50%" innerRadius={55} outerRadius={85} paddingAngle={4} dataKey="value">
                          {especieConteo.map((_, i) => (
                            <Cell key={i} fill={COLORES_ESPECIE[i % COLORES_ESPECIE.length]} />
                          ))}
                        </Pie>
                        <Tooltip content={<CustomTooltip />} />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="flex flex-col gap-2 shrink-0">
                      {especieConteo.map((entry, i) => (
                        <div key={i} className="flex items-center gap-2 text-sm">
                          <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: COLORES_ESPECIE[i % COLORES_ESPECIE.length] }} />
                          <span className="text-[var(--color-ink)] font-medium">{entry.name}</span>
                          <span className="text-[var(--color-muted)]">({entry.value})</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Top motivos de consulta */}
              <div className="bg-white rounded-[1.5rem] p-6 md:p-8 border border-[var(--color-border)] shadow-sm">
                <h3 className="text-[var(--color-ink)] font-medium text-lg mb-1">Top Motivos de Consulta</h3>
                <p className="text-[var(--color-muted)] text-sm mb-6">Los 6 motivos más frecuentes en el período</p>
                {cargandoClinicos ? <Skeleton className="h-[240px] w-full rounded-xl" /> : topMotivos.length === 0 ? (
                  <div className="flex items-center justify-center h-[240px] text-[var(--color-muted)] text-sm">Sin datos suficientes</div>
                ) : (
                  <ResponsiveContainer initialDimension={{ width: 400, height: 300 }} width="100%" height={240}>
                    <BarChart data={topMotivos} layout="vertical" margin={{ top: 0, right: 20, left: 10, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="var(--color-border)" />
                      <XAxis type="number" axisLine={false} tickLine={false} tick={{ fill: 'var(--color-muted)', fontSize: 11 }} allowDecimals={false} />
                      <YAxis type="category" dataKey="name" axisLine={false} tickLine={false} tick={{ fill: 'var(--color-ink)', fontSize: 12 }} width={110} />
                      <Tooltip content={<CustomTooltip />} />
                      <Bar dataKey="value" name="Consultas" fill="var(--color-primary)" radius={[0, 6, 6, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="finanzas"
            initial={{ opacity: 0, x: 15 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -15 }}
            transition={{ duration: 0.3 }}
            className="space-y-8"
          >
            {/* KPIs Financieros */}
            <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-4">
              {[
                { label: 'Ingresos Totales', value: `S/ ${kpisFinanzas.total.toFixed(2)}`, icon: <Wallet className="w-5 h-5" />, color: 'text-[var(--color-primary)]', bg: 'bg-[var(--color-primary-light)]' },
                { label: 'Margen bruto', value: `S/ ${kpisFinanzas.gananciaNeta.toFixed(2)}`, icon: <TrendingUp className="w-5 h-5" />, color: 'text-[var(--color-success)]', bg: 'bg-[var(--color-success-soft)]' },
                { label: 'Ingreso Servicios', value: `S/ ${kpisFinanzas.totalServicios.toFixed(2)}`, icon: <Stethoscope className="w-5 h-5" />, color: 'text-[var(--color-primary)]', bg: 'bg-[var(--color-primary-light)]' },
                { label: 'Ingreso Productos', value: `S/ ${kpisFinanzas.totalProductos.toFixed(2)}`, icon: <Package className="w-5 h-5" />, color: 'text-[var(--color-primary)]', bg: 'bg-[var(--color-warning-soft)]' },
                { label: 'Ticket Promedio', value: `S/ ${kpisFinanzas.ticketPromedio.toFixed(2)}`, icon: <CreditCard className="w-5 h-5" />, color: 'text-[var(--color-primary)]', bg: 'bg-[var(--color-primary-light)]' },
                { label: 'Ventas Totales', value: kpisFinanzas.cantidadVentas, icon: <Banknote className="w-5 h-5" />, color: 'text-[var(--color-muted)]', bg: 'bg-[var(--color-cream)]' },
              ].map((kpi, i) => (
                <div
                  key={i}
                  className="bg-white rounded-2xl p-5 border border-[var(--color-border)] shadow-sm flex flex-col gap-3"
                >
                  <div className={`w-10 h-10 rounded-xl ${kpi.bg} flex items-center justify-center ${kpi.color}`}>
                    {kpi.icon}
                  </div>
                  <div>
                    {cargandoFinanzas
                      ? <Skeleton className="h-7 w-20 rounded-lg mb-1" />
                      : <p className={`text-lg font-black ${kpi.color}`}>{kpi.value}</p>
                    }
                    <p className="text-[11px] text-[var(--color-muted)] font-medium uppercase tracking-wide mt-0.5">{kpi.label}</p>
                  </div>
                </div>
              ))}
            </div>

            {/* Fila 1 Finanzas */}
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
              {/* Gráfico de ingresos y ganancias mensuales */}
              <div className="bg-white rounded-[1.5rem] p-6 md:p-8 border border-[var(--color-border)] shadow-sm">
                <h3 className="text-[var(--color-ink)] font-medium text-lg mb-1">Ingresos y margen bruto</h3>
                <p className="text-[var(--color-muted)] text-sm mb-6">Ingresos menos el costo de los productos vendidos. No incluye otros gastos.</p>
                {cargandoFinanzas ? <Skeleton className="h-[240px] w-full rounded-xl" /> : (
                  <ResponsiveContainer initialDimension={{ width: 400, height: 300 }} width="100%" height={240}>
                    <AreaChart data={ingresosPorMes} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
                      <defs>
                        <linearGradient id="gradIngresos" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="var(--color-primary)" stopOpacity={0.2} />
                          <stop offset="95%" stopColor="var(--color-primary)" stopOpacity={0} />
                        </linearGradient>
                        <linearGradient id="gradGanancias" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="var(--color-sage)" stopOpacity={0.3} />
                          <stop offset="95%" stopColor="var(--color-sage)" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--color-border)" />
                      <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: 'var(--color-muted)', fontSize: 12 }} />
                      <YAxis axisLine={false} tickLine={false} tick={{ fill: 'var(--color-muted)', fontSize: 12 }} />
                      <Tooltip content={<CustomTooltip />} />
                      <Legend formatter={value => <span className="text-[var(--color-ink)]">{value}</span>} wrapperStyle={{ fontSize: 12, paddingTop: 12 }} />
                      <Area type="monotone" dataKey="Ingresos" name="Ingresos" stroke="var(--color-primary)" strokeWidth={2.5} fill="url(#gradIngresos)" />
                      <Area type="monotone" dataKey="Ganancias" name="Margen bruto" stroke="var(--color-sage)" strokeWidth={3} fill="url(#gradGanancias)" />
                    </AreaChart>
                  </ResponsiveContainer>
                )}
              </div>

              {/* Gráfico de Servicios vs Productos (Dona) */}
              <div className="bg-white rounded-[1.5rem] p-6 md:p-8 border border-[var(--color-border)] shadow-sm">
                <h3 className="text-[var(--color-ink)] font-medium text-lg mb-1">Servicios vs. Productos</h3>
                <p className="text-[var(--color-muted)] text-sm mb-6">Distribución del origen de tus ingresos</p>
                {cargandoFinanzas ? <Skeleton className="h-[240px] w-full rounded-xl" /> : distribucionConcepto.length === 0 ? (
                  <div className="flex items-center justify-center h-[240px] text-[var(--color-muted)] text-sm">Sin datos de ventas registrados</div>
                ) : (
                  <div className="flex flex-col md:flex-row items-center justify-around gap-6">
                    <ResponsiveContainer initialDimension={{ width: 400, height: 300 }} width="60%" height={200}>
                      <PieChart>
                        <Pie data={distribucionConcepto} cx="50%" cy="50%" innerRadius={60} outerRadius={85} paddingAngle={5} dataKey="value">
                          {distribucionConcepto.map((_, i) => (
                            <Cell key={i} fill={i === 0 ? "var(--color-primary)" : "var(--color-sky)"} />
                          ))}
                        </Pie>
                        <Tooltip content={<CustomTooltip />} />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="flex flex-col gap-3">
                      {distribucionConcepto.map((item, i) => (
                        <div key={i} className="flex items-center gap-2.5 text-sm">
                          <span className="w-3.5 h-3.5 rounded-full shrink-0" style={{ backgroundColor: i === 0 ? "var(--color-primary)" : "var(--color-sky)" }} />
                          <div className="flex flex-col">
                            <span className="text-[var(--color-ink)] font-semibold">{item.name}</span>
                            <span className="text-[var(--color-muted)] text-xs">S/ {item.value.toFixed(2)}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Fila 2 Finanzas */}
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
              {/* Gráfico Métodos de Pago */}
              <div className="bg-white rounded-[1.5rem] p-6 md:p-8 border border-[var(--color-border)] shadow-sm">
                <h3 className="text-[var(--color-ink)] font-medium text-lg mb-1">Métodos de Pago</h3>
                <p className="text-[var(--color-muted)] text-sm mb-6">Uso preferido de cobro por volumen de dinero</p>
                {cargandoFinanzas ? <Skeleton className="h-[240px] w-full rounded-xl" /> : metodosPagoData.length === 0 ? (
                  <div className="flex items-center justify-center h-[240px] text-[var(--color-muted)] text-sm">Sin datos registrados</div>
                ) : (
                  <div className="flex flex-col md:flex-row items-center justify-around gap-6">
                    <ResponsiveContainer initialDimension={{ width: 400, height: 300 }} width="60%" height={200}>
                      <PieChart>
                        <Pie data={metodosPagoData} cx="50%" cy="50%" innerRadius={0} outerRadius={85} paddingAngle={2} dataKey="value">
                          {metodosPagoData.map((_, i) => (
                            <Cell key={i} fill={COLORES_FINANZAS[i % COLORES_FINANZAS.length]} />
                          ))}
                        </Pie>
                        <Tooltip content={<CustomTooltip />} />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="flex flex-col gap-2 shrink-0">
                      {metodosPagoData.map((item, i) => (
                        <div key={i} className="flex items-center gap-2 text-sm">
                          <span className="w-3.5 h-3.5 rounded-full shrink-0" style={{ backgroundColor: COLORES_FINANZAS[i % COLORES_FINANZAS.length]} } />
                          <span className="text-[var(--color-ink)] font-medium">{item.name}</span>
                          <span className="text-[var(--color-muted)]">({((item.value / kpisFinanzas.total) * 100).toFixed(0)}%)</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Top Facturación de Artículos / Conceptos por Ganancia */}
              <div className="bg-white rounded-[1.5rem] p-6 md:p-8 border border-[var(--color-border)] shadow-sm">
                <h3 className="text-[var(--color-ink)] font-medium text-lg mb-1">Top Generadores de Ganancia</h3>
                <p className="text-[var(--color-muted)] text-sm mb-6">Conceptos con mayor margen bruto en el período</p>
                {cargandoFinanzas ? <Skeleton className="h-[240px] w-full rounded-xl" /> : topVentasArticulos.length === 0 ? (
                  <div className="flex items-center justify-center h-[240px] text-[var(--color-muted)] text-sm">Sin datos registrados</div>
                ) : (
                  <ResponsiveContainer initialDimension={{ width: 400, height: 300 }} width="100%" height={240}>
                    <BarChart data={topVentasArticulos} layout="vertical" margin={{ top: 0, right: 20, left: 10, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="var(--color-border)" />
                      <XAxis type="number" axisLine={false} tickLine={false} tick={{ fill: 'var(--color-muted)', fontSize: 11 }} />
                      <YAxis type="category" dataKey="name" axisLine={false} tickLine={false} tick={{ fill: 'var(--color-ink)', fontSize: 12 }} width={90} />
                      <Tooltip content={<CustomTooltip />} />
                      <Bar dataKey="value" name="Ganancia" fill="var(--color-sage)" radius={[0, 6, 6, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
