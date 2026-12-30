import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Loader2, Sparkles, X } from 'lucide-react';
import mallaCurricular from '../../data/mallaCurricular.json';
import { Activity } from '../../types';
import { Diagnostic } from '../../utils/generator';
import { VarietyLevel } from '../../utils/diversity';
import {
  GeneratorConfig,
  buildGeneratorRequest,
  getSubjectKey,
  loadGeneratorConfig,
  saveGeneratorConfig,
} from '../../utils/generatorConfig';
import { RankedOption } from '../../utils/ranking';
import type {
  GeneratorWorkerRequest,
  GeneratorWorkerResponse,
} from '../../workers/generator.worker';
import { ConfirmDialog } from '../ConfirmDialog';
import { GeneratorResults } from './GeneratorResults';
import { StepPreferences } from './StepPreferences';
import { StepRestrictions } from './StepRestrictions';
import { StepSubjects } from './StepSubjects';

export interface GenerationOutput {
  options: RankedOption[];
  truncated: boolean;
  diagnostics: Diagnostic[];
  relaxed?: boolean;
  maxSubjectDiff?: number;
}

export interface GenerationMeta {
  missingKeys: string[];
  optionalCount: number;
  markedOptionalsCount: number;
  varietyLevel?: VarietyLevel;
  dayStart?: number;
  dayEnd?: number;
  exemptActivityIds?: string[];
  asyncCounts?: boolean;
}

export interface SavedGeneratorResults {
  signature: string;
  output: GenerationOutput;
  meta: GenerationMeta;
}

export interface GeneratorScreenProps {
  offer: Activity[];
  selected: Activity[];
  completadas: Set<string>;
  showAntecedentes: boolean;
  savedResults: SavedGeneratorResults | null;
  onSaveResults: (results: SavedGeneratorResults | null) => void;
  onApply: (activities: Activity[]) => void;
  onClose: () => void;
}

type GeneratorStep = 0 | 1 | 2;
type GeneratorView = 'wizard' | 'searching' | 'results';

function serializeActivitiesForSignature(activities: Activity[]): unknown[] {
  return activities
    .map((act) => ({
      id: act.id,
      asignatura: act.asignatura,
      grupo: act.grupo,
      modalidad: act.modalidad,
      profesor: act.profesor,
      creditos: act.creditos ?? '',
      antecedentes: act.antecedentes ?? '',
      schedules: act.schedules.map((s) => [
        s.day,
        s.timeRange.start,
        s.timeRange.end,
        s.isAsync === true ? 1 : s.isAsync === false ? 0 : null,
      ]),
    }))
    .sort((a, b) => a.id.localeCompare(b.id));
}

function serializeRecordSorted<T>(record: Record<string, T>): [string, T][] {
  return Object.keys(record)
    .sort()
    .map((key) => [key, record[key]]);
}

function computeGeneratorSignature(params: {
  config: GeneratorConfig;
  offer: Activity[];
  selected: Activity[];
  completadas: Set<string>;
  showAntecedentes: boolean;
}): string {
  const { config, offer, selected, completadas, showAntecedentes } = params;
  // Excluye deliberadamente config.collapsedSections
  const payload = {
    config: {
      subjects: config.subjects
        .map((s) => ({
          key: s.key,
          tag: s.tag,
          fixedActivityId: s.fixedActivityId ?? null,
          allowedActivityIds: s.allowedActivityIds ? s.allowedActivityIds.slice().sort() : null,
        }))
        .sort((a, b) => a.key.localeCompare(b.key)),
      optionalCount: config.optionalCount,
      minCredits: config.minCredits ?? null,
      maxCredits: config.maxCredits ?? null,
      dayStart: config.dayStart ?? null,
      dayEnd: config.dayEnd ?? null,
      blocks: config.blocks
        .map((b) => [b.day, b.start, b.end] as const)
        .sort((a, b) => a[0].localeCompare(b[0]) || a[1] - b[1] || a[2] - b[2]),
      asyncCounts: config.asyncCounts,
      asyncMarks: serializeRecordSorted(config.asyncMarks),
      professorPrefs: serializeRecordSorted(config.professorPrefs),
      order: config.order,
      gapTolerance: config.gapTolerance,
      varietyEnabled: config.varietyEnabled,
      varietyLevel: config.varietyLevel,
      dismissedCalendarIds: config.dismissedCalendarIds.slice().sort(),
    },
    offer: serializeActivitiesForSignature(offer),
    selected: serializeActivitiesForSignature(selected),
    completadas: Array.from(completadas).sort(),
    showAntecedentes,
  };
  return JSON.stringify(payload);
}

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
  savedResults = null,
  onSaveResults,
  onApply,
  onClose,
}: GeneratorScreenProps) {
  const [step, setStep] = useState<GeneratorStep>(0);
  const [view, setView] = useState<GeneratorView>('wizard');
  const [generationOutput, setGenerationOutput] = useState<GenerationOutput | null>(null);
  const [generationMeta, setGenerationMeta] = useState<GenerationMeta>({
    missingKeys: [],
    optionalCount: 0,
    markedOptionalsCount: 0,
    varietyLevel: undefined,
  });
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [pendingApplyOption, setPendingApplyOption] = useState<RankedOption | null>(null);
  const [isStepDialogOpen, setIsStepDialogOpen] = useState(false);
  const [areDayBoundsValid, setAreDayBoundsValid] = useState(true);
  const isDayBoundsInvalid = step === 1 && !areDayBoundsValid;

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

  const workerRef = useRef<Worker | null>(null);
  const mainRef = useRef<HTMLElement | null>(null);

  // Todas las vistas comparten el contenedor con scroll: cada una debe abrir arriba.
  useLayoutEffect(() => {
    if (mainRef.current) mainRef.current.scrollTop = 0;
  }, [step, view]);

  const terminateWorker = useCallback(() => {
    if (workerRef.current) {
      workerRef.current.terminate();
      workerRef.current = null;
    }
  }, []);

  const handleClose = useCallback(() => {
    terminateWorker();
    onClose();
  }, [terminateWorker, onClose]);

  useEffect(() => {
    return () => {
      terminateWorker();
    };
  }, [terminateWorker]);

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

  const subjectNamesByKey = useMemo<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (let i = 0; i < mallaCurricular.materias.length; i++) {
      const m = mallaCurricular.materias[i];
      map[m.id] = m.nombre;
    }
    for (let i = 0; i < mallaCurricular.hitos.length; i++) {
      const h = mallaCurricular.hitos[i];
      map[`HITO:${h.id}`] = h.nombre;
    }
    for (let i = 0; i < offer.length; i++) {
      const act = offer[i];
      const key = getSubjectKey(act);
      const label = act.asignatura.trim() || act.asignatura;
      if (label) {
        map[key] = label;
      }
    }
    for (let i = 0; i < selected.length; i++) {
      const act = selected[i];
      const key = getSubjectKey(act);
      const label = act.asignatura.trim() || act.asignatura;
      if (label) {
        map[key] = label;
      }
    }
    return map;
  }, [offer, selected]);

  const removedCalendarActivities = useMemo(() => {
    if (!pendingApplyOption) return [];
    const nextIds = new Set(pendingApplyOption.activities.map((act) => act.id));
    return selected.filter((sel) => !nextIds.has(sel.id));
  }, [pendingApplyOption, selected]);

  const confirmApplyMessage = useMemo(() => {
    if (!pendingApplyOption) return '';
    const count = pendingApplyOption.activities.length;
    const countLabel = `${count} ${count === 1 ? 'materia' : 'materias'}`;

    if (removedCalendarActivities.length > 0) {
      const removedNames = removedCalendarActivities.map((act) =>
        act.grupo ? `${act.asignatura} (Grupo ${act.grupo})` : act.asignatura
      );
      const removedLabel =
        removedNames.length === 1
          ? removedNames[0]
          : `${removedNames.slice(0, -1).join(', ')} y ${removedNames[removedNames.length - 1]}`;
      const verb = removedNames.length === 1 ? 'Se quitará' : 'Se quitarán';
      return `Se reemplazará tu calendario actual por esta opción (${countLabel}). ${verb} del calendario: ${removedLabel}.`;
    }

    if (selected.length === 0) {
      return `Se aplicará esta opción (${countLabel}) a tu calendario.`;
    }

    return `Se aplicará esta opción (${countLabel}) a tu calendario. No se quitará ninguna de tus materias actuales.`;
  }, [pendingApplyOption, removedCalendarActivities, selected.length]);

  const isFirstRender = useRef(true);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    saveGeneratorConfig(config);
  }, [config]);

  const currentSignature = useMemo(
    () =>
      computeGeneratorSignature({
        config,
        offer,
        selected,
        completadas,
        showAntecedentes,
      }),
    [config, offer, selected, completadas, showAntecedentes]
  );

  const hasMatchingSavedResults =
    savedResults !== null && savedResults.signature === currentSignature;

  useEffect(() => {
    if (savedResults !== null && savedResults.signature !== currentSignature) {
      onSaveResults(null);
    }
  }, [savedResults, currentSignature, onSaveResults]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Un desplegable abierto ya consumió este Escape para cerrarse
      if (e.key === 'Escape' && !e.defaultPrevented) {
        if (pendingApplyOption !== null || isStepDialogOpen) {
          return;
        }
        handleClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [handleClose, pendingApplyOption, isStepDialogOpen]);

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

  const handleGenerate = () => {
    terminateWorker();

    const request = buildGeneratorRequest({
      config,
      offer,
      selected,
      completadas,
      showAntecedentes,
      dismissedKeys,
    });

    const markedOptionalsCount = request.generatorInput.subjects.filter(
      (subj) => subj.tag === 'opcional'
    ).length;

    const varietyLevel = config.varietyEnabled ? config.varietyLevel : undefined;
    const requestSignature = currentSignature;
    const nextMeta: GenerationMeta = {
      missingKeys: request.missingKeys,
      optionalCount: config.optionalCount,
      markedOptionalsCount,
      varietyLevel,
      dayStart: request.generatorInput.dayStart,
      dayEnd: request.generatorInput.dayEnd,
      exemptActivityIds: request.rankingPrefs.exemptActivityIds,
      asyncCounts: request.generatorInput.asyncCounts,
    };

    setGenerationMeta(nextMeta);
    setGenerationOutput(null);
    setGenerationError(null);
    setView('searching');

    try {
      const worker = new Worker(
        new URL('../../workers/generator.worker.ts', import.meta.url),
        { type: 'module' }
      );
      workerRef.current = worker;

      worker.onmessage = (event: MessageEvent<GeneratorWorkerResponse>) => {
        if (workerRef.current !== worker) return;
        const data = event.data;
        terminateWorker();
        const nextOutput: GenerationOutput = {
          options: data.options.filter((opt) => opt.activities.length > 0),
          truncated: data.truncated,
          diagnostics: data.diagnostics,
          relaxed: data.relaxed,
          maxSubjectDiff: data.maxSubjectDiff,
        };
        setGenerationOutput(nextOutput);
        onSaveResults({
          signature: requestSignature,
          output: nextOutput,
          meta: nextMeta,
        });
        setView('results');
      };

      worker.onerror = (event: ErrorEvent) => {
        if (workerRef.current !== worker) return;
        terminateWorker();
        setGenerationError(
          event.message || 'Ocurrió un error inesperado al generar los horarios.'
        );
        setGenerationOutput({
          options: [],
          truncated: false,
          diagnostics: [],
        });
        setView('results');
      };

      const payload: GeneratorWorkerRequest = {
        generatorInput: request.generatorInput,
        rankingPrefs: request.rankingPrefs,
        ...(varietyLevel !== undefined ? { variety: { level: varietyLevel } } : {}),
      };
      worker.postMessage(payload);
    } catch (err) {
      terminateWorker();
      setGenerationError(
        err instanceof Error
          ? err.message
          : 'No se pudo iniciar la búsqueda en segundo plano.'
      );
      setGenerationOutput({
        options: [],
        truncated: false,
        diagnostics: [],
      });
      setView('results');
    }
  };

  const handleCancelSearch = () => {
    terminateWorker();
    setView('wizard');
  };

  const handleBackToAdjust = () => {
    terminateWorker();
    setPendingApplyOption(null);
    setView('wizard');
  };

  const handleViewSavedResults = () => {
    if (!savedResults || savedResults.signature !== currentSignature) return;
    terminateWorker();
    setPendingApplyOption(null);
    setGenerationError(null);
    setGenerationMeta(savedResults.meta);
    setGenerationOutput(savedResults.output);
    setView('results');
  };

  const handleConfirmApply = () => {
    if (!pendingApplyOption) return;
    const activitiesToApply = pendingApplyOption.activities;
    const nextConfig: GeneratorConfig = {
      ...config,
      dismissedCalendarIds: [],
    };
    saveGeneratorConfig(nextConfig);
    setConfig(nextConfig);
    setPendingApplyOption(null);
    terminateWorker();
    onApply(activitiesToApply);
  };

  // El encabezado y el pie siguen el ancho del contenido: Materias es más ancho en horizontal.
  const barWidth =
    view === 'wizard' && step === 0 ? 'max-w-4xl lg:landscape:max-w-7xl' : 'max-w-4xl';

  return (
    <div
      className="touch-targets fixed inset-0 z-[200] bg-[var(--bg-app)] text-[var(--text-main)] flex flex-col w-full max-w-[100vw] overflow-hidden transition-colors duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="generator-screen-title"
    >
      {/* Encabezado: una fila en escritorio y celular girado; en vertical los pasos bajan a la segunda */}
      <header className="bg-[var(--bg-surface)] border-b border-[var(--border-subtle)] shrink-0 overflow-hidden [scrollbar-gutter:stable]">
        <div
          className={`${barWidth} w-full mx-auto px-3 sm:px-6 py-1.5 md:py-2 grid grid-cols-[minmax(0,1fr)_auto] md:min-h-[62px] md:grid-cols-[auto_minmax(0,1fr)_auto] lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] short:py-1 short:min-h-[54px] short:grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5`}
        >
          <h2
            id="generator-screen-title"
            className="text-sm sm:text-base font-bold text-[var(--text-main)] leading-tight truncate"
          >
            Generar horarios
          </h2>

          {/* Pasos (solo visibles al configurar) */}
          {view === 'wizard' && (
            <nav
              aria-label="Pasos del generador"
              className="col-span-2 row-start-2 md:col-span-1 md:col-start-2 md:row-start-1 short:col-span-1 short:col-start-2 short:row-start-1 short:justify-self-start md:justify-self-start min-w-0"
            >
              <ol className="grid grid-cols-3 md:flex short:flex gap-0.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)]">
                {STEPS.map((item) => {
                  const isCurrent = step === item.id;
                  const isTabDisabled = isDayBoundsInvalid && item.id === 2;
                  return (
                    <li key={item.id} className="min-w-0">
                      <button
                        type="button"
                        onClick={() => {
                          if (isTabDisabled) return;
                          setStep(item.id);
                        }}
                        disabled={isTabDisabled}
                        aria-current={isCurrent ? 'step' : undefined}
                        className={`w-full min-h-[44px] px-1 sm:px-3 rounded-[7px] text-xs font-medium transition-colors flex items-center justify-center gap-1.5 min-w-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-primary)] disabled:opacity-40 disabled:cursor-not-allowed ${
                          isCurrent
                            ? 'bg-[var(--color-primary-light)] text-[var(--color-primary)]'
                            : 'text-[var(--text-muted)] enabled:hover:text-[var(--text-main)] enabled:hover:bg-[var(--bg-surface-hover)]'
                        }`}
                      >
                        <span
                          className={`w-5 h-5 rounded-full text-[11px] font-semibold flex items-center justify-center shrink-0 max-[359px]:hidden short:max-[719px]:hidden ${
                            isCurrent
                              ? 'bg-[var(--color-primary-solid)] text-white'
                              : 'bg-[var(--bg-surface)] border border-[var(--border-subtle)]'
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
          )}

          <div className="col-start-2 row-start-1 md:col-start-3 short:col-start-3 justify-self-end flex items-center gap-2">
            {view === 'wizard' && hasMatchingSavedResults && (
              <button
                type="button"
                onClick={handleViewSavedResults}
                aria-label="Ver últimos resultados"
                title="Resultados guardados para esta configuración"
                className="min-h-[44px] inline-flex items-center px-3 rounded-lg border border-[var(--color-primary)]/40 bg-[var(--color-primary-light)] text-[var(--color-primary)] text-xs font-medium whitespace-nowrap hover:border-[var(--color-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] transition-colors cursor-pointer"
              >
                <span className="md:hidden">Resultados</span>
                <span className="hidden md:inline">Ver últimos resultados</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleClose}
              className="w-11 h-11 inline-flex items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-muted)] hover:text-[var(--text-main)] hover:border-[var(--border-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] transition-colors shrink-0 cursor-pointer"
              aria-label="Cerrar generador"
              title="Cerrar (Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Contenido principal */}
      <main
        ref={mainRef}
        className="relative flex-1 overflow-y-auto overflow-x-hidden min-w-0 [scrollbar-gutter:stable]"
      >
        {view === 'wizard' && (
          <>
            {step === 0 && (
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
                onConfirmDialogOpenChange={setIsStepDialogOpen}
              />
            )}
            {step === 1 && (
              <StepRestrictions
                config={config}
                onChangeConfig={setConfig}
                onDayBoundsValidityChange={setAreDayBoundsValid}
              />
            )}
            {step === 2 && (
              <StepPreferences
                offer={offer}
                config={config}
                onChangeConfig={setConfig}
              />
            )}
          </>
        )}

        {view === 'searching' && (
          <div className="w-full max-w-4xl mx-auto px-3 sm:px-6 py-12 sm:py-16 flex items-center justify-center min-h-[60vh]">
            <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl p-6 sm:p-8 max-w-sm w-full text-center space-y-4 shadow-[var(--shadow-sm)]">
              <div className="w-12 h-12 rounded-full bg-[var(--color-primary-light)] border border-[var(--color-primary)]/20 text-[var(--color-primary)] flex items-center justify-center mx-auto">
                <Loader2 className="w-6 h-6 animate-spin" />
              </div>
              <div className="space-y-1">
                <p className="text-base font-semibold text-[var(--text-main)]">
                  Buscando…
                </p>
                <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                  Evaluando combinaciones de grupos y ordenando las mejores opciones.
                </p>
              </div>
              <button
                type="button"
                onClick={handleCancelSearch}
                className="inline-flex items-center justify-center px-4 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs font-medium text-[var(--text-main)] hover:border-[var(--border-strong)] transition-colors"
              >
                Cancelar
              </button>
            </div>
          </div>
        )}

        {view === 'results' && generationOutput && (
          <GeneratorResults
            options={generationOutput.options}
            truncated={generationOutput.truncated}
            diagnostics={generationOutput.diagnostics}
            missingKeys={generationMeta.missingKeys}
            subjectNamesByKey={subjectNamesByKey}
            completadas={completadas}
            showAntecedentes={showAntecedentes}
            optionalCount={generationMeta.optionalCount}
            markedOptionalsCount={generationMeta.markedOptionalsCount}
            varietyLevel={generationMeta.varietyLevel}
            relaxed={generationOutput.relaxed}
            maxSubjectDiff={generationOutput.maxSubjectDiff}
            dayStart={generationMeta.dayStart}
            dayEnd={generationMeta.dayEnd}
            exemptActivityIds={generationMeta.exemptActivityIds}
            asyncCounts={generationMeta.asyncCounts}
            errorMessage={generationError}
            onBackToAdjust={handleBackToAdjust}
            onApplyOption={setPendingApplyOption}
          />
        )}
      </main>

      {/* Pie de navegación entre pasos (solo visible al configurar) */}
      {view === 'wizard' && (
        <footer className="bg-[var(--bg-surface)] border-t border-[var(--border-subtle)] shrink-0 overflow-hidden [scrollbar-gutter:stable]">
          <div
            className={`${barWidth} w-full mx-auto px-3 sm:px-6 py-3 short:py-1 flex items-center justify-between gap-3`}
          >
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

            {step < 2 ? (
              <button
                type="button"
                onClick={() => {
                  if (isDayBoundsInvalid) return;
                  setStep((prev) => (prev < 2 ? ((prev + 1) as GeneratorStep) : prev));
                }}
                disabled={isDayBoundsInvalid}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--color-primary-solid)] text-white text-xs font-medium hover:bg-[var(--color-primary-hover)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                <span>Siguiente</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleGenerate}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[var(--color-primary-solid)] text-white text-xs font-medium hover:bg-[var(--color-primary-hover)] transition-colors"
              >
                <Sparkles className="w-4 h-4" />
                <span>Generar horarios</span>
              </button>
            )}
          </div>
        </footer>
      )}

      <ConfirmDialog
        isOpen={pendingApplyOption !== null}
        title="Aplicar horario al calendario"
        message={confirmApplyMessage}
        confirmText="Aplicar al calendario"
        cancelText="Cancelar"
        variant={removedCalendarActivities.length > 0 ? 'warning' : 'info'}
        onConfirm={handleConfirmApply}
        onCancel={() => setPendingApplyOption(null)}
      />
    </div>
  );
}
