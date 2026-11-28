"use client";

import { AnimatePresence,motion } from "framer-motion";
import { X } from "lucide-react";
import { ReactNode, useEffect, useRef } from "react";
import { createPortal } from 'react-dom';

interface ModalBaseProps {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  maxWidth?: string;
  height?: string;
  shadowColor?: string;
  borderColor?: string;
  blobColor?: string;
  zIndex?: number;
}

const openModals: symbol[] = [];
let previousOverflow = '';

export default function ModalBase({
  open,
  onClose,
  children,
  maxWidth = "max-w-[500px]",
  height,
  shadowColor = "rgba(31,78,107,0.25)",
  borderColor = "border-[var(--color-border)]",
  blobColor = "bg-[var(--color-primary)]",
  zIndex = 300,
}: ModalBaseProps) {
  const dialog = useRef<HTMLDivElement>(null);
  const identity = useRef(Symbol('modal'));
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; }, [onClose]);
  useEffect(() => {
    if (!open) return;
    const id = identity.current;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!openModals.length) { previousOverflow = document.body.style.overflow; document.body.style.overflow = 'hidden'; }
    openModals.push(id);
    dialog.current?.querySelector<HTMLButtonElement>('button')?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (openModals.at(-1) !== id) return;
      if (event.key === 'Escape') { event.preventDefault(); close.current(); }
      if (event.key !== 'Tab') return;
      const elements = Array.from(dialog.current?.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href]') ?? []).filter(element => element.offsetParent !== null);
      const first = elements[0], last = elements.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      const index = openModals.indexOf(id);
      if (index >= 0) openModals.splice(index, 1);
      if (!openModals.length) document.body.style.overflow = previousOverflow;
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, [open]);
  if (typeof document === 'undefined') return null;
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          key="modal-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[300] bg-[var(--color-ink)]/30 backdrop-blur-sm overflow-y-auto overflow-x-hidden"
          style={{ zIndex }}
          onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
        >
          {/* Contenedor centrado que permite scroll vertical en móvil */}
          <div className="flex min-h-full items-center justify-center px-4 py-6 md:py-10">
            <motion.div
              ref={dialog}
              role="dialog"
              aria-modal="true"
              aria-label="Ventana de gestión"
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              transition={{ type: "spring", stiffness: 300, damping: 25 }}
              className={`bg-white/95 backdrop-blur-2xl rounded-[1.5rem] md:rounded-[2rem] p-6 md:p-10 w-full min-w-0 ${maxWidth} border relative overflow-hidden ${borderColor} ${height || ''}`}
              style={{ boxShadow: `0 20px 80px ${shadowColor}` }}
              onClick={(e) => e.stopPropagation()}
            >
              {/* Botón Cerrar */}
              <button
                type="button"
                aria-label="Cerrar ventana"
                onClick={onClose}
                className="absolute top-4 right-4 md:top-6 md:right-6 w-10 h-10 rounded-full flex items-center justify-center bg-[var(--color-cream)] hover:bg-[var(--color-danger-soft)] text-[var(--color-muted)] hover:text-[var(--color-danger)] transition-colors z-[350]"
              >
                <X className="w-5 h-5" strokeWidth={2} />
              </button>

              {/* Blob decorativo */}
              <div aria-hidden="true" className="absolute inset-0 overflow-hidden rounded-[inherit] pointer-events-none">
              <div
                className={`absolute top-0 right-0 w-64 h-64 ${blobColor} rounded-full mix-blend-multiply filter blur-[80px] opacity-10 translate-x-1/2 -translate-y-1/3 pointer-events-none`}
              ></div>
              </div>

              {children}
            </motion.div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>, document.body
  );
}
