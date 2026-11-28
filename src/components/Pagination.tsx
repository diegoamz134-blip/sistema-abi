"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";

interface PaginationProps {
  paginaActual: number;
  totalPaginas: number;
  onPageChange: (page: number) => void;
}

export default function Pagination({ paginaActual, totalPaginas, onPageChange }: PaginationProps) {
  if (totalPaginas <= 1) return null;
  const actual = Math.min(Math.max(1, paginaActual), totalPaginas);
  const pages = [...new Set([1, totalPaginas, ...Array.from({ length: 5 }, (_, index) => actual - 2 + index)])].filter(page => page >= 1 && page <= totalPaginas).sort((a, b) => a - b);

  return (
    <div className="flex justify-center flex-wrap items-center gap-3 mt-12 mb-4">
      <button
        type="button"
        aria-label="Página anterior"
        onClick={() => onPageChange(Math.max(1, actual - 1))}
        disabled={actual === 1}
        className="w-10 h-10 rounded-full flex items-center justify-center text-[var(--color-muted)] bg-white shadow-sm hover:bg-[var(--color-accent-light)] hover:text-[var(--color-primary)] transition-all disabled:opacity-40"
      >
        <ChevronLeft className="w-5 h-5" />
      </button>

      <div className="flex flex-wrap items-center gap-1 bg-white p-1 rounded-full shadow-sm">
        {pages.map((p, index) => (
          <span key={p} className="flex items-center">
          {index > 0 && p > pages[index - 1] + 1 && <span className="px-2 text-[var(--color-muted)]" aria-hidden="true">…</span>}
          <button
            type="button"
            aria-label={`Página ${p}`}
            aria-current={actual === p ? 'page' : undefined}
            onClick={() => onPageChange(p)}
            className={`w-10 h-10 rounded-full flex items-center justify-center font-medium transition-all ${
              actual === p
                ? "bg-gradient-to-r from-[var(--color-primary)] to-[var(--color-primary-hover)] text-white shadow-md"
                : "text-[var(--color-muted)] hover:bg-[var(--color-accent-light)] hover:text-[var(--color-primary)]"
            }`}
          >
            {p}
          </button>
          </span>
        ))}
      </div>

      <button
        type="button"
        aria-label="Página siguiente"
        onClick={() => onPageChange(Math.min(totalPaginas, actual + 1))}
        disabled={actual === totalPaginas}
        className="w-10 h-10 rounded-full flex items-center justify-center text-[var(--color-muted)] bg-white shadow-sm hover:bg-[var(--color-accent-light)] hover:text-[var(--color-primary)] transition-all disabled:opacity-40"
      >
        <ChevronRight className="w-5 h-5" />
      </button>
    </div>
  );
}
