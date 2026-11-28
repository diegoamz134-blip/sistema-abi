"use client";

import { supabase } from "@/lib/supabase";
import type { Paciente } from "@/types";
import { AnimatePresence,motion } from "framer-motion";
import { PawPrint } from "lucide-react";
import { useEffect,useId,useRef,useState } from "react";
import { toast } from 'sonner';

interface PetAutocompleteProps {
  value: string;
  onChange: (value: string) => void;
  onSelectPet: (nombre: string, dueno: string, telefono: string, direccion: string, id: string) => void;
  placeholder?: string;
}

export default function PetAutocomplete({
  value,
  onChange,
  onSelectPet,
  placeholder = "Busca y selecciona un paciente registrado...",
}: PetAutocompleteProps) {
  const [sugerencias, setSugerencias] = useState<Pick<Paciente, 'id' | 'nombre' | 'dueno' | 'especie' | 'telefono' | 'direccion'>[]>([]);
  const [mostrar, setMostrar] = useState(false);
  const requestId = useRef(0);
  const listId = useId();
  const [active, setActive] = useState(0);
  useEffect(() => () => { ++requestId.current; }, []);

  const handleChange = async (val: string) => {
    const currentRequest = ++requestId.current;
    onChange(val);
    setSugerencias([]);
    setMostrar(false);
    if (!val || val.length < 2) {
      setSugerencias([]);
      setMostrar(false);
      return;
    }
    const { data, error } = await supabase
      .from("pacientes")
      .select("id, nombre, dueno, especie, telefono, direccion")
      .ilike("nombre", `%${val}%`)
      .limit(5);
    if (currentRequest !== requestId.current) return;
    setActive(0);
    if (error) { setMostrar(false); toast.error('No se pudieron buscar pacientes. Intenta nuevamente.'); return; }
    if (data && data.length > 0) {
      setSugerencias(data as Pick<Paciente, 'id' | 'nombre' | 'dueno' | 'especie' | 'telefono' | 'direccion'>[]);
      setMostrar(true);
    } else {
      setMostrar(false);
    }
  };

  const seleccionar = (p: Pick<Paciente, 'id' | 'nombre' | 'dueno' | 'especie' | 'telefono' | 'direccion'>) => {
    ++requestId.current;
    onSelectPet(p.nombre, p.dueno, p.telefono || '', p.direccion || '', p.id);
    setSugerencias([]);
    setMostrar(false);
  };

  return (
    <div className="relative group overflow-visible">
      <input
        type="text"
        role="combobox"
        aria-label="Paciente"
        aria-autocomplete="list"
        aria-expanded={mostrar}
        aria-controls={listId}
        aria-activedescendant={mostrar && sugerencias[active] ? `${listId}-${active}` : undefined}
        required
        value={value}
        onChange={(e) => handleChange(e.target.value)}
        onFocus={() => {
          if (sugerencias.length > 0) setMostrar(true);
        }}
        onBlur={() => { ++requestId.current; setMostrar(false); setSugerencias([]); }}
        onKeyDown={event => {
          if (event.key === 'Escape' && mostrar) {
            event.preventDefault(); event.stopPropagation();
            ++requestId.current; setMostrar(false); setSugerencias([]);
            return;
          }
          if (!mostrar || !sugerencias.length) return;
          if (event.key === 'ArrowDown') { event.preventDefault(); setActive(index => (index + 1) % sugerencias.length); }
          if (event.key === 'ArrowUp') { event.preventDefault(); setActive(index => (index - 1 + sugerencias.length) % sugerencias.length); }
          if (event.key === 'Enter') { event.preventDefault(); seleccionar(sugerencias[active]); }
        }}
        className="w-full h-11 bg-transparent border-b border-[var(--color-border)] focus:outline-none focus:border-[var(--color-primary)] transition-all text-[var(--color-primary)] placeholder:text-[var(--color-muted)] font-medium text-[16px] pl-9"
        placeholder={placeholder}
        autoComplete="off"
      />
      <PawPrint className="absolute left-0 top-1/2 -translate-y-1/2 w-5 h-5 text-[var(--color-primary)]/50" />

      <AnimatePresence>
        {mostrar && sugerencias.length > 0 && (
          <motion.div
            id={listId}
            role="listbox"
            initial={{ opacity: 0, y: -5 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -5 }}
            className="absolute top-12 left-0 w-full bg-white/95 backdrop-blur-xl rounded-xl shadow-[0_15px_40px_rgba(31,78,107,0.15)] border border-[var(--color-border)] z-[120] overflow-hidden"
          >
            {sugerencias.map((p, index) => (
              <div
                id={`${listId}-${index}`}
                role="option"
                aria-selected={active === index}
                key={p.id}
                onMouseDown={event => event.preventDefault()}
                onClick={() => seleccionar(p)}
                className="px-4 py-3 cursor-pointer hover:bg-[var(--color-accent-light)]/80 border-b border-[var(--color-border)]/50 last:border-0 flex items-center justify-between transition-colors"
              >
                <div>
                  <p className="text-[var(--color-ink)] text-[14px] font-medium leading-none mb-1.5">
                    {p.nombre}
                  </p>
                  <p className="text-[var(--color-muted)] text-[11px] font-light leading-none">
                    Dueño: {p.dueno}
                  </p>
                </div>
                <span className="text-[10px] bg-[var(--color-primary)]/10 text-[var(--color-primary)] px-2 py-0.5 rounded-full font-medium">
                  {p.especie || "Mascota"}
                </span>
              </div>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
