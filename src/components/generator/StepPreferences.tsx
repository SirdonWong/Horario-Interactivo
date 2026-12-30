import React, { useMemo, useRef, useState } from 'react';
import * as Select from '@radix-ui/react-select';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  GripVertical,
  Info,
  Search,
  X,
} from 'lucide-react';
import { AnimatePresence, motion, Reorder, useDragControls } from 'motion/react';
import { Activity } from '../../types';
import { VarietyLevel } from '../../utils/diversity';
import { GeneratorConfig, ProfessorPreference } from '../../utils/generatorConfig';
import { GapTolerance, RankingCriterion } from '../../utils/ranking';

export interface StepPreferencesProps {
  offer: Activity[];
  config: GeneratorConfig;
  onChangeConfig: (updater: (prev: GeneratorConfig) => GeneratorConfig) => void;
}

type ProfessorState = 'neutral' | ProfessorPreference;

const DEFAULT_CRITERIA_ORDER: RankingCriterion[] = [
  'entrada',
  'huecos',
  'dias_libres',
  'profesores',
];

const CRITERION_META: Record<
  RankingCriterion,
  { label: string; description: string; note?: string }
> = {
  entrada: {
    label: 'Entrada',
    description: 'Entrar lo más cerca posible de tu hora de inicio en promedio',
    note: 'Solo actúa si defines una hora de inicio',
  },
  huecos: {
    label: 'Huecos',
    description: 'Menos tiempo libre muerto entre clases del mismo día',
  },
  dias_libres: {
    label: 'Días libres',
    description: 'Más días sin clases de lunes a sábado',
  },
  profesores: {
    label: 'Profesores',
    description: 'Prioriza profesores preferidos y evita penalizados',
  },
};

const GAP_TOLERANCE_OPTIONS: GapTolerance[] = [15, 30, 60];

const VARIETY_LEVEL_OPTIONS: VarietyLevel[] = [1, 2, 3];

const PROFESSOR_STATE_OPTIONS: { value: ProfessorState; label: string }[] = [
  { value: 'neutral', label: 'Neutral' },
  { value: 'preferido', label: 'Preferido' },
  { value: 'penalizado', label: 'Penalizado' },
  { value: 'excluido', label: 'Excluido' },
];

const PROFESSOR_STATE_TONE: Record<ProfessorState, string> = {
  neutral: 'border-[var(--border-subtle)] bg-[var(--bg-surface)]',
  preferido: 'border-[var(--color-success)] bg-green-500/10',
  penalizado: 'border-[var(--color-warning)] bg-amber-500/10',
  excluido: 'border-[var(--color-danger)] bg-red-500/10',
};

interface ProfessorStateSelectProps {
  value: ProfessorState;
  professorLabel: string;
  onChange: (next: ProfessorState) => void;
}

// Mismo desplegable que el mapeo de columnas (ColumnMappingDialog)
function ProfessorStateSelect({ value, professorLabel, onChange }: ProfessorStateSelectProps) {
  const [open, setOpen] = useState(false);
  const currentLabel = PROFESSOR_STATE_OPTIONS.find((opt) => opt.value === value)?.label;

  return (
    <Select.Root
      value={value}
      onValueChange={(next) => onChange(next as ProfessorState)}
      open={open}
      onOpenChange={setOpen}
    >
      <Select.Trigger
        aria-label={`Preferencia para ${professorLabel}`}
        className={`w-32 h-8 shrink-0 flex items-center justify-between gap-2 rounded-lg border px-2.5 text-xs font-medium text-[var(--text-main)] cursor-pointer transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] ${PROFESSOR_STATE_TONE[value]}`}
      >
        <Select.Value>{currentLabel}</Select.Value>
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
                  {PROFESSOR_STATE_OPTIONS.map((opt) => (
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

interface PriorityCriterionItemProps {
  key?: React.Key;
  criterion: RankingCriterion;
  index: number;
  total: number;
  onMove: (index: number, direction: -1 | 1) => void;
}

function PriorityCriterionItem({
  criterion,
  index,
  total,
  onMove,
}: PriorityCriterionItemProps) {
  const dragControls = useDragControls();
  const meta = CRITERION_META[criterion];

  return (
    <Reorder.Item
      value={criterion}
      dragListener={false}
      dragControls={dragControls}
      whileDrag={{ scale: 1.01, boxShadow: '0 8px 20px rgba(0, 0, 0, 0.12)' }}
      className="flex items-center justify-between gap-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2 sm:px-3 py-2.5 min-w-0 select-none"
    >
      <div className="flex items-center gap-2 min-w-0">
        <button
          type="button"
          onPointerDown={(e) => dragControls.start(e)}
          style={{ touchAction: 'none' }}
          className="touch-square touch-none p-2 -ml-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-surface)] cursor-grab active:cursor-grabbing shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]"
          aria-label={`Arrastrar ${meta.label} para reordenar`}
          title="Arrastrar para reordenar"
        >
          <GripVertical className="w-4 h-4" aria-hidden="true" />
        </button>
        <span className="w-6 h-6 rounded-full bg-[var(--color-primary-light)] border border-[var(--color-primary)]/30 text-[var(--color-primary)] text-xs font-semibold flex items-center justify-center shrink-0">
          {index + 1}
        </span>
        <div className="min-w-0">
          <span className="block text-xs sm:text-sm font-semibold text-[var(--text-main)]">
            {meta.label}
          </span>
          <span className="block text-[11px] text-[var(--text-muted)] break-words">
            {meta.description}
          </span>
          {meta.note && (
            <span className="block text-[11px] text-[var(--text-muted)] italic break-words mt-0.5">
              {meta.note}
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={() => onMove(index, -1)}
          disabled={index === 0}
          className="touch-square p-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-main)] hover:border-[var(--border-strong)] disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
          aria-label={`Subir ${meta.label}`}
          title="Subir prioridad"
        >
          <ArrowUp className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onMove(index, 1)}
          disabled={index === total - 1}
          className="touch-square p-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-main)] hover:border-[var(--border-strong)] disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
          aria-label={`Bajar ${meta.label}`}
          title="Bajar prioridad"
        >
          <ArrowDown className="w-3.5 h-3.5" />
        </button>
      </div>
    </Reorder.Item>
  );
}

export function StepPreferences({ offer, config, onChangeConfig }: StepPreferencesProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [isFullListOpen, setIsFullListOpen] = useState(false);
  const fullListToggleRef = useRef<HTMLButtonElement | null>(null);

  // Profesores únicos de la oferta (sin repetidos, insensible a mayúsculas/espacios)
  const professors = useMemo(() => {
    const byNormalized = new Map<string, string>();
    for (let i = 0; i < offer.length; i++) {
      const raw = (offer[i].profesor || '').trim();
      if (!raw) continue;
      const norm = raw.toLowerCase();
      if (!byNormalized.has(norm)) {
        byNormalized.set(norm, raw);
      }
    }
    return Array.from(byNormalized.entries())
      .map(([norm, label]) => ({ norm, label }))
      .sort((a, b) => a.label.localeCompare(b.label, 'es', { sensitivity: 'base' }));
  }, [offer]);

  // Mapa normalizado de preferencias guardadas
  const prefByNorm = useMemo(() => {
    const map = new Map<string, ProfessorPreference>();
    for (const [name, pref] of Object.entries(config.professorPrefs)) {
      const norm = name.trim().toLowerCase();
      if (norm && !map.has(norm)) {
        map.set(norm, pref);
      }
    }
    return map;
  }, [config.professorPrefs]);

  const prefCounts = useMemo(() => {
    let preferidos = 0;
    let penalizados = 0;
    let excluidos = 0;
    for (let i = 0; i < professors.length; i++) {
      const state = prefByNorm.get(professors[i].norm);
      if (state === 'preferido') preferidos++;
      else if (state === 'penalizado') penalizados++;
      else if (state === 'excluido') excluidos++;
    }
    return { preferidos, penalizados, excluidos };
  }, [professors, prefByNorm]);

  // Sin búsqueda ni lista completa solo se ven los profesores ya marcados
  const isSearching = searchTerm.trim() !== '';
  const visibleProfessors = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    if (query) return professors.filter((p) => p.norm.includes(query));
    if (isFullListOpen) return professors;
    return professors.filter((p) => prefByNorm.has(p.norm));
  }, [professors, searchTerm, isFullListOpen, prefByNorm]);

  // Garantiza los 4 criterios en orden
  const orderedCriteria = useMemo<RankingCriterion[]>(() => {
    const seen = new Set<RankingCriterion>();
    const list: RankingCriterion[] = [];
    for (let i = 0; i < config.order.length; i++) {
      const c = config.order[i];
      if (
        (c === 'entrada' || c === 'huecos' || c === 'dias_libres' || c === 'profesores') &&
        !seen.has(c)
      ) {
        seen.add(c);
        list.push(c);
      }
    }
    if (!seen.has('entrada')) {
      list.unshift('entrada');
      seen.add('entrada');
    }
    for (let i = 0; i < DEFAULT_CRITERIA_ORDER.length; i++) {
      const c = DEFAULT_CRITERIA_ORDER[i];
      if (!seen.has(c)) {
        list.push(c);
      }
    }
    return list;
  }, [config.order]);

  const handleSetProfessorState = (
    displayName: string,
    norm: string,
    nextState: ProfessorState
  ) => {
    onChangeConfig((prev) => {
      const nextPrefs: Record<string, ProfessorPreference> = {};
      for (const [k, v] of Object.entries(prev.professorPrefs)) {
        if (k.trim().toLowerCase() !== norm) {
          nextPrefs[k] = v;
        }
      }
      if (nextState !== 'neutral') {
        nextPrefs[displayName] = nextState;
      }
      return {
        ...prev,
        professorPrefs: nextPrefs,
      };
    });
    // La fila desaparece de la lista de marcados: el foco no debe perderse
    if (nextState === 'neutral' && !isSearching && !isFullListOpen) {
      // Se espera a que el desplegable termine de cerrarse y devuelva el foco
      setTimeout(() => fullListToggleRef.current?.focus(), 0);
    }
  };

  const handleMoveCriterion = (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= orderedCriteria.length) return;

    const nextOrder = orderedCriteria.slice();
    const temp = nextOrder[index];
    nextOrder[index] = nextOrder[targetIndex];
    nextOrder[targetIndex] = temp;

    onChangeConfig((prev) => ({
      ...prev,
      order: nextOrder,
    }));
  };

  const handleReorderCriteria = (nextOrder: RankingCriterion[]) => {
    onChangeConfig((prev) => ({
      ...prev,
      order: nextOrder,
    }));
  };

  const handleSelectTolerance = (tolerance: GapTolerance) => {
    onChangeConfig((prev) => ({
      ...prev,
      gapTolerance: tolerance,
    }));
  };

  const handleToggleVariety = () => {
    onChangeConfig((prev) => ({
      ...prev,
      varietyEnabled: !prev.varietyEnabled,
    }));
  };

  const handleSelectVarietyLevel = (level: VarietyLevel) => {
    onChangeConfig((prev) => ({
      ...prev,
      varietyLevel: level,
    }));
  };

  return (
    <div className="w-full max-w-4xl mx-auto px-3 sm:px-6 py-4 sm:py-5 space-y-4 min-w-0">
      {/* Orden de criterios */}
      <section className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl p-3.5 sm:p-5 space-y-3 min-w-0">
        <div>
          <h3 className="text-sm font-semibold text-[var(--text-main)]">
            Orden de prioridad
          </h3>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Define qué criterio pesa más al ordenar los horarios generados.
          </p>
        </div>

        <Reorder.Group
          as="ol"
          axis="y"
          values={orderedCriteria}
          onReorder={handleReorderCriteria}
          className="space-y-2"
        >
          {orderedCriteria.map((criterion, index) => (
            <PriorityCriterionItem
              key={criterion}
              criterion={criterion}
              index={index}
              total={orderedCriteria.length}
              onMove={handleMoveCriterion}
            />
          ))}
        </Reorder.Group>
      </section>

      {/* Tolerancia de huecos */}
      <section className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl p-3.5 sm:p-5 space-y-3 min-w-0">
        <div>
          <h3 className="text-sm font-semibold text-[var(--text-main)]">
            Tolerancia de huecos
          </h3>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Diferencias dentro del mismo bloque de minutos empatan en huecos para dar paso al
            siguiente criterio.
          </p>
        </div>

        <div
          className="grid grid-cols-3 gap-2"
          role="group"
          aria-label="Tolerancia de huecos"
        >
          {GAP_TOLERANCE_OPTIONS.map((minutes) => {
            const isActive = config.gapTolerance === minutes;
            return (
              <button
                key={minutes}
                type="button"
                onClick={() => handleSelectTolerance(minutes)}
                aria-pressed={isActive}
                className={`px-3 py-2 rounded-lg border text-xs sm:text-sm font-medium transition-colors text-center ${
                  isActive
                    ? 'border-[var(--color-primary)] bg-[var(--color-primary-solid)] text-white'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-muted)] hover:text-[var(--text-main)] hover:border-[var(--border-strong)]'
                }`}
              >
                {minutes} min
              </button>
            );
          })}
        </div>
      </section>

      {/* Variar opciones */}
      <section className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl min-w-0 overflow-hidden">
        <button
          type="button"
          role="switch"
          aria-checked={config.varietyEnabled}
          aria-labelledby="variety-switch-label"
          aria-describedby="variety-switch-desc"
          onClick={handleToggleVariety}
          className="w-full min-h-[44px] flex items-start justify-between gap-4 p-3.5 sm:p-5 text-left cursor-pointer transition-colors hover:bg-[var(--bg-surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] focus-visible:ring-inset"
        >
          <span className="min-w-0">
            <span
              id="variety-switch-label"
              className="block text-sm font-semibold text-[var(--text-main)] leading-snug"
            >
              Variar opciones
            </span>
            <span
              id="variety-switch-desc"
              className="block text-xs text-[var(--text-muted)] mt-0.5 leading-relaxed"
            >
              Busca alternativas distintas entre sí en lugar de mostrar horarios muy parecidos.
            </span>
          </span>

          <span
            aria-hidden="true"
            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200 ease-in-out border border-transparent select-none mt-1 ${
              config.varietyEnabled ? 'bg-[var(--color-primary-solid)]' : 'bg-[var(--border-strong)]'
            }`}
          >
            <span
              className={`pointer-events-none inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition duration-200 ease-in-out ${
                config.varietyEnabled ? 'translate-x-[18px]' : 'translate-x-0.5'
              }`}
            />
          </span>
        </button>

        {config.varietyEnabled && (
          <div className="space-y-2.5 px-3.5 sm:px-5 pb-3.5 sm:pb-5">
            <div
              className="grid grid-cols-3 gap-2"
              role="group"
              aria-label="Nivel de variedad"
            >
              {VARIETY_LEVEL_OPTIONS.map((lvl) => {
                const isActive = config.varietyLevel === lvl;
                return (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => handleSelectVarietyLevel(lvl)}
                    aria-pressed={isActive}
                    className={`px-3 py-2 rounded-lg border text-xs sm:text-sm font-medium transition-colors text-center ${
                      isActive
                        ? 'border-[var(--color-primary)] bg-[var(--color-primary-solid)] text-white'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-muted)] hover:text-[var(--text-main)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    Nivel {lvl}
                  </button>
                );
              })}
            </div>

            <div className="flex items-start gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] px-3 py-2 text-xs text-[var(--text-muted)]">
              <Info className="w-4 h-4 text-[var(--color-primary)] shrink-0 mt-0.5" />
              <p className="leading-snug min-w-0">
                A mayor variedad, pueden aparecer opciones peores según tus criterios.
              </p>
            </div>
          </div>
        )}
      </section>

      {/* Preferencias de profesores */}
      <section className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl p-3.5 sm:p-5 space-y-3 min-w-0">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[var(--text-main)]">
              Profesores ({professors.length})
            </h3>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Busca un profesor para marcarlo como preferido, penalizado o excluido.
            </p>
          </div>
          {(prefCounts.preferidos > 0 ||
            prefCounts.penalizados > 0 ||
            prefCounts.excluidos > 0) && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              {prefCounts.preferidos > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-green-500/10 border border-green-500/30 text-[var(--text-main)] font-medium">
                  {prefCounts.preferidos} preferido{prefCounts.preferidos === 1 ? '' : 's'}
                </span>
              )}
              {prefCounts.penalizados > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/30 text-[var(--text-main)] font-medium">
                  {prefCounts.penalizados} penalizado{prefCounts.penalizados === 1 ? '' : 's'}
                </span>
              )}
              {prefCounts.excluidos > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-red-500/10 border border-red-500/30 text-[var(--text-main)] font-medium">
                  {prefCounts.excluidos} excluido{prefCounts.excluidos === 1 ? '' : 's'}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Nota sobre grupos fijos */}
        <div className="flex items-start gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] px-3 py-2 text-xs text-[var(--text-muted)]">
          <Info className="w-4 h-4 text-[var(--color-primary)] shrink-0 mt-0.5" />
          <p className="leading-snug min-w-0">
            Excluir a un profesor no afecta a los grupos fijos (ni a los fijados desde el
            calendario).
          </p>
        </div>

        {/* Buscador de profesores */}
        <div className="relative">
          <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar profesor..."
            aria-label="Buscar profesor"
            className="w-full min-w-0 bg-[var(--bg-app)] text-[var(--text-main)] text-sm border border-[var(--border-subtle)] rounded-lg pl-9 pr-9 py-2 focus:outline-none focus:border-[var(--color-primary)] focus:ring-1 focus:ring-[var(--color-primary)] transition-all"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              className="touch-square absolute right-0 sm:right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--text-muted)] hover:text-[var(--text-main)] rounded-md"
              aria-label="Limpiar búsqueda de profesores"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Lista de profesores: marcados, resultados de búsqueda o todos */}
        {visibleProfessors.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-app)] px-3 py-4 text-center">
            <p className="text-xs text-[var(--text-muted)]">
              {professors.length === 0
                ? 'No hay profesores registrados en la oferta cargada.'
                : isSearching
                  ? 'No se encontraron profesores con esa búsqueda.'
                  : 'Aún no has marcado profesores.'}
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-[var(--border-subtle)] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)]">
            {visibleProfessors.map((prof) => {
              const currentState: ProfessorState = prefByNorm.get(prof.norm) ?? 'neutral';

              return (
                <li key={prof.norm} className="flex items-center gap-1 pl-3 pr-1 py-1.5 min-w-0">
                  <span className="flex-1 min-w-0 pr-1 text-xs sm:text-sm font-medium text-[var(--text-main)] break-words">
                    {prof.label}
                  </span>

                  <ProfessorStateSelect
                    value={currentState}
                    professorLabel={prof.label}
                    onChange={(next) => handleSetProfessorState(prof.label, prof.norm, next)}
                  />

                  <button
                    type="button"
                    onClick={() => handleSetProfessorState(prof.label, prof.norm, 'neutral')}
                    className={`touch-square w-8 h-8 inline-flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] transition-colors shrink-0 cursor-pointer ${
                      currentState === 'neutral' ? 'invisible' : ''
                    }`}
                    aria-label={`Quitar la marca de ${prof.label}`}
                    title="Quitar marca"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {professors.length > 0 && !isSearching && (
          <button
            ref={fullListToggleRef}
            type="button"
            onClick={() => setIsFullListOpen((prev) => !prev)}
            aria-expanded={isFullListOpen}
            className="inline-flex items-center gap-1.5 py-1 pr-2 rounded-md text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-main)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] transition-colors cursor-pointer"
          >
            <ChevronDown
              className={`w-3.5 h-3.5 shrink-0 transition-transform ${isFullListOpen ? 'rotate-180' : ''}`}
            />
            <span>
              {isFullListOpen
                ? 'Mostrar solo los marcados'
                : `Ver todos los profesores (${professors.length})`}
            </span>
          </button>
        )}
      </section>
    </div>
  );
}
