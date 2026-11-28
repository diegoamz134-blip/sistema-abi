'use client';

export default function DataError() {
  return (
    <div role="alert" className="rounded-2xl border border-[var(--color-border-strong)] bg-[var(--color-danger-soft)] p-6 text-[var(--color-danger)]">
      <p className="font-semibold">No se pudieron cargar los datos.</p>
      <p className="mt-2 text-sm">Revisa tu conexión. Si el problema continúa, contacta al administrador de la clínica.</p>
      <button onClick={() => window.location.reload()} className="mt-4 rounded-xl bg-white px-4 py-2 font-medium border border-[var(--color-border-strong)]">Reintentar</button>
    </div>
  );
}
