import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Sparkles, X } from 'lucide-react';
import { Activity } from '../../types';
import {
  GeneratorConfig,
  getSubjectKey,
  loadGeneratorConfig,
  saveGeneratorConfig,
} from '../../utils/generatorConfig';
import { StepSubjects } from './StepSubjects';

export interface GeneratorScreenProps {
  offer: Activity[];
  selected: Activity[];
  completadas: Set<string>;
  showAntecedentes: boolean;
  onClose: () => void;
}

type GeneratorStep = 0 | 1 | 2;

const STEPS: { id: GeneratorStep; label: string }[] = [
  { id: 0, label: 'Materias' },
  { id: 1, label: 'Restricciones' },
  { id: 2, label: 'Preferencias' },
];

export function GeneratorScreen({
  offer,
  selected,
  completadas,
  showAntecedentes,
  onClose,
}: GeneratorScreenProps) {
  const [step, setStep] = useState<GeneratorStep>(0);
  const [config, setConfig] = useState<GeneratorConfig>(() => {
    const loaded = loadGeneratorConfig();
    const selectedIds = new Set(selected.map((act) => act.id));
    const dismissedCalendarIds = loaded.dismissedCalendarIds.filter((id) =>
      selectedIds.has(id)
    );
    if (dismissedCalendarIds.length !== loaded.dismissedCalendarIds.length) {
      const cleaned = { ...loaded, dismissedCalendarIds };
      saveGeneratorConfig(cleaned);
      return cleaned;
    }
    return loaded;
  });

  const dismissedKeys = useMemo(() => {
    const dismissedIdSet = new Set(config.dismissedCalendarIds);
    const keys = new Set<string>();
    for (let i = 0; i < selected.length; i++) {
      const act = selected[i];
      if (dismissedIdSet.has(act.id)) {
        keys.add(getSubjectKey(act));
      }
    }
    return keys;
  }, [config.dismissedCalendarIds, selected]);

  const isFirstRender = useRef(true);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    saveGeneratorConfig(config);
  }, [config]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const handleDismissKey = (key: string) => {
    const idsForKey = selected
      .filter((act) => getSubjectKey(act) === key)
      .map((act) => act.id);
    if (idsForKey.length === 0) return;

    setConfig((prev) => {
      const nextSet = new Set(prev.dismissedCalendarIds);
      for (const id of idsForKey) nextSet.add(id);
      return {
        ...prev,
        dismissedCalendarIds: Array.from(nextSet),
      };
    });
  };

  const handleRestoreKey = (key: string) => {
    const idsForKey = new Set(
      selected
        .filter((act) => getSubjectKey(act) === key)
        .map((act) => act.id)
    );
    if (idsForKey.size === 0) return;

    setConfig((prev) => ({
      ...prev,
      dismissedCalendarIds: prev.dismissedCalendarIds.filter((id) => !idsForKey.has(id)),
    }));
  };

  return (
    <div
      className="fixed inset-0 z-[200] bg-[var(--bg-app)] text-[var(--text-main)] flex flex-col w-full max-w-[100vw] overflow-hidden transition-colors duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="generator-screen-title"
    >
      {/* Encabezado */}
      <header className="bg-[var(--bg-surface)] border-b border-[var(--border-subtle)] shrink-0 shadow-[var(--shadow-sm)]">
        <div className="max-w-4xl mx-auto px-3 sm:px-6 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[var(--color-primary-light)] text-[var(--color-primary)] border border-[var(--color-primary)]/20 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="generator-screen-title"
                className="text-sm sm:text-base font-bold text-[var(--text-main)] leading-tight truncate"
              >
                Generar horarios
              </h2>
              <p className="text-[11px] text-[var(--text-muted)] truncate">
                Configura tus materias, restricciones y preferencias
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-muted)] hover:text-[var(--text-main)] hover:border-[var(--border-strong)] transition-colors shrink-0"
            aria-label="Cerrar generador"
            title="Cerrar (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Barra de 3 pasos */}
        <nav
          aria-label="Pasos del generador"
          className="max-w-4xl mx-auto px-3 sm:px-6 pb-3"
        >
          <ol className="grid grid-cols-3 gap-1.5 sm:gap-2">
            {STEPS.map((item) => {
              const isCurrent = step === item.id;
              return (
                <li key={item.id} className="min-w-0">
                  <button
                    type="button"
                    onClick={() => setStep(item.id)}
                    aria-current={isCurrent ? 'step' : undefined}
                    className={`w-full px-2 sm:px-3 py-2 rounded-lg border text-xs font-medium transition-colors flex items-center justify-center gap-1.5 min-w-0 ${
                      isCurrent
                        ? 'border-[var(--color-primary)] bg-[var(--color-primary-light)] text-[var(--color-primary)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-muted)] hover:text-[var(--text-main)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <span
                      className={`w-5 h-5 rounded-full text-[11px] font-semibold flex items-center justify-center shrink-0 ${
                        isCurrent
                          ? 'bg-[var(--color-primary)] text-white'
                          : 'bg-[var(--bg-surface)] text-[var(--text-muted)] border border-[var(--border-subtle)]'
                      }`}
                    >
                      {item.id + 1}
                    </span>
                    <span className="truncate">{item.label}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>
      </header>

      {/* Contenido del paso activo */}
      <main className="flex-1 overflow-y-auto overflow-x-hidden min-w-0">
        {step === 0 ? (
          <StepSubjects
            offer={offer}
            selected={selected}
            completadas={completadas}
            showAntecedentes={showAntecedentes}
            config={config}
            dismissedKeys={dismissedKeys}
            onChangeConfig={setConfig}
            onDismissKey={handleDismissKey}
            onRestoreKey={handleRestoreKey}
          />
        ) : (
          <div className="h-full min-h-[260px] flex items-center justify-center p-6">
            <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl px-6 py-8 text-center max-w-sm w-full">
              <p className="text-sm font-semibold text-[var(--text-main)]">
                {STEPS[step].label}
              </p>
              <p className="text-xs text-[var(--text-muted)] mt-1.5">
                Próximamente
              </p>
            </div>
          </div>
        )}
      </main>

      {/* Pie de navegación entre pasos */}
      <footer className="bg-[var(--bg-surface)] border-t border-[var(--border-subtle)] shrink-0">
        <div className="max-w-4xl mx-auto px-3 sm:px-6 py-3 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setStep((prev) => (prev > 0 ? ((prev - 1) as GeneratorStep) : prev))}
            disabled={step === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs font-medium text-[var(--text-main)] hover:border-[var(--border-strong)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Anterior</span>
          </button>

          <span className="text-[11px] text-[var(--text-muted)] font-medium">
            Paso {step + 1} de {STEPS.length}
          </span>

          <button
            type="button"
            onClick={() => setStep((prev) => (prev < 2 ? ((prev + 1) as GeneratorStep) : prev))}
            disabled={step === 2}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--color-primary)] text-white text-xs font-medium hover:bg-[var(--color-primary-hover)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            <span>Siguiente</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </footer>
    </div>
  );
}
