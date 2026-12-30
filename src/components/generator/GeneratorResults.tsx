import React, { useId, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CalendarCheck,
  ChevronDown,
  Clock,
  Info,
  Sparkles,
  Sunrise,
  UserCheck,
  Wifi,
} from 'lucide-react';
import { Activity, DayOfWeek } from '../../types';
import { ASSIGNMENT_COLORS } from '../../utils/colors';
import { getPendingPrerequisites } from '../../utils/curriculum';
import { VarietyLevel } from '../../utils/diversity';
import { Diagnostic } from '../../utils/generator';
import { RankedOption } from '../../utils/ranking';
import {
  ScheduleGroupItem,
  formatTime,
  formatWeeklySchedulesWithAsync,
  groupOverlappingActivities,
} from '../../utils/time';

export interface GeneratorResultsProps {
  options: RankedOption[];
  truncated: boolean;
  diagnostics: Diagnostic[];
  missingKeys: string[];
  subjectNamesByKey: Record<string, string>;
  completadas: Set<string>;
  showAntecedentes: boolean;
  optionalCount: number;
  markedOptionalsCount: number;
  varietyLevel?: VarietyLevel;
  relaxed?: boolean;
  maxSubjectDiff?: number;
  dayStart?: number;
  dayEnd?: number;
  exemptActivityIds?: string[];
  asyncCounts?: boolean;
  errorMessage?: string | null;
  onBackToAdjust: () => void;
  onApplyOption: (option: RankedOption) => void;
}

const KNOWN_SWATCH_SET = new Set<string>(ASSIGNMENT_COLORS);

const WORKWEEK_DAYS: DayOfWeek[] = [
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
];

const SHORT_DAY_LABEL: Record<DayOfWeek, string> = {
  Lunes: 'Lun',
  Martes: 'Mar',
  Miércoles: 'Mié',
  Jueves: 'Jue',
  Viernes: 'Vie',
  Sábado: 'Sáb',
  Domingo: 'Dom',
};

const COMPACT_HOUR_HEIGHT_PX = 32;
const COMPACT_LINE_HEIGHT_PX = 15;
const COMPACT_HOUR_COLUMN = '34px';

export function resolveSubjectName(
  key: string,
  subjectNamesByKey: Record<string, string>
): string {
  if (subjectNamesByKey[key]) {
    return subjectNamesByKey[key];
  }
  if (key.startsWith('manual:')) {
    return key.slice('manual:'.length) || 'Actividad personalizada';
  }
  return key;
}

function formatNameList(names: string[]): string {
  if (names.length === 0) return '';
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} y ${names[1]}`;
  return `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`;
}

export function findOutOfRangeExemptNames(params: {
  activities: Activity[];
  dayStart?: number;
  dayEnd?: number;
  exemptActivityIds?: string[];
  asyncCounts?: boolean;
}): string[] {
  const { activities, dayStart, dayEnd, exemptActivityIds, asyncCounts = false } = params;
  if (dayStart === undefined && dayEnd === undefined) return [];

  const exemptSet = new Set<string>(exemptActivityIds ?? []);
  const names: string[] = [];
  const seenIds = new Set<string>();
  const seenLabels = new Set<string>();

  for (let i = 0; i < activities.length; i++) {
    const act = activities[i];
    if (seenIds.has(act.id)) continue;
    if (!act.id.startsWith('manual:') && !exemptSet.has(act.id)) continue;

    let outOfRange = false;
    for (let j = 0; j < act.schedules.length; j++) {
      const s = act.schedules[j];
      if (!asyncCounts && s.isAsync === true) continue;
      if (
        (dayStart !== undefined && s.timeRange.start < dayStart) ||
        (dayEnd !== undefined && s.timeRange.end > dayEnd)
      ) {
        outOfRange = true;
        break;
      }
    }

    if (outOfRange) {
      seenIds.add(act.id);
      const label = act.asignatura.trim() || act.asignatura || act.id;
      const normLabel = label.toLowerCase();
      if (!seenLabels.has(normLabel)) {
        seenLabels.add(normLabel);
        names.push(label);
      }
    }
  }

  return names;
}

function formatDayBoundsLabel(dayStart?: number, dayEnd?: number): string {
  if (dayStart !== undefined && dayEnd !== undefined) {
    return `${formatTime(dayStart)}–${formatTime(dayEnd)}`;
  }
  if (dayStart !== undefined) {
    return `desde ${formatTime(dayStart)}`;
  }
  if (dayEnd !== undefined) {
    return `hasta ${formatTime(dayEnd)}`;
  }
  return '';
}

export function formatDiagnosticMessage(
  diagnostic: Diagnostic,
  subjectNamesByKey: Record<string, string>
): string {
  const uniqueNames: string[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < diagnostic.subjects.length; i++) {
    const resolved = resolveSubjectName(diagnostic.subjects[i], subjectNamesByKey);
    if (!seen.has(resolved)) {
      seen.add(resolved);
      uniqueNames.push(resolved);
    }
  }

  switch (diagnostic.type) {
    case 'sin_grupos':
      return uniqueNames.length > 0
        ? `Sin grupos disponibles para ${formatNameList(uniqueNames)}: ningún grupo cumple con los bloqueos horarios o las exclusiones de profesores.`
        : 'Hay materias requeridas sin grupos disponibles bajo las restricciones actuales.';

    case 'par_incompatible':
      return uniqueNames.length >= 2
        ? `${uniqueNames[0]} y ${uniqueNames[1]} son incompatibles: todos sus grupos disponibles se traslapan entre sí.`
        : 'Hay un par de materias obligatorias o fijas cuyos grupos se traslapan en todos los casos.';

    case 'opcionales_insuficientes':
      return uniqueNames.length > 0
        ? `No hay suficientes materias opcionales compatibles para cubrir la cantidad solicitada (revisa: ${formatNameList(uniqueNames)}).`
        : 'No hay suficientes materias opcionales compatibles para cubrir la cantidad solicitada.';

    case 'creditos':
      return uniqueNames.length > 0
        ? `Ninguna combinación cumple con el rango de créditos configurado usando ${formatNameList(uniqueNames)}.`
        : 'Ninguna combinación cumple con el rango de créditos configurado.';

    case 'combinacion':
    default:
      return uniqueNames.length > 0
        ? `No existe una combinación sin traslapes que incluya todas las materias requeridas (${formatNameList(uniqueNames)}).`
        : 'No existe una combinación sin traslapes con la configuración actual.';
  }
}

function formatGapMinutes(gapMinutes: number): string {
  if (gapMinutes <= 0) return '0 min';
  const hours = Math.floor(gapMinutes / 60);
  const mins = gapMinutes % 60;
  if (hours === 0) return `${mins} min`;
  if (mins === 0) return `${hours} h`;
  return `${hours} h ${mins} min`;
}

function formatProfessorScore(score: number): string {
  if (score > 0) return `+${score}`;
  return String(score);
}

function getActivityCreditsNumber(activity: Activity): number {
  const match = (activity.creditos || '').match(/\d+/);
  return match ? parseInt(match[0], 10) : 0;
}

function getActivitySwatchId(activity: Activity, fallbackIndex: number): string {
  if (activity.color && KNOWN_SWATCH_SET.has(activity.color)) {
    return activity.color;
  }
  return ASSIGNMENT_COLORS[fallbackIndex % ASSIGNMENT_COLORS.length];
}

interface CompactWeeklyViewProps {
  activities: Activity[];
  swatchByActivityId: Map<string, string>;
}

function CompactWeeklyView({ activities, swatchByActivityId }: CompactWeeklyViewProps) {
  const { days, startHour, endHour, itemsByDay } = useMemo(() => {
    let hasSunday = false;
    let minStart = Infinity;
    let maxEnd = -Infinity;
    const byDay = new Map<DayOfWeek, ScheduleGroupItem[]>();

    for (let i = 0; i < activities.length; i++) {
      const act = activities[i];
      for (let j = 0; j < act.schedules.length; j++) {
        const sched = act.schedules[j];
        if (sched.day === 'Domingo') {
          hasSunday = true;
        }
        if (sched.timeRange.start < minStart) minStart = sched.timeRange.start;
        if (sched.timeRange.end > maxEnd) maxEnd = sched.timeRange.end;

        let list = byDay.get(sched.day);
        if (!list) {
          list = [];
          byDay.set(sched.day, list);
        }
        list.push({ activity: act, schedule: sched });
      }
    }

    const activeDays: DayOfWeek[] = hasSunday ? [...WORKWEEK_DAYS, 'Domingo'] : WORKWEEK_DAYS;

    let minH = Number.isFinite(minStart) ? Math.floor(minStart / 60) : 7;
    let maxH = Number.isFinite(maxEnd) ? Math.ceil(maxEnd / 60) : 15;
    minH = Math.max(0, Math.min(22, minH));
    maxH = Math.min(24, Math.max(minH + 2, maxH));

    return {
      days: activeDays,
      startHour: minH,
      endHour: maxH,
      itemsByDay: byDay,
    };
  }, [activities]);

  // En celular los bloques muestran el número de la materia en la lista de abajo
  const numberByActivityId = useMemo(
    () => new Map(activities.map((act, i) => [act.id, i + 1])),
    [activities]
  );

  const totalHours = endHour - startHour;
  const totalMinutes = totalHours * 60;
  const gridHeightPx = totalHours * COMPACT_HOUR_HEIGHT_PX;
  const hourMarks = useMemo(
    () => Array.from({ length: totalHours }, (_, i) => startHour + i),
    [startHour, totalHours]
  );

  if (totalMinutes <= 0) {
    return null;
  }

  return (
    <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] overflow-hidden">
      <div>
        {/* Cabecera de días */}
        <div
          className="grid border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]"
          style={{ gridTemplateColumns: `${COMPACT_HOUR_COLUMN} repeat(${days.length}, minmax(0, 1fr))` }}
        >
          <div className="py-1.5 text-xs font-medium text-[var(--text-muted)] text-center border-r border-[var(--border-subtle)]">
            Hora
          </div>
          {days.map((day) => {
            const hasClasses = (itemsByDay.get(day)?.length ?? 0) > 0;
            return (
              <div
                key={day}
                className={`px-0.5 sm:px-1 py-1.5 text-xs font-semibold text-center border-r last:border-r-0 border-[var(--border-subtle)] ${
                  hasClasses ? 'text-[var(--text-main)]' : 'text-[var(--text-muted)]'
                }`}
              >
                {SHORT_DAY_LABEL[day]}
              </div>
            );
          })}
        </div>

        {/* Cuerpo horario */}
        <div
          className="grid"
          style={{ gridTemplateColumns: `${COMPACT_HOUR_COLUMN} repeat(${days.length}, minmax(0, 1fr))` }}
        >
          {/* Columna de horas */}
          <div
            className="relative border-r border-[var(--border-subtle)] bg-[var(--bg-surface)]/50"
            style={{ height: `${gridHeightPx}px` }}
          >
            {hourMarks.map((hour, idx) => (
              <div
                key={hour}
                className="absolute inset-x-0 px-1 text-xs leading-none text-[var(--text-muted)] text-right pr-1.5 border-t first:border-t-0 border-[var(--border-subtle)]/60 pt-0.5"
                style={{
                  top: `${idx * COMPACT_HOUR_HEIGHT_PX}px`,
                  height: `${COMPACT_HOUR_HEIGHT_PX}px`,
                }}
              >
                {hour}h
              </div>
            ))}
          </div>

          {/* Columnas por día */}
          {days.map((day) => {
            const dayItems = itemsByDay.get(day) ?? [];
            const groups = groupOverlappingActivities(dayItems);

            return (
              <div
                key={day}
                className="relative border-r last:border-r-0 border-[var(--border-subtle)]"
                style={{ height: `${gridHeightPx}px` }}
              >
                {/* Líneas horizontales de hora */}
                {hourMarks.map((hour, idx) => (
                  <div
                    key={hour}
                    className="absolute inset-x-0 border-t first:border-t-0 border-[var(--border-subtle)]/50 pointer-events-none"
                    style={{
                      top: `${idx * COMPACT_HOUR_HEIGHT_PX}px`,
                      height: `${COMPACT_HOUR_HEIGHT_PX}px`,
                    }}
                  />
                ))}

                {/* Bloques de sesiones */}
                {groups.map((group) => {
                  const colCount = group.length;
                  return group.map((item, colIdx) => {
                    const { activity, schedule } = item;
                    const startOffset = Math.max(0, schedule.timeRange.start - startHour * 60);
                    const endOffset = Math.min(totalMinutes, schedule.timeRange.end - startHour * 60);
                    const duration = Math.max(15, endOffset - startOffset);

                    const topPct = (startOffset / totalMinutes) * 100;
                    const heightPct = (duration / totalMinutes) * 100;
                    const widthPct = 100 / colCount;
                    const leftPct = colIdx * widthPct;

                    // Líneas de texto que caben en el bloque (descontando borde y relleno)
                    const lineCount = Math.floor(
                      ((duration / 60) * COMPACT_HOUR_HEIGHT_PX - 8) / COMPACT_LINE_HEIGHT_PX
                    );
                    const showTime = lineCount >= 2;
                    const nameLines = Math.max(1, showTime ? lineCount - 1 : lineCount);

                    const swatch = swatchByActivityId.get(activity.id) ?? 'blue';
                    const timeLabel = `${formatTime(schedule.timeRange.start)}–${formatTime(
                      schedule.timeRange.end
                    )}`;
                    const tooltip = [
                      activity.asignatura,
                      activity.grupo ? `Grupo ${activity.grupo}` : '',
                      activity.profesor || '',
                      `${schedule.day} ${timeLabel}`,
                      schedule.isAsync ? '(Asíncrona)' : '',
                    ]
                      .filter(Boolean)
                      .join(' · ');

                    return (
                      <div
                        key={`${activity.id}-${schedule.day}-${schedule.timeRange.start}-${colIdx}`}
                        title={tooltip}
                        className={`absolute rounded-[3px] px-0.5 sm:px-1 py-0.5 overflow-hidden border text-xs leading-[15px] ${
                          schedule.isAsync
                            ? 'border-dashed border-current/50 opacity-85'
                            : 'border-current/25'
                        }`}
                        style={{
                          top: `calc(${topPct}% + 1px)`,
                          height: `calc(${heightPct}% - 2px)`,
                          left: `calc(${leftPct}% + 1px)`,
                          width: `calc(${widthPct}% - 2px)`,
                          backgroundColor: `var(--swatch-${swatch}-bg)`,
                          color: `var(--swatch-${swatch}-text)`,
                        }}
                      >
                        <div className="flex items-start justify-center sm:justify-start gap-0.5 min-w-0">
                          {schedule.isAsync && (
                            <Wifi
                              className={`w-3 h-3 shrink-0 mt-px ${colCount > 1 ? 'max-sm:hidden' : ''}`}
                            />
                          )}
                          <span className="sm:hidden font-bold">
                            {numberByActivityId.get(activity.id)}
                          </span>
                          <span
                            className="hidden sm:[display:-webkit-box] [-webkit-box-orient:vertical] overflow-hidden min-w-0 font-semibold break-words"
                            style={{ WebkitLineClamp: nameLines }}
                          >
                            {activity.asignatura}
                          </span>
                        </div>
                        {showTime && (
                          <>
                            {colCount === 1 && (
                              <span className="block sm:hidden text-center whitespace-nowrap">
                                {formatTime(schedule.timeRange.start)}
                              </span>
                            )}
                            <span className="hidden sm:block truncate">{timeLabel}</span>
                          </>
                        )}
                      </div>
                    );
                  });
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

interface OptionCardProps {
  option: RankedOption;
  index: number;
  completadas: Set<string>;
  showAntecedentes: boolean;
  onApply: () => void;
}

function OptionCard({
  option,
  index,
  completadas,
  showAntecedentes,
  onApply,
}: OptionCardProps) {
  const subjectsId = useId();
  // En celular la primera opción abre con su lista: explica los números de la agenda
  const [isSubjectsOpen, setIsSubjectsOpen] = useState(
    () =>
      index === 0 &&
      typeof window !== 'undefined' &&
      window.matchMedia('(width < 40rem)').matches
  );

  const swatchByActivityId = useMemo(() => {
    const map = new Map<string, string>();
    for (let i = 0; i < option.activities.length; i++) {
      const act = option.activities[i];
      map.set(act.id, getActivitySwatchId(act, i));
    }
    return map;
  }, [option.activities]);

  const totalCredits = useMemo(
    () => option.activities.reduce((sum, act) => sum + getActivityCreditsNumber(act), 0),
    [option.activities]
  );

  const pendingByActivityId = useMemo(() => {
    const map = new Map<string, string[]>();
    if (!showAntecedentes) return map;
    for (let i = 0; i < option.activities.length; i++) {
      const act = option.activities[i];
      const pending = getPendingPrerequisites(act.asignatura, act.antecedentes, completadas);
      if (pending.length > 0) {
        map.set(act.id, pending);
      }
    }
    return map;
  }, [option.activities, completadas, showAntecedentes]);

  const hasPendingPrerequisites = pendingByActivityId.size > 0;
  const { gapMinutes, freeDays, professorScore, startDeviation } = option.metrics;

  const professorScoreTone =
    professorScore > 0
      ? 'text-[var(--color-success)] border-green-500/30 bg-green-500/10'
      : professorScore < 0
        ? 'text-[var(--color-danger-text)] border-red-500/30 bg-red-500/10'
        : 'text-[var(--text-main)] border-[var(--border-subtle)] bg-[var(--bg-app)]';

  return (
    <article className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl p-3.5 sm:p-5 space-y-4 min-w-0 shadow-[var(--shadow-sm)]">
      {/* Cabecera de la opción: título, métricas y aplicar */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 min-w-0">
        <div className="space-y-2.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1.5 text-sm font-bold text-[var(--text-main)]">
              <span className="w-6 h-6 rounded-full bg-[var(--color-primary-light)] border border-[var(--color-primary)]/30 text-[var(--color-primary)] text-xs font-bold flex items-center justify-center shrink-0">
                {index + 1}
              </span>
              <span>Opción {index + 1}</span>
            </span>
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-[var(--bg-app)] border border-[var(--border-subtle)] text-[var(--text-muted)]">
              {option.activities.length}{' '}
              {option.activities.length === 1 ? 'materia' : 'materias'}
              {totalCredits > 0 ? ` · ${totalCredits} cr.` : ''}
            </span>
            {hasPendingPrerequisites && (
              <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full border border-amber-500/30 bg-amber-500/10 text-[var(--color-warning-text)] font-medium">
                <AlertTriangle className="w-3 h-3 shrink-0" />
                <span>Prerrequisitos pendientes</span>
              </span>
            )}
          </div>

          {/* Métricas: entrada más tardía (si hay inicio), huecos, días libres, puntaje de profesores */}
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            {startDeviation !== undefined && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-main)] font-medium">
                <Sunrise className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                <span>Entrada: +{Math.round(startDeviation)} min en promedio</span>
              </span>
            )}

            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-main)] font-medium">
              <Clock className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
              <span className="text-[var(--text-muted)]">Huecos:</span>
              <span>{formatGapMinutes(gapMinutes)}</span>
            </span>

            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-main)] font-medium">
              <Calendar className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
              <span className="text-[var(--text-muted)]">Días libres:</span>
              <span>{freeDays}</span>
            </span>

            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border font-medium ${professorScoreTone}`}
            >
              <UserCheck className="w-3.5 h-3.5 shrink-0 opacity-80" />
              <span className="opacity-80">Profesores:</span>
              <span>{formatProfessorScore(professorScore)}</span>
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onApply}
          aria-label={`Aplicar al calendario la opción ${index + 1}`}
          className="w-full sm:w-auto shrink-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--color-primary-solid)] text-white text-xs font-medium hover:bg-[var(--color-primary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-surface)] transition-colors cursor-pointer"
        >
          <CalendarCheck className="w-4 h-4 shrink-0" />
          <span>Aplicar al calendario</span>
        </button>
      </div>

      {/* Vista semanal compacta */}
      <CompactWeeklyView
        activities={option.activities}
        swatchByActivityId={swatchByActivityId}
      />

      {/* Lista de materias con grupo, profesor y horario */}
      <div className="space-y-2">
        <button
          type="button"
          onClick={() => setIsSubjectsOpen((prev) => !prev)}
          aria-expanded={isSubjectsOpen}
          aria-controls={subjectsId}
          className="inline-flex items-center gap-1.5 py-1 pr-2 rounded-md text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-main)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] transition-colors cursor-pointer"
        >
          <ChevronDown
            className={`w-3.5 h-3.5 shrink-0 transition-transform ${isSubjectsOpen ? 'rotate-180' : ''}`}
          />
          <span>
            {isSubjectsOpen ? 'Ocultar' : 'Ver'} materias y grupos ({option.activities.length})
          </span>
        </button>
        <ul
          id={subjectsId}
          hidden={!isSubjectsOpen}
          className="divide-y divide-[var(--border-subtle)] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] overflow-hidden">
          {option.activities.map((act, actIndex) => {
            const swatch = swatchByActivityId.get(act.id) ?? 'blue';
            const scheduleText =
              formatWeeklySchedulesWithAsync(act.schedules) ||
              act.horarioTexto ||
              'Sin horario';
            const pending = pendingByActivityId.get(act.id) ?? [];

            return (
              <li key={act.id} className="p-2.5 sm:p-3 min-w-0">
                <div className="flex items-start gap-2.5 min-w-0">
                  <span
                    className="sm:hidden w-5 h-5 rounded shrink-0 border border-current/25 inline-flex items-center justify-center text-xs font-bold"
                    style={{
                      backgroundColor: `var(--swatch-${swatch}-bg)`,
                      color: `var(--swatch-${swatch}-text)`,
                    }}
                    aria-hidden="true"
                  >
                    {actIndex + 1}
                  </span>
                  <span
                    className="hidden sm:block w-2.5 h-2.5 rounded-full shrink-0 mt-1 border border-current/20"
                    style={{
                      backgroundColor: `var(--swatch-${swatch}-text)`,
                    }}
                    aria-hidden="true"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="text-xs sm:text-sm font-semibold text-[var(--text-main)] break-words">
                        {act.asignatura}
                      </span>
                      <span className="text-[11px] px-1.5 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--color-primary)] font-medium shrink-0">
                        Grupo {act.grupo || '—'}
                      </span>
                      {act.modalidad && (
                        <span className="text-[11px] px-1.5 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-muted)] shrink-0">
                          {act.modalidad}
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-[var(--text-muted)] break-words mt-0.5">
                      {act.profesor || 'Sin profesor asignado'}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)] break-words mt-0.5">
                      {scheduleText}
                    </p>

                    {pending.length > 0 && (
                      <div className="mt-2 flex items-start gap-1.5 rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-[var(--color-warning-text)]">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <p className="leading-snug break-words min-w-0">
                          <span className="font-semibold">Prerrequisitos pendientes:</span>{' '}
                          {pending.join(', ')}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </article>
  );
}

export function GeneratorResults({
  options,
  truncated,
  diagnostics,
  missingKeys,
  subjectNamesByKey,
  completadas,
  showAntecedentes,
  optionalCount,
  markedOptionalsCount,
  varietyLevel,
  relaxed,
  maxSubjectDiff,
  dayStart,
  dayEnd,
  exemptActivityIds,
  asyncCounts,
  errorMessage,
  onBackToAdjust,
  onApplyOption,
}: GeneratorResultsProps) {
  const missingNames = useMemo(
    () => missingKeys.map((key) => resolveSubjectName(key, subjectNamesByKey)),
    [missingKeys, subjectNamesByKey]
  );

  const diagnosticMessages = useMemo(
    () => diagnostics.map((diag) => formatDiagnosticMessage(diag, subjectNamesByKey)),
    [diagnostics, subjectNamesByKey]
  );

  const noScheduleNames = useMemo(() => {
    const names = new Set<string>();
    for (const option of options) {
      for (const act of option.activities) {
        if (act.schedules.length === 0) names.add(`${act.asignatura.trim()} (grupo ${act.grupo})`);
      }
    }
    return Array.from(names);
  }, [options]);

  const outOfRangeExemptNames = useMemo(() => {
    if (dayStart === undefined && dayEnd === undefined) {
      return [];
    }
    const allActivities: Activity[] = [];
    for (let i = 0; i < options.length; i++) {
      const acts = options[i].activities;
      for (let j = 0; j < acts.length; j++) {
        allActivities.push(acts[j]);
      }
    }
    return findOutOfRangeExemptNames({
      activities: allActivities,
      dayStart,
      dayEnd,
      exemptActivityIds,
      asyncCounts,
    });
  }, [options, dayStart, dayEnd, exemptActivityIds, asyncCounts]);

  const dayBoundsLabel = formatDayBoundsLabel(dayStart, dayEnd);
  const showZeroOptionalsNotice = optionalCount === 0 && markedOptionalsCount > 0;
  const hasOptions = options.length > 0;

  return (
    <div className="w-full max-w-4xl mx-auto px-3 sm:px-6 py-4 sm:py-5 space-y-4 min-w-0">
      {/* Barra superior de resultados */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm sm:text-base font-bold text-[var(--text-main)]">
              {hasOptions
                ? `${options.length} ${options.length === 1 ? 'opción encontrada' : 'opciones encontradas'}`
                : truncated
                  ? 'No se terminó de buscar'
                  : 'Sin resultados compatibles'}
            </h3>
            {varietyLevel !== undefined && hasOptions && (
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-[var(--color-primary-light)] border border-[var(--color-primary)]/30 text-[var(--color-primary)] font-medium">
                Variedad nivel {varietyLevel}
              </span>
            )}
          </div>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            {hasOptions
              ? varietyLevel !== undefined
                ? 'Seleccionadas para variar opciones según tus preferencias.'
                : `Ordenadas según tus preferencias de ${dayStart !== undefined ? 'entrada, ' : ''}huecos, días libres y profesores.`
              : 'Revisa los avisos para ajustar tus materias o restricciones.'}
          </p>
        </div>

        <button
          type="button"
          onClick={onBackToAdjust}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--text-main)] hover:border-[var(--border-strong)] transition-colors shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Volver a ajustar</span>
        </button>
      </div>

      {/* Aviso de error de ejecución */}
      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-3 text-xs text-[var(--color-danger-text)]"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="min-w-0 space-y-0.5">
            <p className="font-semibold">Error al generar horarios</p>
            <p className="leading-snug break-words">{errorMessage}</p>
          </div>
        </div>
      )}

      {/* Aviso: truncated con resultados -> "Resultado parcial" */}
      {truncated && hasOptions && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-3 text-xs text-[var(--color-warning-text)]"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="min-w-0 space-y-0.5">
            <p className="font-semibold">Resultado parcial</p>
            <p className="leading-snug break-words">
              Se alcanzó el límite de búsqueda antes de evaluar todas las combinaciones. Estas son
              las mejores opciones encontradas hasta ese momento.
            </p>
          </div>
        </div>
      )}

      {/* Aviso: truncated sin resultados -> "No se terminó de buscar" */}
      {truncated && !hasOptions && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-3 text-xs text-[var(--color-warning-text)]"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="min-w-0 space-y-0.5">
            <p className="font-semibold">No se terminó de buscar</p>
            <p className="leading-snug break-words">
              Se alcanzó el límite de búsqueda sin encontrar un horario válido. Intenta fijar algún
              grupo, reducir las materias opcionales o ajustar las restricciones.
            </p>
          </div>
        </div>
      )}

      {/* Aviso: nivel de variedad mayor a lo que permiten las opcionales */}
      {varietyLevel !== undefined &&
        maxSubjectDiff !== undefined &&
        maxSubjectDiff > 0 &&
        varietyLevel > maxSubjectDiff &&
        hasOptions && (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-3 text-xs text-[var(--color-warning-text)]"
          >
            <Info className="w-4 h-4 shrink-0 mt-0.5" />
            <p className="leading-snug break-words min-w-0">
              Con tus opcionales solo pueden cambiar {maxSubjectDiff}{' '}
              {maxSubjectDiff === 1 ? 'materia' : 'materias'} entre opciones; un nivel mayor no
              añade variedad.
            </p>
          </div>
        )}

      {/* Aviso: variedad relajada */}
      {varietyLevel !== undefined && relaxed && hasOptions && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-3 text-xs text-[var(--color-warning-text)]"
        >
          <Info className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="min-w-0 space-y-0.5">
            <p className="font-semibold">No había suficientes opciones tan distintas</p>
            <p className="leading-snug break-words">
              Se completó la lista flexibilizando el nivel de variedad ({varietyLevel}) para
              mostrarte más alternativas sin repetir distribuciones.
            </p>
          </div>
        </div>
      )}

      {/* Aviso: opcionales marcadas con optionalCount 0 */}
      {showZeroOptionalsNotice && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-3 text-xs text-[var(--color-warning-text)]"
        >
          <Info className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="min-w-0 space-y-0.5">
            <p className="font-semibold">Opcionales no incluidas</p>
            <p className="leading-snug break-words">
              Tienes {markedOptionalsCount}{' '}
              {markedOptionalsCount === 1 ? 'materia marcada' : 'materias marcadas'} como opcional,
              pero el número de opcionales a incluir está en 0. Ninguna opcional participó en esta
              búsqueda.
            </p>
          </div>
        </div>
      )}

      {/* Aviso: grupos sin horas, que el generador no puede comparar con los demás */}
      {noScheduleNames.length > 0 && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-3 text-xs text-[var(--color-warning-text)]"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="min-w-0 space-y-0.5">
            <p className="font-semibold">
              {noScheduleNames.length === 1 ? 'Un grupo no tiene horas' : 'Hay grupos sin horas'}
            </p>
            <p className="leading-snug break-words">
              La oferta no indica cuándo se imparte: {formatNameList(noScheduleNames)}. No se
              pudo comprobar si choca con otras materias; confirma el horario antes de inscribirte.
            </p>
          </div>
        </div>
      )}

      {/* Aviso: materias fijas o personalizadas fuera del rango inicio/cierre */}
      {outOfRangeExemptNames.length > 0 && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-3 text-xs text-[var(--color-warning-text)]"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="min-w-0 space-y-0.5">
            <p className="font-semibold">
              {outOfRangeExemptNames.length === 1
                ? 'Materia fija o personalizada fuera de tu horario'
                : 'Materias fijas o personalizadas fuera de tu horario'}
            </p>
            <p className="leading-snug break-words">
              {formatNameList(outOfRangeExemptNames)}{' '}
              {outOfRangeExemptNames.length === 1
                ? `queda fuera del rango configurado${dayBoundsLabel ? ` (${dayBoundsLabel})` : ''} y aparece en al menos una opción mostrada por ser fija o personalizada.`
                : `quedan fuera del rango configurado${dayBoundsLabel ? ` (${dayBoundsLabel})` : ''} y aparecen en al menos una opción mostrada por ser fijas o personalizadas.`}
            </p>
          </div>
        </div>
      )}

      {/* Aviso: missingKeys */}
      {missingNames.length > 0 && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-3 text-xs text-[var(--color-warning-text)]"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="min-w-0 space-y-0.5">
            <p className="font-semibold">Materias no encontradas en la oferta actual</p>
            <p className="leading-snug break-words">
              Las siguientes materias guardadas (o los grupos seleccionados para ellas) ya no están
              disponibles en la oferta cargada y se omitieron: {formatNameList(missingNames)}.
            </p>
          </div>
        </div>
      )}

      {/* Tarjetas de opciones o estado vacío con diagnósticos */}
      {hasOptions ? (
        <div className="space-y-4">
          {options.map((option, index) => (
            <div key={option.activities.map((a) => a.id).join('|') || `opt-${index}`}>
              <OptionCard
                option={option}
                index={index}
                completadas={completadas}
                showAntecedentes={showAntecedentes}
                onApply={() => onApplyOption(option)}
              />
            </div>
          ))}
        </div>
      ) : (
        <section className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-[var(--bg-app)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4 text-[var(--text-muted)]" />
            </div>
            <div className="min-w-0">
              <h4 className="text-sm font-semibold text-[var(--text-main)]">
                {truncated
                  ? 'No se encontraron opciones antes de alcanzar el límite'
                  : 'No se pudo generar un horario compatible'}
              </h4>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                {diagnosticMessages.length > 0
                  ? 'Causas detectadas durante la búsqueda:'
                  : truncated
                    ? 'Puede que exista un horario válido: la búsqueda se detuvo antes de revisar todas las combinaciones.'
                    : 'No hay materias suficientes seleccionadas para armar un horario. Vuelve al paso 1 y elige al menos una materia.'}
              </p>
            </div>
          </div>

          {diagnosticMessages.length > 0 && (
            <ul className="space-y-2">
              {diagnosticMessages.map((msg, idx) => (
                <li
                  key={`${diagnostics[idx]?.type ?? 'diag'}-${idx}`}
                  className="flex items-start gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] px-3 py-2.5 text-xs text-[var(--text-main)]"
                >
                  <AlertCircle className="w-4 h-4 text-[var(--color-danger-text)] shrink-0 mt-0.5" />
                  <span className="leading-snug break-words min-w-0">{msg}</span>
                </li>
              ))}
            </ul>
          )}

          <div className="pt-1">
            <button
              type="button"
              onClick={onBackToAdjust}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--color-primary-solid)] text-white text-xs font-medium hover:bg-[var(--color-primary-hover)] transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Volver a ajustar</span>
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
