"use client";

import { type ReactNode, useRef, useState } from 'react';
import { toast } from 'sonner';
import ModalBase from './ModalBase';

interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  icon: ReactNode;
  title: string;
  message: ReactNode;
  confirmText?: string;
  cancelText?: string;
  confirmColor?: 'rose' | 'emerald';
}

export default function ConfirmDialog({ open, onClose, onConfirm, icon, title, message, confirmText = 'Confirmar', cancelText = 'Cancelar', confirmColor = 'rose' }: ConfirmDialogProps) {
  const [pending, setPending] = useState(false);
  const lock = useRef(false);
  const close = () => { if (!lock.current) onClose(); };
  const confirm = async () => {
    if (lock.current) return;
    lock.current = true; setPending(true);
    try { await onConfirm(); }
    catch { toast.error('No se pudo completar la operación. Intenta nuevamente.'); }
    finally { lock.current = false; setPending(false); }
  };
  const iconClass = confirmColor === 'rose' ? 'bg-[var(--color-danger-soft)] border-[var(--color-border)]' : 'bg-[var(--color-success-soft)] border-[var(--color-sage)]';
  const buttonClass = confirmColor === 'rose' ? 'bg-[var(--color-primary)]' : 'bg-[var(--color-primary)]';
  return <ModalBase open={open} onClose={close} maxWidth="max-w-sm" zIndex={400}>
    <div className="text-center break-words">
      <div className={'w-16 h-16 rounded-2xl border mx-auto flex items-center justify-center mb-6 ' + iconClass}>{icon}</div>
      <h3 className="text-xl font-medium text-[var(--color-ink)] mb-2">{title}</h3>
      <div className="text-sm text-[var(--color-muted)] mb-8">{message}</div>
      <div className="flex gap-3">
        <button type="button" disabled={pending} onClick={close} className="flex-1 py-3 rounded-2xl bg-[var(--color-cream)] text-[var(--color-muted)] disabled:opacity-50">{cancelText}</button>
        <button type="button" disabled={pending} onClick={confirm} className={'flex-1 py-3 rounded-2xl text-white disabled:opacity-50 ' + buttonClass}>{pending ? 'Procesando…' : confirmText}</button>
      </div>
    </div>
  </ModalBase>;
}
