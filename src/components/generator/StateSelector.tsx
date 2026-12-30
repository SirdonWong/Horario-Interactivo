import React, { useState, useSyncExternalStore } from 'react';
import * as Select from '@radix-ui/react-select';
import { Check, ChevronDown } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';

// El ancho mínimo evita que el teclado en pantalla de un celular vertical cuente como horizontal
const LANDSCAPE_QUERY = '(orientation: landscape) and (min-width: 35rem)';

function subscribeToLandscape(onChange: () => void) {
  const query = window.matchMedia(LANDSCAPE_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

/** Pantalla horizontal (computadora o celular girado): hay espacio para mostrar todas las opciones. */
export function useIsLandscape(): boolean {
  return useSyncExternalStore(
    subscribeToLandscape,
    () => window.matchMedia(LANDSCAPE_QUERY).matches,
    () => true
  );
}

export interface StateOption<T extends string> {
  value: T;
  label: string;
  /** Clases de la opción elegida cuando se muestra como botón */
  buttonClass: string;
  /** Clases del menú cerrado cuando esta es la opción elegida */
  menuClass: string;
}

interface StateSelectorProps<T extends string> {
  value: T;
  options: StateOption<T>[];
  label: string;
  /** true: un botón por opción (un clic). false: menú desplegable. */
  showAll: boolean;
  onChange: (next: T) => void;
}

export function StateSelector<T extends string>({
  value,
  options,
  label,
  showAll,
  onChange,
}: StateSelectorProps<T>) {
  const [open, setOpen] = useState(false);

  if (showAll) {
    return (
      <div className="flex gap-1 shrink-0" role="group" aria-label={label}>
        {options.map((opt) => {
          const isActive = opt.value === value;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => onChange(opt.value)}
              aria-pressed={isActive}
              className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] ${
                isActive
                  ? opt.buttonClass
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-main)] hover:border-[var(--border-strong)]'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    );
  }

  const current = options.find((opt) => opt.value === value) ?? options[0];

  // Mismo desplegable que el mapeo de columnas (ColumnMappingDialog)
  return (
    <Select.Root
      value={value}
      onValueChange={(next) => onChange(next as T)}
      open={open}
      onOpenChange={setOpen}
    >
      <Select.Trigger
        aria-label={label}
        className={`w-[118px] h-8 shrink-0 flex items-center justify-between gap-1.5 rounded-lg border px-2.5 text-xs font-medium text-[var(--text-main)] cursor-pointer transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] ${current.menuClass}`}
      >
        <Select.Value>{current.label}</Select.Value>
        <Select.Icon asChild>
          <ChevronDown className="w-3.5 h-3.5 shrink-0 text-[var(--text-muted)]" />
        </Select.Icon>
      </Select.Trigger>

      <AnimatePresence>
        {open && (
          <Select.Portal forceMount>
            <Select.Content
              asChild
              position="popper"
              sideOffset={4}
              collisionPadding={8}
              className="touch-targets z-[300] min-w-[var(--radix-select-trigger-width)] overflow-hidden bg-[var(--bg-surface)] rounded-lg shadow-xl border border-[var(--border-strong)]"
            >
              <motion.div
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.12 }}
              >
                <Select.Viewport className="p-1">
                  {options.map((opt) => (
                    <Select.Item
                      key={opt.value}
                      value={opt.value}
                      className="touch-option relative flex items-center pl-7 pr-2 py-1.5 text-xs text-[var(--text-main)] rounded-md cursor-pointer select-none outline-none data-[highlighted]:text-[var(--color-primary)] data-[highlighted]:bg-[var(--bg-surface-hover)] transition-colors"
                    >
                      <Select.ItemText>{opt.label}</Select.ItemText>
                      <Select.ItemIndicator className="absolute left-2 flex items-center justify-center">
                        <Check className="w-3.5 h-3.5 text-[var(--color-primary)]" />
                      </Select.ItemIndicator>
                    </Select.Item>
                  ))}
                </Select.Viewport>
              </motion.div>
            </Select.Content>
          </Select.Portal>
        )}
      </AnimatePresence>
    </Select.Root>
  );
}
