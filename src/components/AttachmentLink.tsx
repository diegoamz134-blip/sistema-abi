'use client';

import type { ReactNode } from 'react';
import type { ArchivoAdjunto } from '@/types';
import { resolveStorageUrl } from '@/lib/storage';
import { toast } from 'sonner';

export default function AttachmentLink({ archivo, children, className }: { archivo: ArchivoAdjunto; children: ReactNode; className?: string }) {
  return <a href={archivo.url || '#'} className={className} target="_blank" rel="noopener noreferrer" onClick={async event => {
    event.preventDefault();
    const tab = window.open('', '_blank');
    try {
      const url = await resolveStorageUrl(archivo.key || archivo.url);
      if (tab) { tab.opener = null; tab.location.href = url; }
      else toast.error('Permite abrir ventanas para ver el archivo.');
    } catch { tab?.close(); toast.error('No se pudo abrir el archivo. Verifica que exista e intenta nuevamente.'); }
  }}>{children}</a>;
}
