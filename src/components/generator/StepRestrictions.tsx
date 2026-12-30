import React, { useEffect, useRef, useState } from 'react';
import { Clock, Plus, Sunrise, Trash2, Undo2, Wifi, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { DAYS, DayOfWeek } from '../../types';
import { TimeBlock } from '../../utils/generator';
import { GeneratorConfig } from '../../utils/generatorConfig';
import { formatTime } from '../../utils/time';
import { TimeSelectInput } from '../TimeSelectInput';

export interface StepRestrictionsProps {
  config: GeneratorConfig;
  onChangeConfig: (updater: (prev: GeneratorConfig) => GeneratorConfig) => void;
  onDayBoundsValidityChange?: (isValid: boolean) => void;
}

const FULL_DAY_START = 0;
const FULL_DAY_END = 1440;
const UNDO_TIMEOUT_MS = 2500;

interface LastRemovedBlock {
  block: TimeBlock;
  index: number;
}

function parseTimeInput(value: string): number | null {
  const match = value.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);
  if (Number.isNaN(hours) || Number.isNaN(minutes) || hours > 23 || minutes > 59) {
    return null;
  }
  return hours * 60 + minutes;
}

function isFullDayBlock(block: TimeBlock): boolean {
  return block.start === FULL_DAY_START && block.end === FULL_DAY_END;
}

export function StepRestrictions({
  config,
  onChangeConfig,
  onDayBoundsValidityChange,
}: StepRestrictionsProps) {
  const [selectedDay, setSelectedDay] = useState<DayOfWeek>('Lunes');
  const [allDay, setAllDay] = useState<boolean>(false);
  const [startTime, setStartTime] = useState<string>('07:00');
  const [endTime, setEndTime] = useState<string>('09:00');
  const [dayStartText, setDayStartText] = useState<string>(() =>
    config.dayStart !== undefined ? formatTime(config.dayStart) : ''
  );
  const [dayEndText, setDayEndText] = useState<string>(() =>
    config.dayEnd !== undefined ? formatTime(config.dayEnd) : ''
  );
  const lastCommittedDayStartRef = useRef<number | undefined>(config.dayStart);
  const lastCommittedDayEndRef = useRef<number | undefined>(config.dayEnd);
  const [lastRemoved, setLastRemoved] = useState<LastRemovedBlock | null>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (config.dayStart !== lastCommittedDayStartRef.current) {
      lastCommittedDayStartRef.current = config.dayStart;
      setDayStartText(config.dayStart !== undefined ? formatTime(config.dayStart) : '');
    }
  }, [config.dayStart]);

  useEffect(() => {
    if (config.dayEnd !== lastCommittedDayEndRef.current) {
      lastCommittedDayEndRef.current = config.dayEnd;
      setDayEndText(config.dayEnd !== undefined ? formatTime(config.dayEnd) : '');
    }
  }, [config.dayEnd]);

  const parsedDayStart = dayStartText.trim() === '' ? null : parseTimeInput(dayStartText);
  const parsedDayEnd = dayEndText.trim() === '' ? null : parseTimeInput(dayEndText);
  const isDayStartFormatInvalid = dayStartText.trim() !== '' && parsedDayStart === null;
  const isDayEndFormatInvalid = dayEndText.trim() !== '' && parsedDayEnd === null;
  const isDayOrderInvalid =
    parsedDayStart !== null && parsedDayEnd !== null && parsedDayEnd <= parsedDayStart;
  const isDayBoundsValid =
    !isDayStartFormatInvalid && !isDayEndFormatInvalid && !isDayOrderInvalid;

  useEffect(() => {
    onDayBoundsValidityChange?.(isDayBoundsValid);
  }, [isDayBoundsValid, onDayBoundsValidityChange]);

  const commitDayBounds = (nextStartText: string, nextEndText: string) => {
    const startTrimmed = nextStartText.trim();
    const endTrimmed = nextEndText.trim();
    const nextStartMin = startTrimmed === '' ? null : parseTimeInput(startTrimmed);
    const nextEndMin = endTrimmed === '' ? null : parseTimeInput(endTrimmed);

    const startFormatBad = startTrimmed !== '' && nextStartMin === null;
    const endFormatBad = endTrimmed !== '' && nextEndMin === null;
    const orderBad =
      nextStartMin !== null && nextEndMin !== null && nextEndMin <= nextStartMin;

    if (orderBad) {
      return;
    }

    onChangeConfig((prev) => {
      const next: GeneratorConfig = { ...prev };

      if (startTrimmed === '') {
        delete next.dayStart;
      } else if (!startFormatBad && nextStartMin !== null) {
        next.dayStart = nextStartMin;
      }

      if (endTrimmed === '') {
        delete next.dayEnd;
      } else if (!endFormatBad && nextEndMin !== null) {
        next.dayEnd = nextEndMin;
      }

      lastCommittedDayStartRef.current = next.dayStart;
      lastCommittedDayEndRef.current = next.dayEnd;
      return next;
    });
  };

  const handleDayStartChange = (val: string) => {
    setDayStartText(val);
    commitDayBounds(val, dayEndText);
  };

  const handleDayEndChange = (val: string) => {
    setDayEndText(val);
    commitDayBounds(dayStartText, val);
  };

  const handleClearDayStart = () => {
    setDayStartText('');
    commitDayBounds('', dayEndText);
  };

  const handleClearDayEnd = () => {
    setDayEndText('');
    commitDayBounds(dayStartText, '');
  };

  const clearUndoTimer = () => {
    if (undoTimerRef.current !== null) {
      clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      if (undoTimerRef.current !== null) {
        clearTimeout(undoTimerRef.current);
      }
    };
  }, []);

  const startMinutes = parseTimeInput(startTime);
  const endMinutes = parseTimeInput(endTime);
  const isRangeValid =
    allDay || (startMinutes !== null && endMinutes !== null && endMinutes > startMinutes);

  const candidateStart = allDay ? FULL_DAY_START : (startMinutes ?? 0);
  const candidateEnd = allDay ? FULL_DAY_END : (endMinutes ?? 0);

  const isDuplicate =
    isRangeValid &&
    config.blocks.some(
      (b) => b.day === selectedDay && b.start === candidateStart && b.end === candidateEnd
    );

  const handleAddBlock = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isRangeValid || isDuplicate) return;

    const newBlock: TimeBlock = {
      day: selectedDay,
      start: candidateStart,
      end: candidateEnd,
    };

    onChangeConfig((prev) => ({
      ...prev,
      blocks: [...prev.blocks, newBlock],
    }));
  };

  const handleRemoveBlock = (index: number) => {
    const removed = config.blocks[index];
    if (!removed) return;

    onChangeConfig((prev) => ({
      ...prev,
      blocks: prev.blocks.filter((_, i) => i !== index),
    }));

    clearUndoTimer();
    setLastRemoved({ block: removed, index });
    undoTimerRef.current = setTimeout(() => {
      setLastRemoved(null);
      undoTimerRef.current = null;
    }, UNDO_TIMEOUT_MS);
  };

  const handleUndoRemove = () => {
    if (!lastRemoved) return;
    const { block, index } = lastRemoved;

    clearUndoTimer();
    setLastRemoved(null);

    onChangeConfig((prev) => {
      const alreadyExists = prev.blocks.some(
        (b) => b.day === block.day && b.start === block.start && b.end === block.end
      );
      if (alreadyExists) return prev;
      const nextBlocks = prev.blocks.slice();
      const insertAt = Math.min(index, nextBlocks.length);
      nextBlocks.splice(insertAt, 0, block);
      return {
        ...prev,
        blocks: nextBlocks,
      };
    });
  };

  const handleToggleAsyncCounts = () => {
    onChangeConfig((prev) => ({
      ...prev,
      asyncCounts: !prev.asyncCounts,
    }));
  };

  return (
    <div className="w-full max-w-4xl mx-auto px-3 sm:px-6 py-4 sm:py-5 space-y-4 min-w-0">
      {/* Sección de horario de inicio y cierre */}
      <section className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl p-3.5 sm:p-5 space-y-3.5 min-w-0">
        <div className="flex items-start gap-2.5 min-w-0">
          <span
            aria-hidden="true"
            className="w-8 h-8 rounded-lg bg-[var(--color-primary-light)] text-[var(--color-primary)] border border-[var(--color-primary)]/20 flex items-center justify-center shrink-0 mt-0.5"
          >
            <Sunrise className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-[var(--text-main)]">
              Horario del día
            </h3>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Define opcionalmente tu hora de inicio y cierre. Las materias fijas y actividades
              personalizadas no se descartan aunque queden fuera de este rango.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="min-w-0">
            <label
              htmlFor="day-start-time"
              className="block text-xs font-medium text-[var(--text-main)] mb-1"
            >
              Inicio
            </label>
            <div className="flex items-center gap-1.5 min-w-0">
              <div className="flex-1 min-w-0">
                <TimeSelectInput
                  id="day-start-time"
                  value={dayStartText}
                  placeholder="Sin inicio"
                  onChange={handleDayStartChange}
                  isInvalid={isDayStartFormatInvalid || isDayOrderInvalid}
                  inputClassName="h-9 px-3 text-sm min-w-0"
                />
              </div>
              {(dayStartText !== '' || config.dayStart !== undefined) && (
                <button
                  type="button"
                  onClick={handleClearDayStart}
                  aria-label="Borrar inicio"
                  title="Borrar inicio"
                  className="touch-square h-9 w-9 inline-flex items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-muted)] hover:text-[var(--color-danger-text)] hover:border-[var(--color-danger)]/50 transition-colors shrink-0 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          <div className="min-w-0">
            <label
              htmlFor="day-end-time"
              className="block text-xs font-medium text-[var(--text-main)] mb-1"
            >
              Cierre
            </label>
            <div className="flex items-center gap-1.5 min-w-0">
              <div className="flex-1 min-w-0">
                <TimeSelectInput
                  id="day-end-time"
                  value={dayEndText}
                  placeholder="Sin cierre"
                  onChange={handleDayEndChange}
                  isInvalid={isDayEndFormatInvalid || isDayOrderInvalid}
                  inputClassName="h-9 px-3 text-sm min-w-0"
                />
              </div>
              {(dayEndText !== '' || config.dayEnd !== undefined) && (
                <button
                  type="button"
                  onClick={handleClearDayEnd}
                  aria-label="Borrar cierre"
                  title="Borrar cierre"
                  className="touch-square h-9 w-9 inline-flex items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-muted)] hover:text-[var(--color-danger-text)] hover:border-[var(--color-danger)]/50 transition-colors shrink-0 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </div>

        {(isDayStartFormatInvalid || isDayEndFormatInvalid) && (
          <p className="text-xs text-[var(--color-danger-text)]">
            Ingresa horas válidas en formato HH:MM (por ejemplo, 08:00 o 18:00).
          </p>
        )}

        {!isDayStartFormatInvalid && !isDayEndFormatInvalid && isDayOrderInvalid && (
          <p className="text-xs text-[var(--color-danger-text)]">
            La hora de cierre debe ser posterior a la hora de inicio.
          </p>
        )}
      </section>

      {/* Sección de bloqueos horarios */}
      <section className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl p-3.5 sm:p-5 space-y-4 min-w-0">
        <div>
          <h3 className="text-sm font-semibold text-[var(--text-main)]">
            Bloqueos de horario
          </h3>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Evita que el generador proponga materias en días u horarios donde no estás disponible.
          </p>
        </div>

        <form onSubmit={handleAddBlock} className="space-y-3.5">
          {/* Selector de día */}
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-[var(--text-main)]">
              Día
            </span>
            <div
              className="grid grid-cols-2 min-[360px]:grid-cols-4 sm:flex sm:flex-wrap gap-1 sm:gap-1.5"
              role="group"
              aria-label="Seleccionar día del bloqueo"
            >
              {DAYS.map((day) => {
                const isActive = selectedDay === day;
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => setSelectedDay(day)}
                    aria-pressed={isActive}
                    className={`px-0 sm:px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors text-center ${
                      isActive
                        ? 'border-[var(--color-primary)] bg-[var(--color-primary-solid)] text-white'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-muted)] hover:text-[var(--text-main)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    {day}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Toggle Todo el día */}
          <button
            type="button"
            role="switch"
            aria-checked={allDay}
            aria-labelledby="all-day-switch-label"
            aria-describedby="all-day-switch-desc"
            onClick={() => setAllDay((prev) => !prev)}
            className="w-full min-h-[44px] flex items-center justify-between gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] px-3 py-2.5 text-left cursor-pointer transition-colors hover:border-[var(--border-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--bg-surface)]"
          >
            <span className="min-w-0">
              <span
                id="all-day-switch-label"
                className="block text-xs font-medium text-[var(--text-main)]"
              >
                Todo el día
              </span>
              <span
                id="all-day-switch-desc"
                className="block text-[11px] text-[var(--text-muted)]"
              >
                Bloquea la jornada completa de {selectedDay}
              </span>
            </span>
            <span
              aria-hidden="true"
              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200 ease-in-out border border-transparent select-none ${
                allDay ? 'bg-[var(--color-primary-solid)]' : 'bg-[var(--border-strong)]'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition duration-200 ease-in-out ${
                  allDay ? 'translate-x-[18px]' : 'translate-x-0.5'
                }`}
              />
            </span>
          </button>

          {/* Rango de horas */}
          {!allDay && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="min-w-0">
                <label
                  htmlFor="block-start-time"
                  className="block text-xs font-medium text-[var(--text-main)] mb-1"
                >
                  Hora de inicio
                </label>
                <TimeSelectInput
                  id="block-start-time"
                  value={startTime}
                  placeholder="07:00"
                  onChange={setStartTime}
                  inputClassName="h-9 px-3 text-sm min-w-0"
                />
              </div>

              <div className="min-w-0">
                <label
                  htmlFor="block-end-time"
                  className="block text-xs font-medium text-[var(--text-main)] mb-1"
                >
                  Hora de fin
                </label>
                <TimeSelectInput
                  id="block-end-time"
                  value={endTime}
                  placeholder="09:00"
                  onChange={setEndTime}
                  inputClassName="h-9 px-3 text-sm min-w-0"
                />
              </div>
            </div>
          )}

          {!allDay && !isRangeValid && (
            <p className="text-xs text-[var(--color-danger-text)]">
              {startMinutes === null || endMinutes === null
                ? 'Ingresa horas válidas en formato HH:MM (por ejemplo, 8:00 o 08:00).'
                : 'La hora de fin debe ser posterior a la hora de inicio.'}
            </p>
          )}

          {isDuplicate && (
            <p className="text-xs text-[var(--text-muted)]">
              Este bloqueo ya está en tu lista.
            </p>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={!isRangeValid || isDuplicate}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--color-primary-solid)] text-white text-xs font-medium hover:bg-[var(--color-primary-hover)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>Agregar bloqueo</span>
            </button>
          </div>
        </form>

        {/* Lista de bloqueos activos */}
        <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Bloqueos activos ({config.blocks.length})
            </h4>
          </div>

          <AnimatePresence>
            {lastRemoved && (
              <motion.div
                key="undo-removed-block"
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16 }}
                role="status"
                aria-live="polite"
                className="flex items-center justify-between gap-2 rounded-lg border border-[var(--color-primary)]/30 bg-[var(--color-primary-light)] pl-3 pr-1.5 py-1 min-w-0"
              >
                <span className="text-xs text-[var(--text-main)] truncate">
                  Eliminado: <strong className="font-semibold">{lastRemoved.block.day}</strong>{' '}
                  <span className="text-[var(--text-muted)]">
                    {isFullDayBlock(lastRemoved.block)
                      ? 'Todo el día'
                      : `${formatTime(lastRemoved.block.start)}–${formatTime(lastRemoved.block.end)}`}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={handleUndoRemove}
                  className="min-h-[44px] inline-flex items-center gap-1.5 px-3 rounded-md text-xs font-semibold text-[var(--color-primary)] hover:bg-[var(--bg-surface)]/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] transition-colors shrink-0 cursor-pointer"
                >
                  <Undo2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Deshacer</span>
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          {config.blocks.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-app)] p-4 text-center">
              <p className="text-xs text-[var(--text-muted)]">
                Sin bloqueos configurados. Todas las horas y días están disponibles.
              </p>
            </div>
          ) : (
            <ul className="space-y-1.5">
              {config.blocks.map((block, index) => (
                <li
                  key={`${block.day}-${block.start}-${block.end}-${index}`}
                  className="min-w-0"
                >
                  <button
                    type="button"
                    onClick={() => handleRemoveBlock(index)}
                    className="group w-full min-h-[44px] flex items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] pl-3 pr-1.5 py-1 text-left cursor-pointer hover:border-[var(--color-danger)]/50 hover:bg-[var(--bg-surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] transition-colors min-w-0"
                    aria-label={`Eliminar bloqueo de ${block.day} (${isFullDayBlock(block) ? 'Todo el día' : `${formatTime(block.start)}–${formatTime(block.end)}`})`}
                    title="Tocar para eliminar bloqueo"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Clock className="w-3.5 h-3.5 text-[var(--color-primary)] shrink-0" aria-hidden="true" />
                      <span className="text-xs font-semibold text-[var(--text-main)] shrink-0">
                        {block.day}
                      </span>
                      <span className="text-xs text-[var(--text-muted)] truncate">
                        {isFullDayBlock(block)
                          ? 'Todo el día'
                          : `${formatTime(block.start)}–${formatTime(block.end)}`}
                      </span>
                    </span>
                    <span
                      aria-hidden="true"
                      className="min-w-[44px] min-h-[44px] w-11 h-11 inline-flex items-center justify-center rounded-md text-[var(--text-muted)] group-hover:text-[var(--color-danger-text)] transition-colors shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* Sección interruptor asyncCounts */}
      <section className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl min-w-0 overflow-hidden">
        <button
          type="button"
          role="switch"
          aria-checked={config.asyncCounts}
          aria-labelledby="async-counts-switch-label"
          aria-describedby="async-counts-switch-desc"
          onClick={handleToggleAsyncCounts}
          className="w-full min-h-[44px] flex items-start justify-between gap-4 p-3.5 sm:p-5 text-left cursor-pointer transition-colors hover:bg-[var(--bg-surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] focus-visible:ring-inset"
        >
          <span className="flex items-start gap-2.5 min-w-0">
            <span
              aria-hidden="true"
              className="w-8 h-8 rounded-lg bg-[var(--color-primary-light)] text-[var(--color-primary)] border border-[var(--color-primary)]/20 flex items-center justify-center shrink-0 mt-0.5"
            >
              <Wifi className="w-4 h-4" />
            </span>
            <span className="min-w-0">
              <span
                id="async-counts-switch-label"
                className="block text-sm font-semibold text-[var(--text-main)] leading-snug"
              >
                Las sesiones asíncronas cuentan en bloqueos, huecos y días libres
              </span>
              <span
                id="async-counts-switch-desc"
                className="block text-xs text-[var(--text-muted)] mt-1 leading-relaxed"
              >
                Si está desactivado, las sesiones marcadas como asíncronas se ignoran al validar
                bloqueos horarios y al calcular huecos o días libres.
              </span>
            </span>
          </span>

          <span
            aria-hidden="true"
            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200 ease-in-out border border-transparent select-none mt-1 ${
              config.asyncCounts ? 'bg-[var(--color-primary-solid)]' : 'bg-[var(--border-strong)]'
            }`}
          >
            <span
              className={`pointer-events-none inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition duration-200 ease-in-out ${
                config.asyncCounts ? 'translate-x-[18px]' : 'translate-x-0.5'
              }`}
            />
          </span>
        </button>
      </section>
    </div>
  );
}
