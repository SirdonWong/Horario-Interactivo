import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  ChevronDown,
  ChevronUp,
  Lock,
  RotateCcw,
  Search,
  Trash2,
  Wifi,
  X,
} from 'lucide-react';
import { Activity, ActivitySchedule } from '../../types';
import { SubjectTag } from '../../utils/generator';
import {
  AvailableSubject,
  GeneratorConfig,
  createDefaultGeneratorConfig,
  getSessionAsyncKey,
  getSubjectKey,
  listAvailableSubjects,
} from '../../utils/generatorConfig';
import { groupSubjectsIntoSections } from '../../utils/generatorSections';
import { formatTime, formatWeeklySchedules } from '../../utils/time';
import { ConfirmDialog } from '../ConfirmDialog';
import { StateOption, StateSelector, useIsLandscape } from './StateSelector';

export interface StepSubjectsProps {
  offer: Activity[];
  selected: Activity[];
  completadas: Set<string>;
  showAntecedentes: boolean;
  config: GeneratorConfig;
  dismissedKeys: Set<string>;
  onChangeConfig: (updater: (prev: GeneratorConfig) => GeneratorConfig) => void;
  onDismissKey: (key: string) => void;
  onRestoreKey: (key: string) => void;
  onConfirmDialogOpenChange?: (isOpen: boolean) => void;
}

type ClearAction = 'optionals' | 'subjects' | 'all';

type TagSelection = 'none' | SubjectTag;

const INCLUDED_TAG_CLASSES = {
  buttonClass: 'border-[var(--color-primary)] bg-[var(--color-primary-solid)] text-white',
  menuClass: 'border-[var(--color-primary)] bg-[var(--color-primary-light)]',
};

const TAG_OPTIONS: StateOption<TagSelection>[] = [
  {
    value: 'none',
    label: 'No incluir',
    buttonClass: 'border-[var(--border-strong)] bg-[var(--bg-app)] text-[var(--text-main)]',
    menuClass: 'border-[var(--border-subtle)] bg-[var(--bg-app)]',
  },
  { value: 'obligatoria', label: 'Obligatoria', ...INCLUDED_TAG_CLASSES },
  { value: 'opcional', label: 'Opcional', ...INCLUDED_TAG_CLASSES },
  { value: 'fijo', label: 'Grupo fijo', ...INCLUDED_TAG_CLASSES },
];

function formatCreditLimits(min?: number, max?: number): string {
  if (min !== undefined && max !== undefined) return `${min}–${max} créditos`;
  if (min !== undefined) return `mín. ${min} créditos`;
  if (max !== undefined) return `máx. ${max} créditos`;
  return 'sin límite de créditos';
}

type CountFilter = 'fijas' | 'obligatorias' | 'opcionales';

type BulkOptionalCategory = 'obligatorias' | 'optativas' | 'libres' | 'otras';

const BULK_OPTIONAL_CATEGORIES: { id: BulkOptionalCategory; label: string }[] = [
  { id: 'obligatorias', label: 'Obligatorias' },
  { id: 'optativas', label: 'Optativas' },
  { id: 'libres', label: 'Libres' },
  { id: 'otras', label: 'Otras' },
];

const ALL_BULK_OPTIONAL_CATEGORIES: BulkOptionalCategory[] = [
  'obligatorias',
  'optativas',
  'libres',
  'otras',
];

function mapSectionIdToBulkCategory(sectionId: string): BulkOptionalCategory {
  if (sectionId === 'Optativas') return 'optativas';
  if (sectionId === 'Libres') return 'libres';
  if (sectionId === 'Otras') return 'otras';
  return 'obligatorias';
}

interface DisplaySubject {
  key: string;
  label: string;
  candidates: Activity[];
  pendingPrerequisites: string[];
  calendarActivity?: Activity;
  isApprovedOnly: boolean;
}

function getSubjectCountCategory(
  subj: DisplaySubject,
  dismissedKeys: Set<string>,
  savedByKey: Map<string, { tag: SubjectTag; fixedActivityId?: string; allowedActivityIds?: string[] }>
): CountFilter | null {
  const isCalendarFixed = subj.calendarActivity !== undefined && !dismissedKeys.has(subj.key);
  if (isCalendarFixed) return 'fijas';
  if (subj.isApprovedOnly) return null;

  const saved = savedByKey.get(subj.key);
  if (!saved) return null;
  if (saved.tag === 'fijo') return 'fijas';
  if (saved.tag === 'obligatoria') return 'obligatorias';
  if (saved.tag === 'opcional') return 'opcionales';
  return null;
}

function getEffectiveIsAsync(
  activityId: string,
  schedule: ActivitySchedule,
  asyncMarks: Record<string, boolean>,
  selectedAsyncMap: Map<string, boolean>
): boolean {
  const markKey = getSessionAsyncKey(activityId, schedule);
  if (Object.prototype.hasOwnProperty.call(asyncMarks, markKey)) {
    return asyncMarks[markKey];
  }
  if (selectedAsyncMap.has(markKey)) {
    return selectedAsyncMap.get(markKey) === true;
  }
  return schedule.isAsync === true;
}

function countAsyncSessions(
  activity: Activity,
  asyncMarks: Record<string, boolean>,
  selectedAsyncMap: Map<string, boolean>
): number {
  let count = 0;
  for (let i = 0; i < activity.schedules.length; i++) {
    if (getEffectiveIsAsync(activity.id, activity.schedules[i], asyncMarks, selectedAsyncMap)) {
      count++;
    }
  }
  return count;
}

interface GroupSessionRowProps {
  activity: Activity;
  asyncMarks: Record<string, boolean>;
  selectedAsyncMap: Map<string, boolean>;
  isExpanded: boolean;
  onToggleExpand: () => void;
  onToggleSessionAsync: (activityId: string, schedule: ActivitySchedule, nextValue: boolean) => void;
  selectable?: boolean;
  isSelected?: boolean;
  onSelect?: () => void;
}

function formatCreditsBadge(creditos?: string): string | null {
  const match = (creditos || '').match(/\d+/);
  return match ? `${match[0]} cr.` : null;
}

function GroupSessionRow({
  activity,
  asyncMarks,
  selectedAsyncMap,
  isExpanded,
  onToggleExpand,
  onToggleSessionAsync,
  selectable = false,
  isSelected = false,
  onSelect,
}: GroupSessionRowProps) {
  const scheduleText = formatWeeklySchedules(activity.schedules) || activity.horarioTexto || 'Sin horario';
  const asyncCount = countAsyncSessions(activity, asyncMarks, selectedAsyncMap);
  const hasSessions = activity.schedules.length > 0;
  const creditsLabel = formatCreditsBadge(activity.creditos);

  return (
    <div
      className={`rounded-lg border transition-colors min-w-0 ${
        selectable && isSelected
          ? 'border-[var(--color-primary)] bg-[var(--color-primary-light)]'
          : 'border-[var(--border-subtle)] bg-[var(--bg-app)]'
      }`}
    >
      <div className="flex items-start justify-between gap-2 p-2.5 min-w-0">
        {selectable ? (
          <button
            type="button"
            onClick={onSelect}
            aria-pressed={isSelected}
            className="flex-1 min-w-0 text-left cursor-pointer"
          >
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="text-xs font-semibold text-[var(--text-main)]">
                Grupo {activity.grupo || '—'}
              </span>
              {creditsLabel && (
                <span className="text-[11px] text-[var(--text-muted)]">
                  {creditsLabel}
                </span>
              )}
              {activity.modalidad && (
                <span className="text-[11px] px-1.5 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-muted)]">
                  {activity.modalidad}
                </span>
              )}
            </div>
            <p className="text-xs text-[var(--text-muted)] break-words mt-0.5">
              {activity.profesor || 'Sin profesor asignado'}
            </p>
            <p className="text-[11px] text-[var(--text-muted)] break-words mt-0.5">
              {scheduleText}
            </p>
          </button>
        ) : (
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="text-xs font-semibold text-[var(--text-main)]">
                Grupo {activity.grupo || '—'}
              </span>
              {creditsLabel && (
                <span className="text-[11px] text-[var(--text-muted)]">
                  {creditsLabel}
                </span>
              )}
              {activity.modalidad && (
                <span className="text-[11px] px-1.5 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-muted)]">
                  {activity.modalidad}
                </span>
              )}
            </div>
            <p className="text-xs text-[var(--text-muted)] break-words mt-0.5">
              {activity.profesor || 'Sin profesor asignado'}
            </p>
            <p className="text-[11px] text-[var(--text-muted)] break-words mt-0.5">
              {scheduleText}
            </p>
          </div>
        )}

        {hasSessions && (
          <button
            type="button"
            onClick={onToggleExpand}
            aria-expanded={isExpanded}
            className={`shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-medium transition-colors ${
              asyncCount > 0
                ? 'border-[var(--color-primary)]/40 bg-[var(--color-primary-light)] text-[var(--color-primary)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-main)] hover:border-[var(--border-strong)]'
            }`}
            title="Desplegar sesiones para marcar asíncronas"
          >
            <Wifi className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden xs:inline sm:inline">
              {asyncCount > 0 ? `${asyncCount}` : 'Sesiones'}
            </span>
            {isExpanded ? (
              <ChevronUp className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 shrink-0" />
            )}
          </button>
        )}
      </div>

      {isExpanded && hasSessions && (
        <div className="px-2.5 pb-2.5 pt-1.5 border-t border-[var(--border-subtle)] space-y-1.5">
          <p className="text-[11px] uppercase tracking-wider font-medium text-[var(--text-muted)]">
            Sesiones (marca las asíncronas)
          </p>
          {activity.schedules.map((sched, idx) => {
            const markKey = getSessionAsyncKey(activity.id, sched);
            const isAsync = getEffectiveIsAsync(activity.id, sched, asyncMarks, selectedAsyncMap);
            return (
              <div
                key={`${markKey}-${idx}`}
                className="flex items-center justify-between gap-2 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-md px-2.5 py-1.5 min-w-0"
              >
                <span className="text-xs text-[var(--text-main)] min-w-0 truncate">
                  <span className="font-medium">{sched.day}</span>{' '}
                  <span className="text-[var(--text-muted)]">
                    {formatTime(sched.timeRange.start)}–{formatTime(sched.timeRange.end)}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => onToggleSessionAsync(activity.id, sched, !isAsync)}
                  aria-pressed={isAsync}
                  className={`shrink-0 inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors ${
                    isAsync
                      ? 'border-[var(--color-primary)] bg-[var(--color-primary-solid)] text-white'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-muted)] hover:text-[var(--text-main)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <Wifi className="w-3 h-3 shrink-0" />
                  <span>{isAsync ? 'Asíncrona' : 'Síncrona'}</span>
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function StepSubjects({
  offer,
  selected,
  completadas,
  showAntecedentes,
  config,
  dismissedKeys,
  onChangeConfig,
  onDismissKey,
  onRestoreKey,
  onConfirmDialogOpenChange,
}: StepSubjectsProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [countFilter, setCountFilter] = useState<CountFilter | null>(null);
  // Las materias con grupo fijo abren con sus grupos a la vista
  const [expandedSubjects, setExpandedSubjects] = useState<Set<string>>(
    () => new Set(config.subjects.filter((s) => s.tag === 'fijo').map((s) => s.key))
  );
  const [isParamsOpen, setIsParamsOpen] = useState(false);
  const isLandscape = useIsLandscape();
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(() => new Set());
  const [lastBulkMarkedKeys, setLastBulkMarkedKeys] = useState<string[] | null>(null);
  const [isBulkPanelOpen, setIsBulkPanelOpen] = useState(false);
  const [selectedBulkCategories, setSelectedBulkCategories] = useState<Set<BulkOptionalCategory>>(
    () => new Set(ALL_BULK_OPTIONAL_CATEGORIES)
  );
  const [isClearMenuOpen, setIsClearMenuOpen] = useState(false);
  const [pendingClearAction, setPendingClearAction] = useState<ClearAction | null>(null);
  const clearMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isClearMenuOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (clearMenuRef.current && !clearMenuRef.current.contains(event.target as Node)) {
        setIsClearMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isClearMenuOpen]);

  useEffect(() => {
    onConfirmDialogOpenChange?.(pendingClearAction !== null);
  }, [pendingClearAction, onConfirmDialogOpenChange]);

  useEffect(() => {
    return () => {
      onConfirmDialogOpenChange?.(false);
    };
  }, [onConfirmDialogOpenChange]);

  const selectedAsyncMap = useMemo(() => {
    const map = new Map<string, boolean>();
    for (let i = 0; i < selected.length; i++) {
      const sel = selected[i];
      for (let j = 0; j < sel.schedules.length; j++) {
        const s = sel.schedules[j];
        if (s.isAsync !== undefined) {
          const markKey = getSessionAsyncKey(sel.id, s);
          if (!map.has(markKey)) {
            map.set(markKey, s.isAsync);
          }
        }
      }
    }
    return map;
  }, [selected]);

  const availableSubjects = useMemo<AvailableSubject[]>(
    () => listAvailableSubjects(offer, completadas, showAntecedentes),
    [offer, completadas, showAntecedentes]
  );

  const displaySubjects = useMemo<DisplaySubject[]>(() => {
    const availableByKey = new Map<string, AvailableSubject>();
    for (let i = 0; i < availableSubjects.length; i++) {
      availableByKey.set(availableSubjects[i].key, availableSubjects[i]);
    }

    const result: DisplaySubject[] = [];
    const seenKeys = new Set<string>();

    // Primero las materias actualmente en el calendario (aunque estén aprobadas)
    for (let i = 0; i < selected.length; i++) {
      const sel = selected[i];
      const key = getSubjectKey(sel);
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);

      const avail = availableByKey.get(key);
      if (avail) {
        const hasSel = avail.candidates.some((c) => c.id === sel.id);
        result.push({
          key,
          label: avail.label,
          candidates: hasSel ? avail.candidates : [sel, ...avail.candidates],
          pendingPrerequisites: avail.pendingPrerequisites,
          calendarActivity: sel,
          isApprovedOnly: false,
        });
      } else {
        result.push({
          key,
          label: sel.asignatura.trim() || sel.asignatura,
          candidates: [sel],
          pendingPrerequisites: [],
          calendarActivity: sel,
          isApprovedOnly: true,
        });
      }
    }

    // Después el resto de materias disponibles en la oferta
    for (let i = 0; i < availableSubjects.length; i++) {
      const avail = availableSubjects[i];
      if (seenKeys.has(avail.key)) continue;
      seenKeys.add(avail.key);
      result.push({
        key: avail.key,
        label: avail.label,
        candidates: avail.candidates,
        pendingPrerequisites: avail.pendingPrerequisites,
        isApprovedOnly: false,
      });
    }

    return result;
  }, [availableSubjects, selected]);

  const savedByKey = useMemo(() => {
    const map = new Map<
      string,
      { tag: SubjectTag; fixedActivityId?: string; allowedActivityIds?: string[] }
    >();
    for (let i = 0; i < config.subjects.length; i++) {
      const item = config.subjects[i];
      if (!map.has(item.key)) {
        map.set(item.key, {
          tag: item.tag,
          fixedActivityId: item.fixedActivityId,
          allowedActivityIds: item.allowedActivityIds,
        });
      }
    }
    return map;
  }, [config.subjects]);

  const hasSearchQuery = searchTerm.trim().length > 0;
  const hasActiveFilter = hasSearchQuery || countFilter !== null;

  const toggleCountFilter = (filter: CountFilter) => {
    setCountFilter((prev) => (prev === filter ? null : filter));
  };

  const filteredSubjects = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();

    return displaySubjects.filter((subj) => {
      if (countFilter !== null) {
        if (getSubjectCountCategory(subj, dismissedKeys, savedByKey) !== countFilter) {
          return false;
        }
      }
      if (!query) return true;
      if (subj.label.toLowerCase().includes(query)) return true;
      return subj.candidates.some((cand) => {
        const scheduleText = formatWeeklySchedules(cand.schedules).toLowerCase();
        return (
          (cand.profesor && cand.profesor.toLowerCase().includes(query)) ||
          (cand.grupo && String(cand.grupo).toLowerCase().includes(query)) ||
          scheduleText.includes(query)
        );
      });
    });
  }, [displaySubjects, searchTerm, countFilter, dismissedKeys, savedByKey]);

  const collapsedSet = useMemo(
    () => new Set(config.collapsedSections),
    [config.collapsedSections]
  );

  // Totales e incluidas por sección sobre TODAS las materias (no cambian con el buscador)
  const sectionStatsById = useMemo(() => {
    const allSections = groupSubjectsIntoSections<DisplaySubject>(displaySubjects);
    const stats = new Map<string, { total: number; included: number }>();

    for (let i = 0; i < allSections.length; i++) {
      const section = allSections[i];
      let included = 0;
      for (let j = 0; j < section.items.length; j++) {
        const subj = section.items[j];
        const isCalendarFixed =
          subj.calendarActivity !== undefined && !dismissedKeys.has(subj.key);
        const hasSavedTag = !subj.isApprovedOnly && savedByKey.has(subj.key);
        if (isCalendarFixed || hasSavedTag) {
          included++;
        }
      }
      stats.set(section.id, { total: section.items.length, included });
    }

    return stats;
  }, [displaySubjects, dismissedKeys, savedByKey]);

  const visibleSections = useMemo(
    () => groupSubjectsIntoSections<DisplaySubject>(filteredSubjects),
    [filteredSubjects]
  );

  const toggleSectionCollapse = (sectionId: string) => {
    onChangeConfig((prev) => {
      const isCollapsed = prev.collapsedSections.includes(sectionId);
      const nextCollapsed = isCollapsed
        ? prev.collapsedSections.filter((id) => id !== sectionId)
        : [...prev.collapsedSections, sectionId];
      return {
        ...prev,
        collapsedSections: nextCollapsed,
      };
    });
  };

  const counts = useMemo(() => {
    let fijas = 0;
    let obligatorias = 0;
    let opcionales = 0;
    let fixedSavedOptionals = 0;

    for (let i = 0; i < displaySubjects.length; i++) {
      const subj = displaySubjects[i];
      const category = getSubjectCountCategory(subj, dismissedKeys, savedByKey);
      if (category === 'fijas') {
        fijas++;
        const isCalendarFixed = subj.calendarActivity !== undefined && !dismissedKeys.has(subj.key);
        if (isCalendarFixed && savedByKey.get(subj.key)?.tag === 'opcional') {
          fixedSavedOptionals++;
        }
      } else if (category === 'obligatorias') {
        obligatorias++;
      } else if (category === 'opcionales') {
        opcionales++;
      }
    }

    return { fijas, obligatorias, opcionales, fixedSavedOptionals };
  }, [displaySubjects, dismissedKeys, savedByKey]);

  const handleSetSubjectTag = (subj: DisplaySubject, nextTag: TagSelection) => {
    if (nextTag === 'fijo') {
      // Hay que elegir grupo: se abre el detalle
      setExpandedSubjects((prev) => new Set(prev).add(subj.key));
    }
    onChangeConfig((prev) => {
      const existingIdx = prev.subjects.findIndex((s) => s.key === subj.key);

      if (nextTag === 'none') {
        if (existingIdx === -1) return prev;
        return {
          ...prev,
          subjects: prev.subjects.filter((s) => s.key !== subj.key),
        };
      }

      const existing = existingIdx >= 0 ? prev.subjects[existingIdx] : undefined;
      const preservedAllowed =
        existing?.allowedActivityIds && existing.allowedActivityIds.length > 0
          ? { allowedActivityIds: existing.allowedActivityIds }
          : {};

      let fixedActivityId: string | undefined;
      if (nextTag === 'fijo') {
        const currentStillValid =
          existing?.fixedActivityId &&
          subj.candidates.some((c) => c.id === existing.fixedActivityId);
        fixedActivityId = currentStillValid
          ? existing.fixedActivityId
          : subj.candidates[0]?.id;
      }

      const nextEntry =
        nextTag === 'fijo'
          ? { key: subj.key, tag: nextTag, fixedActivityId, ...preservedAllowed }
          : { key: subj.key, tag: nextTag, ...preservedAllowed };

      if (existingIdx === -1) {
        return {
          ...prev,
          subjects: [...prev.subjects, nextEntry],
        };
      }

      const nextSubjects = prev.subjects.slice();
      nextSubjects[existingIdx] = nextEntry;
      return {
        ...prev,
        subjects: nextSubjects,
      };
    });
  };

  const handleSelectFixedActivity = (subjectKey: string, activityId: string) => {
    onChangeConfig((prev) => {
      const existingIdx = prev.subjects.findIndex((s) => s.key === subjectKey);
      const existing = existingIdx >= 0 ? prev.subjects[existingIdx] : undefined;
      const preservedAllowed =
        existing?.allowedActivityIds && existing.allowedActivityIds.length > 0
          ? { allowedActivityIds: existing.allowedActivityIds }
          : {};
      const nextEntry = {
        key: subjectKey,
        tag: 'fijo' as const,
        fixedActivityId: activityId,
        ...preservedAllowed,
      };

      if (existingIdx === -1) {
        return { ...prev, subjects: [...prev.subjects, nextEntry] };
      }

      const nextSubjects = prev.subjects.slice();
      nextSubjects[existingIdx] = nextEntry;
      return { ...prev, subjects: nextSubjects };
    });
  };

  const handleToggleAllowedActivity = (subjectKey: string, activityId: string) => {
    onChangeConfig((prev) => {
      const existingIdx = prev.subjects.findIndex((s) => s.key === subjectKey);
      if (existingIdx === -1) return prev;

      const existing = prev.subjects[existingIdx];
      const current = existing.allowedActivityIds ?? [];
      const nextAllowed = current.includes(activityId)
        ? current.filter((id) => id !== activityId)
        : [...current, activityId];

      const nextEntry = { ...existing };
      if (nextAllowed.length > 0) {
        nextEntry.allowedActivityIds = nextAllowed;
      } else {
        delete nextEntry.allowedActivityIds;
      }

      const nextSubjects = prev.subjects.slice();
      nextSubjects[existingIdx] = nextEntry;
      return {
        ...prev,
        subjects: nextSubjects,
      };
    });
  };

  const handleToggleSessionAsync = (
    activityId: string,
    schedule: ActivitySchedule,
    nextValue: boolean
  ) => {
    const markKey = getSessionAsyncKey(activityId, schedule);
    onChangeConfig((prev) => ({
      ...prev,
      asyncMarks: {
        ...prev.asyncMarks,
        [markKey]: nextValue,
      },
    }));
  };

  const toggleSubjectDetails = (subjectKey: string) => {
    setExpandedSubjects((prev) => {
      const next = new Set(prev);
      if (next.has(subjectKey)) next.delete(subjectKey);
      else next.add(subjectKey);
      return next;
    });
  };

  const toggleGroupSessions = (activityId: string) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(activityId)) next.delete(activityId);
      else next.add(activityId);
      return next;
    });
  };

  const handleOptionalCountChange = (raw: string) => {
    if (raw.trim() === '') {
      onChangeConfig((prev) => ({ ...prev, optionalCount: 0 }));
      return;
    }
    const parsed = parseInt(raw, 10);
    if (Number.isNaN(parsed)) return;
    onChangeConfig((prev) => ({ ...prev, optionalCount: Math.max(0, parsed) }));
  };

  const handleCreditBoundChange = (field: 'minCredits' | 'maxCredits', raw: string) => {
    const trimmed = raw.trim();
    if (trimmed === '') {
      onChangeConfig((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
      return;
    }
    const parsed = parseInt(trimmed, 10);
    if (Number.isNaN(parsed)) return;
    onChangeConfig((prev) => ({
      ...prev,
      [field]: Math.max(0, parsed),
    }));
  };

  const eligibleForBulkOptional = useMemo(
    () =>
      displaySubjects.filter(
        (subj) =>
          subj.pendingPrerequisites.length === 0 &&
          !savedByKey.has(subj.key) &&
          !subj.key.startsWith('manual:') &&
          subj.calendarActivity === undefined &&
          !subj.isApprovedOnly
      ),
    [displaySubjects, savedByKey]
  );

  const eligibleKeysByCategory = useMemo<Record<BulkOptionalCategory, string[]>>(() => {
    const grouped = groupSubjectsIntoSections<DisplaySubject>(eligibleForBulkOptional);
    const result: Record<BulkOptionalCategory, string[]> = {
      obligatorias: [],
      optativas: [],
      libres: [],
      otras: [],
    };

    for (let i = 0; i < grouped.length; i++) {
      const section = grouped[i];
      if (section.id === 'Personalizadas') continue;
      const cat = mapSectionIdToBulkCategory(section.id);
      for (let j = 0; j < section.items.length; j++) {
        result[cat].push(section.items[j].key);
      }
    }

    return result;
  }, [eligibleForBulkOptional]);

  const selectedBulkKeys = useMemo(() => {
    const keys: string[] = [];
    for (let i = 0; i < BULK_OPTIONAL_CATEGORIES.length; i++) {
      const cat = BULK_OPTIONAL_CATEGORIES[i].id;
      if (selectedBulkCategories.has(cat)) {
        keys.push(...eligibleKeysByCategory[cat]);
      }
    }
    return keys;
  }, [selectedBulkCategories, eligibleKeysByCategory]);

  const handleToggleBulkPanel = () => {
    if (!showAntecedentes) return;
    setIsBulkPanelOpen((prev) => {
      const next = !prev;
      if (next) {
        setSelectedBulkCategories(new Set(ALL_BULK_OPTIONAL_CATEGORIES));
      }
      return next;
    });
  };

  const handleToggleBulkCategory = (category: BulkOptionalCategory) => {
    setSelectedBulkCategories((prev) => {
      const next = new Set(prev);
      if (next.has(category)) next.delete(category);
      else next.add(category);
      return next;
    });
  };

  const handleConfirmBulkOptional = () => {
    if (!showAntecedentes) return;
    const keysToMark = selectedBulkKeys;
    setIsBulkPanelOpen(false);
    setLastBulkMarkedKeys(keysToMark);
    if (keysToMark.length === 0) return;

    onChangeConfig((prev) => {
      const existingKeys = new Set(prev.subjects.map((s) => s.key));
      const additions = keysToMark
        .filter((key) => !existingKeys.has(key))
        .map((key) => ({ key, tag: 'opcional' as const }));
      if (additions.length === 0) return prev;
      return {
        ...prev,
        subjects: [...prev.subjects, ...additions],
      };
    });
  };

  const handleUndoBulkOptional = () => {
    if (!lastBulkMarkedKeys || lastBulkMarkedKeys.length === 0) return;
    const undoSet = new Set(lastBulkMarkedKeys);
    onChangeConfig((prev) => ({
      ...prev,
      subjects: prev.subjects.filter(
        (s) => !(undoSet.has(s.key) && s.tag === 'opcional')
      ),
    }));
    setLastBulkMarkedKeys(null);
  };

  const configOptionalCount = useMemo(
    () => config.subjects.filter((s) => s.tag === 'opcional').length,
    [config.subjects]
  );
  const configTotalSubjectsCount = config.subjects.length;

  const handleOpenClearConfirm = (action: ClearAction) => {
    setIsClearMenuOpen(false);
    setPendingClearAction(action);
  };

  const handleConfirmClearAction = () => {
    if (pendingClearAction === 'optionals') {
      onChangeConfig((prev) => ({
        ...prev,
        subjects: prev.subjects.filter((s) => s.tag !== 'opcional'),
        optionalCount: 0,
      }));
    } else if (pendingClearAction === 'subjects') {
      onChangeConfig((prev) => ({
        ...prev,
        subjects: [],
        optionalCount: 0,
      }));
    } else if (pendingClearAction === 'all') {
      onChangeConfig(() => createDefaultGeneratorConfig());
    }
    setLastBulkMarkedKeys(null);
    setPendingClearAction(null);
  };

  const clearDialogProps = useMemo(() => {
    if (pendingClearAction === 'optionals') {
      const verb = configOptionalCount === 1 ? 'Se quitará' : 'Se quitarán';
      const label = configOptionalCount === 1 ? 'materia opcional' : 'materias opcionales';
      return {
        title: 'Quitar opcionales',
        message:
          configOptionalCount > 0
            ? `${verb} ${configOptionalCount} ${label} de tu configuración y el número de opcionales a incluir se pondrá en 0.`
            : 'No hay materias opcionales configuradas (0 materias afectadas). El número de opcionales a incluir se pondrá en 0.',
        confirmText: 'Quitar opcionales',
        variant: 'warning' as const,
      };
    }
    if (pendingClearAction === 'subjects') {
      const verb = configTotalSubjectsCount === 1 ? 'Se quitará' : 'Se quitarán';
      const label = configTotalSubjectsCount === 1 ? 'materia' : 'materias';
      return {
        title: 'Quitar selección de materias',
        message:
          configTotalSubjectsCount > 0
            ? `${verb} ${configTotalSubjectsCount} ${label} de tu selección configurada y el número de opcionales a incluir se pondrá en 0. Se conservarán créditos, bloqueos, profesores, marcas asíncronas y preferencias.`
            : 'No hay materias en tu selección configurada (0 materias afectadas). El número de opcionales a incluir se pondrá en 0 y se conservará el resto de la configuración.',
        confirmText: 'Quitar selección',
        variant: 'warning' as const,
      };
    }
    if (pendingClearAction === 'all') {
      return {
        title: 'Restablecer todo',
        message: `Se restablecerá toda la configuración del generador a sus valores por defecto (${configTotalSubjectsCount} ${
          configTotalSubjectsCount === 1 ? 'materia afectada' : 'materias afectadas'
        }), incluidos créditos, bloqueos horarios, profesores, marcas asíncronas y preferencias. No se modificará tu calendario actual.`,
        confirmText: 'Restablecer todo',
        variant: 'danger' as const,
      };
    }
    return {
      title: '',
      message: '',
      confirmText: 'Confirmar',
      variant: 'warning' as const,
    };
  }, [pendingClearAction, configOptionalCount, configTotalSubjectsCount]);

  return (
    <div className="w-full max-w-4xl lg:landscape:max-w-7xl mx-auto px-3 sm:px-6 py-4 sm:py-5 space-y-4 min-w-0">
      {/* Parámetros de carga: opcionales y rango de créditos */}
      <section className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl p-3.5 sm:p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Parámetros de carga
          </h3>
          <div
            className="flex flex-wrap items-center gap-1.5 text-[11px]"
            role="group"
            aria-label="Filtrar materias por estado"
          >
            <button
              type="button"
              onClick={() => toggleCountFilter('fijas')}
              aria-pressed={countFilter === 'fijas'}
              className={`touch-expand px-2 py-0.5 rounded-full border font-medium cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] ${
                countFilter === 'fijas'
                  ? 'bg-[var(--color-primary-solid)] border-[var(--color-primary)] text-white'
                  : 'bg-[var(--bg-app)] border-[var(--border-subtle)] text-[var(--text-main)] hover:border-[var(--border-strong)]'
              }`}
            >
              {counts.fijas} {counts.fijas === 1 ? 'fija' : 'fijas'}
            </button>
            <button
              type="button"
              onClick={() => toggleCountFilter('obligatorias')}
              aria-pressed={countFilter === 'obligatorias'}
              className={`touch-expand px-2 py-0.5 rounded-full border font-medium cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] ${
                countFilter === 'obligatorias'
                  ? 'bg-[var(--color-primary-solid)] border-[var(--color-primary)] text-white'
                  : 'bg-[var(--color-primary-light)] border-[var(--color-primary)]/30 text-[var(--color-primary)] hover:border-[var(--color-primary)]'
              }`}
            >
              {counts.obligatorias} {counts.obligatorias === 1 ? 'obligatoria' : 'obligatorias'}
            </button>
            <button
              type="button"
              onClick={() => toggleCountFilter('opcionales')}
              aria-pressed={countFilter === 'opcionales'}
              className={`touch-expand px-2 py-0.5 rounded-full border font-medium cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] ${
                countFilter === 'opcionales'
                  ? 'bg-[var(--color-primary-solid)] border-[var(--color-primary)] text-white'
                  : 'bg-[var(--bg-app)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-main)] hover:border-[var(--border-strong)]'
              }`}
            >
              {counts.opcionales} {counts.opcionales === 1 ? 'opcional' : 'opcionales'}
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsParamsOpen((prev) => !prev)}
          aria-expanded={isParamsOpen}
          aria-controls="gen-load-params"
          className="sm:hidden -my-1.5 w-full flex items-center justify-between gap-2 text-left text-xs font-medium text-[var(--text-main)] rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] cursor-pointer"
        >
          <span className="min-w-0">
            {config.optionalCount} {config.optionalCount === 1 ? 'opcional' : 'opcionales'} a incluir ·{' '}
            {formatCreditLimits(config.minCredits, config.maxCredits)}
          </span>
          <ChevronDown
            className={`w-4 h-4 shrink-0 text-[var(--text-muted)] transition-transform ${isParamsOpen ? 'rotate-180' : ''}`}
          />
        </button>

        <div
          id="gen-load-params"
          className={`space-y-3 ${isParamsOpen ? '' : 'max-sm:hidden'}`}
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {/* Número de opcionales */}
            <div className="min-w-0">
              <label
                htmlFor="gen-optional-count"
                className="block text-xs font-medium text-[var(--text-main)] mb-1"
              >
                Opcionales a incluir
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onChangeConfig((prev) => ({
                      ...prev,
                      optionalCount: Math.max(0, prev.optionalCount - 1),
                    }))
                  }
                  disabled={config.optionalCount <= 0}
                  className="touch-square w-8 h-9 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-main)] text-sm font-semibold hover:border-[var(--border-strong)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors shrink-0"
                  aria-label="Disminuir número de opcionales"
                >
                  −
                </button>
                <input
                  id="gen-optional-count"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={config.optionalCount}
                  onChange={(e) => handleOptionalCountChange(e.target.value)}
                  className="w-full min-w-0 h-9 px-2.5 text-center text-sm bg-[var(--bg-app)] text-[var(--text-main)] border border-[var(--border-subtle)] rounded-lg focus:outline-none focus:border-[var(--color-primary)] focus:ring-1 focus:ring-[var(--color-primary)]"
                />
                <button
                  type="button"
                  onClick={() =>
                    onChangeConfig((prev) => ({
                      ...prev,
                      optionalCount: prev.optionalCount + 1,
                    }))
                  }
                  className="touch-square w-8 h-9 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-main)] text-sm font-semibold hover:border-[var(--border-strong)] transition-colors shrink-0"
                  aria-label="Aumentar número de opcionales"
                >
                  +
                </button>
              </div>
              <p className="text-[11px] text-[var(--text-muted)] mt-1">
                De {counts.opcionales} marcada{counts.opcionales === 1 ? '' : 's'} como opcional
                {counts.fixedSavedOptionals > 0 && (
                  <>
                    {' '}
                    ({counts.fixedSavedOptionals} ya en el calendario, cuentan para este total)
                  </>
                )}
              </p>
            </div>

            {/* Créditos mínimos */}
            <div className="min-w-0">
              <label
                htmlFor="gen-min-credits"
                className="block text-xs font-medium text-[var(--text-main)] mb-1"
              >
                Créditos mínimos <span className="text-[var(--text-muted)] font-normal">(opcional)</span>
              </label>
              <input
                id="gen-min-credits"
                type="number"
                inputMode="numeric"
                min={0}
                placeholder="Sin mínimo"
                value={config.minCredits ?? ''}
                onChange={(e) => handleCreditBoundChange('minCredits', e.target.value)}
                className="w-full min-w-0 h-9 px-3 text-sm bg-[var(--bg-app)] text-[var(--text-main)] border border-[var(--border-subtle)] rounded-lg focus:outline-none focus:border-[var(--color-primary)] focus:ring-1 focus:ring-[var(--color-primary)]"
              />
            </div>

            {/* Créditos máximos */}
            <div className="min-w-0">
              <label
                htmlFor="gen-max-credits"
                className="block text-xs font-medium text-[var(--text-main)] mb-1"
              >
                Créditos máximos <span className="text-[var(--text-muted)] font-normal">(opcional)</span>
              </label>
              <input
                id="gen-max-credits"
                type="number"
                inputMode="numeric"
                min={0}
                placeholder="Sin máximo"
                value={config.maxCredits ?? ''}
                onChange={(e) => handleCreditBoundChange('maxCredits', e.target.value)}
                className="w-full min-w-0 h-9 px-3 text-sm bg-[var(--bg-app)] text-[var(--text-main)] border border-[var(--border-subtle)] rounded-lg focus:outline-none focus:border-[var(--color-primary)] focus:ring-1 focus:ring-[var(--color-primary)]"
              />
            </div>
          </div>

          {/* Acción rápida: marcar disponibles como opcionales y limpiar */}
          <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={handleToggleBulkPanel}
                disabled={!showAntecedentes}
                aria-expanded={isBulkPanelOpen}
                className="w-full sm:w-auto px-3 py-2 rounded-lg border border-[var(--color-primary)]/40 bg-[var(--color-primary-light)] text-[var(--color-primary)] text-xs font-medium hover:border-[var(--color-primary)] disabled:opacity-50 disabled:cursor-not-allowed disabled:border-[var(--border-subtle)] disabled:bg-[var(--bg-app)] disabled:text-[var(--text-muted)] transition-colors shrink-0 cursor-pointer"
              >
                Marcar disponibles como opcionales
              </button>
              <span className="text-[11px] text-[var(--text-muted)] leading-snug">
                {showAntecedentes
                  ? 'Solo revisa los prerrequisitos que la app reconoce'
                  : 'Activa Validar Prerrequisitos para usarlo'}
              </span>

              {/* Botón desplegable Limpiar */}
              <div ref={clearMenuRef} className="relative sm:ml-auto shrink-0">
                <button
                  type="button"
                  onClick={() => setIsClearMenuOpen((prev) => !prev)}
                  aria-haspopup="menu"
                  aria-expanded={isClearMenuOpen}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs font-medium text-[var(--text-main)] hover:border-[var(--border-strong)] transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                  <span>Limpiar</span>
                  {isClearMenuOpen ? (
                    <ChevronUp className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                  )}
                </button>

                {isClearMenuOpen && (
                  <div
                    role="menu"
                    aria-label="Opciones para limpiar"
                    className="absolute right-0 mt-1.5 w-64 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-lg py-1 z-30"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => handleOpenClearConfirm('optionals')}
                      className="w-full px-3 py-2 text-left text-xs hover:bg-[var(--bg-surface-hover)] transition-colors flex items-center justify-between gap-2"
                    >
                      <span className="font-medium text-[var(--text-main)]">Quitar opcionales</span>
                      <span className="text-[11px] text-[var(--text-muted)] shrink-0">
                        {configOptionalCount}
                      </span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => handleOpenClearConfirm('subjects')}
                      className="w-full px-3 py-2 text-left text-xs hover:bg-[var(--bg-surface-hover)] transition-colors flex items-center justify-between gap-2"
                    >
                      <span className="font-medium text-[var(--text-main)]">
                        Quitar selección de materias
                      </span>
                      <span className="text-[11px] text-[var(--text-muted)] shrink-0">
                        {configTotalSubjectsCount}
                      </span>
                    </button>
                    <div className="my-1 border-t border-[var(--border-subtle)]" />
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => handleOpenClearConfirm('all')}
                      className="w-full px-3 py-2 text-left text-xs hover:bg-red-500/10 transition-colors flex items-center justify-between gap-2"
                    >
                      <span className="font-medium text-[var(--color-danger-text)]">Restablecer todo</span>
                      <span className="text-[11px] text-[var(--color-danger-text)] shrink-0">
                        {configTotalSubjectsCount}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            </div>

            {isBulkPanelOpen && showAntecedentes && (
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[var(--text-main)]">
                    Elige qué categorías marcar como opcionales
                  </span>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    {selectedBulkKeys.length}{' '}
                    {selectedBulkKeys.length === 1 ? 'materia seleccionada' : 'materias seleccionadas'}
                  </span>
                </div>

                <div
                  className="grid grid-cols-2 sm:grid-cols-4 gap-2"
                  role="group"
                  aria-label="Categorías para marcar como opcionales"
                >
                  {BULK_OPTIONAL_CATEGORIES.map((cat) => {
                    const isSelected = selectedBulkCategories.has(cat.id);
                    const count = eligibleKeysByCategory[cat.id].length;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => handleToggleBulkCategory(cat.id)}
                        aria-pressed={isSelected}
                        className={`min-h-[44px] px-3 py-2 rounded-lg border text-xs font-medium transition-colors flex items-center justify-between gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] ${
                          isSelected
                            ? 'border-[var(--color-primary)] bg-[var(--color-primary-light)] text-[var(--color-primary)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-main)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        <span className="truncate">{cat.label}</span>
                        <span
                          className={`px-1.5 py-0.5 rounded-full text-[11px] shrink-0 ${
                            isSelected
                              ? 'bg-[var(--color-primary-solid)] text-white'
                              : 'bg-[var(--bg-app)] text-[var(--text-muted)]'
                          }`}
                        >
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setIsBulkPanelOpen(false)}
                    className="px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--text-main)] hover:border-[var(--border-strong)] transition-colors cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmBulkOptional}
                    disabled={selectedBulkKeys.length === 0}
                    className="px-3 py-1.5 rounded-lg bg-[var(--color-primary-solid)] text-white text-xs font-medium hover:bg-[var(--color-primary-hover)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    Marcar ({selectedBulkKeys.length})
                  </button>
                </div>
              </div>
            )}

            {lastBulkMarkedKeys !== null && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] px-3 py-2 text-xs">
                <span className="text-[var(--text-main)]">
                  {lastBulkMarkedKeys.length === 0
                    ? 'No había materias nuevas disponibles para marcar como opcionales.'
                    : `Se marcaron ${lastBulkMarkedKeys.length} ${
                        lastBulkMarkedKeys.length === 1 ? 'materia' : 'materias'
                      } como opcionales.`}
                </span>
                {lastBulkMarkedKeys.length > 0 && (
                  <button
                    type="button"
                    onClick={handleUndoBulkOptional}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--text-main)] hover:border-[var(--color-primary)] transition-colors shrink-0"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Deshacer</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {config.optionalCount === 0 && (counts.opcionales > 0 || (lastBulkMarkedKeys !== null && lastBulkMarkedKeys.length > 0)) && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-[var(--color-warning-text)]">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>Indica cuántas opcionales incluir</span>
          </div>
        )}
      </section>

      {/* Buscador */}
      <div className="relative">
        <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder="Buscar por materia, profesor, grupo u horario..."
          className="w-full min-w-0 bg-[var(--bg-surface)] text-[var(--text-main)] text-sm border border-[var(--border-subtle)] rounded-xl pl-9 pr-9 py-2.5 focus:outline-none focus:border-[var(--color-primary)] focus:ring-1 focus:ring-[var(--color-primary)] transition-all"
        />
        {searchTerm && (
          <button
            type="button"
            onClick={() => setSearchTerm('')}
            className="touch-square absolute right-0 sm:right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--text-muted)] hover:text-[var(--text-main)] rounded-md"
            aria-label="Limpiar búsqueda"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Lista de materias agrupadas por secciones */}
      {visibleSections.length === 0 ? (
        <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl p-8 text-center">
          <div className="w-11 h-11 rounded-full bg-[var(--bg-app)] border border-[var(--border-subtle)] flex items-center justify-center mx-auto mb-3">
            <Search className="w-5 h-5 text-[var(--text-muted)]" />
          </div>
          <p className="text-sm font-medium text-[var(--text-main)]">
            {countFilter !== null
              ? `No hay materias ${countFilter}${hasSearchQuery ? ' que coincidan con la búsqueda' : ''}`
              : 'No se encontraron materias'}
          </p>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            {countFilter !== null
              ? hasSearchQuery
                ? 'Prueba con otro término de búsqueda o quita el filtro activo.'
                : 'Marca materias con este estado o quita el filtro para ver todas.'
              : 'Prueba con otro término de búsqueda o verifica los archivos cargados.'}
          </p>
          {countFilter !== null && (
            <button
              type="button"
              onClick={() => setCountFilter(null)}
              className="mt-4 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs font-medium text-[var(--text-main)] hover:border-[var(--border-strong)] transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5 text-[var(--text-muted)]" />
              <span>Quitar filtro</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {visibleSections.map((section) => {
            const stats = sectionStatsById.get(section.id) ?? {
              total: section.items.length,
              included: 0,
            };
            // Con texto en el buscador o filtro de contador activo, las secciones con resultados
            // se muestran abiertas sin modificar config.collapsedSections
            const isOpen = hasActiveFilter || !collapsedSet.has(section.id);

            return (
              <section
                key={section.id}
                className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl overflow-hidden min-w-0"
              >
                <button
                  type="button"
                  onClick={() => toggleSectionCollapse(section.id)}
                  aria-expanded={isOpen}
                  className="w-full px-3.5 sm:px-4 py-3 flex items-center justify-between gap-2 bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] transition-colors text-left min-w-0"
                >
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="text-xs sm:text-sm font-semibold text-[var(--text-main)] truncate">
                      {section.title}
                    </span>
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-[var(--bg-app)] border border-[var(--border-subtle)] text-[var(--text-muted)] shrink-0">
                      {stats.total} {stats.total === 1 ? 'materia' : 'materias'}
                    </span>
                    {stats.included > 0 && (
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-[var(--color-primary-light)] border border-[var(--color-primary)]/30 text-[var(--color-primary)] font-medium shrink-0">
                        {stats.included} {stats.included === 1 ? 'incluida' : 'incluidas'}
                      </span>
                    )}
                  </div>
                  {isOpen ? (
                    <ChevronUp className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                  )}
                </button>

                {isOpen && (
                  <div className="p-1.5 sm:p-3 border-t border-[var(--border-subtle)] bg-[var(--bg-app)] grid grid-cols-1 lg:landscape:grid-cols-2 items-start gap-2.5 min-w-0">
                    {section.items.map((subj) => {
                      const isFromCalendar = subj.calendarActivity !== undefined;
                      const isDismissed = isFromCalendar && dismissedKeys.has(subj.key);
                      const isCalendarFixed = isFromCalendar && !isDismissed;
                      const savedEntry = savedByKey.get(subj.key);
                      const activeTag: TagSelection = savedEntry ? savedEntry.tag : 'none';
                      const isDetailsOpen = expandedSubjects.has(subj.key);
                      const detailsId = `gen-subject-${encodeURIComponent(subj.key)}`;
                      const pendingCount = subj.pendingPrerequisites.length;
                      const fixedGroup =
                        activeTag === 'fijo'
                          ? subj.candidates.find((c) => c.id === savedEntry?.fixedActivityId) ??
                            subj.candidates[0]
                          : undefined;

                      const totalAsyncInSubject = subj.candidates.reduce(
                        (acc, c) => acc + countAsyncSessions(c, config.asyncMarks, selectedAsyncMap),
                        0
                      );
                      const isMultiGroupMode =
                        activeTag === 'obligatoria' || activeTag === 'opcional';
                      const allowedIds = savedEntry?.allowedActivityIds ?? [];
                      const selectedAllowedCount = isMultiGroupMode
                        ? subj.candidates.filter((c) => allowedIds.includes(c.id)).length
                        : 0;

                      return (
                        <article
                          key={subj.key}
                          className={`bg-[var(--bg-surface)] @container border rounded-xl px-2.5 py-1.5 sm:px-3 sm:py-2 transition-colors min-w-0 ${
                            isCalendarFixed || activeTag !== 'none'
                              ? 'border-[var(--color-primary)]/50'
                              : 'border-[var(--border-subtle)]'
                          }`}
                        >
                          {/* Fila: nombre (abre el detalle) y estado */}
                          <div
                            className={`flex gap-2 min-w-0 ${
                              isLandscape && !isCalendarFixed && !subj.isApprovedOnly
                                ? 'flex-col items-start @lg:flex-row @lg:items-center'
                                : 'items-center'
                            }`}
                          >
                            <h4 className="flex-1 min-w-0 w-full">
                              <button
                                type="button"
                                onClick={() => toggleSubjectDetails(subj.key)}
                                aria-expanded={isDetailsOpen}
                                aria-controls={detailsId}
                                className="w-full flex items-start gap-1.5 py-1 text-left rounded-md cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]"
                              >
                                <ChevronDown
                                  className={`w-4 h-4 mt-0.5 shrink-0 text-[var(--text-muted)] transition-transform ${
                                    isDetailsOpen ? '' : '-rotate-90'
                                  }`}
                                />
                                <span className="min-w-0">
                                  <span className="block text-sm font-semibold leading-snug text-[var(--text-main)] break-words">
                                    {subj.label}
                                  </span>
                                  <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5 text-xs font-normal text-[var(--text-muted)]">
                                    {isCalendarFixed ? (
                                      <span className="inline-flex items-center gap-1 text-[var(--color-primary)] font-medium">
                                        <Calendar className="w-3 h-3 shrink-0" />
                                        Fija por el calendario
                                      </span>
                                    ) : (
                                      <span>
                                        {fixedGroup
                                          ? `Grupo ${fixedGroup.grupo || '—'}`
                                          : `${subj.candidates.length} ${
                                              subj.candidates.length === 1 ? 'grupo' : 'grupos'
                                            }`}
                                        {selectedAllowedCount > 0 &&
                                          ` · ${selectedAllowedCount} ${
                                            selectedAllowedCount === 1 ? 'elegido' : 'elegidos'
                                          }`}
                                      </span>
                                    )}
                                    {subj.key.startsWith('manual:') && <span>Personalizada</span>}
                                    {subj.isApprovedOnly && <span>Aprobada</span>}
                                    {totalAsyncInSubject > 0 && (
                                      <span
                                        className="inline-flex items-center gap-1"
                                        title="Sesiones asíncronas"
                                      >
                                        <Wifi className="w-3 h-3 shrink-0" aria-hidden="true" />
                                        {totalAsyncInSubject}
                                        <span className="sr-only">
                                          {totalAsyncInSubject === 1
                                            ? 'sesión asíncrona'
                                            : 'sesiones asíncronas'}
                                        </span>
                                      </span>
                                    )}
                                    {pendingCount > 0 && (
                                      <span
                                        className="inline-flex items-center gap-1 text-[var(--color-warning-text)] font-medium"
                                        title={`Prerrequisitos pendientes: ${subj.pendingPrerequisites.join(', ')}`}
                                      >
                                        <AlertTriangle className="w-3 h-3 shrink-0" />
                                        <span aria-hidden="true">
                                          {pendingCount}{' '}
                                          {pendingCount === 1 ? 'prerrequisito' : 'prerrequisitos'}
                                        </span>
                                        <span className="sr-only">
                                          Prerrequisitos pendientes:{' '}
                                          {subj.pendingPrerequisites.join(', ')}
                                        </span>
                                      </span>
                                    )}
                                  </span>
                                </span>
                              </button>
                            </h4>

                            <div className="flex portrait:flex-col items-end gap-1 shrink-0">
                              {!isCalendarFixed && !subj.isApprovedOnly && (
                                <StateSelector
                                  value={activeTag}
                                  options={TAG_OPTIONS}
                                  label={`Modo para ${subj.label}`}
                                  showAll={isLandscape}
                                  onChange={(next) => handleSetSubjectTag(subj, next)}
                                />
                              )}

                              {/* Quitar fijo / Restaurar para materias del calendario */}
                              {isCalendarFixed && (
                                <button
                                  type="button"
                                  onClick={() => onDismissKey(subj.key)}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs font-medium text-[var(--text-main)] hover:border-[var(--border-strong)] transition-colors cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                                  <span>Quitar fijo</span>
                                </button>
                              )}
                              {isDismissed && (
                                <button
                                  type="button"
                                  onClick={() => onRestoreKey(subj.key)}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--color-primary)]/40 bg-[var(--color-primary-light)] text-xs font-medium text-[var(--color-primary)] hover:border-[var(--color-primary)] transition-colors cursor-pointer"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                  <span>Restaurar</span>
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Detalle: prerrequisitos y grupos */}
                          {isDetailsOpen && (
                            <div id={detailsId} className="mt-1.5 pb-1 space-y-2.5">
                              {/* Aviso ámbar de prerrequisitos pendientes (no bloquea) */}
                              {pendingCount > 0 && (
                                <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-[var(--color-warning-text)]">
                                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                                  <p className="leading-snug break-words min-w-0">
                                    <span className="font-semibold">Prerrequisitos pendientes:</span>{' '}
                                    {subj.pendingPrerequisites.join(', ')}
                                  </p>
                                </div>
                              )}

                              {isCalendarFixed && subj.calendarActivity ? (
                                <div className="space-y-2">
                                  <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                                    <Lock className="w-3.5 h-3.5 text-[var(--color-primary)] shrink-0" />
                                    <span>Se incluirá con este grupo fijo del calendario actual.</span>
                                  </div>
                                  <GroupSessionRow
                                    activity={subj.calendarActivity}
                                    asyncMarks={config.asyncMarks}
                                    selectedAsyncMap={selectedAsyncMap}
                                    isExpanded={expandedGroups.has(subj.calendarActivity.id)}
                                    onToggleExpand={() =>
                                      toggleGroupSessions(subj.calendarActivity!.id)
                                    }
                                    onToggleSessionAsync={handleToggleSessionAsync}
                                  />
                                </div>
                              ) : subj.isApprovedOnly ? (
                                <p className="text-xs text-[var(--text-muted)]">
                                  Esta materia ya está marcada como aprobada y fue quitada como fija.
                                  Pulsa{' '}
                                  <span className="font-medium text-[var(--text-main)]">Restaurar</span>{' '}
                                  si quieres volver a incluirla fija desde el calendario.
                                </p>
                              ) : (
                                <div className="space-y-1.5">
                                  {activeTag !== 'none' && (
                                    <p className="text-xs font-medium text-[var(--text-muted)]">
                                      {activeTag === 'fijo'
                                        ? 'Selecciona el grupo fijo y despliega sus sesiones si alguna es asíncrona:'
                                        : 'Elige uno o varios; sin elegir, vale cualquiera'}
                                    </p>
                                  )}
                                  {subj.candidates.map((cand) => (
                                    <div key={cand.id}>
                                      <GroupSessionRow
                                        activity={cand}
                                        asyncMarks={config.asyncMarks}
                                        selectedAsyncMap={selectedAsyncMap}
                                        isExpanded={expandedGroups.has(cand.id)}
                                        onToggleExpand={() => toggleGroupSessions(cand.id)}
                                        onToggleSessionAsync={handleToggleSessionAsync}
                                        selectable={activeTag !== 'none'}
                                        isSelected={
                                          activeTag === 'fijo'
                                            ? fixedGroup?.id === cand.id
                                            : isMultiGroupMode && allowedIds.includes(cand.id)
                                        }
                                        onSelect={
                                          activeTag === 'fijo'
                                            ? () => handleSelectFixedActivity(subj.key, cand.id)
                                            : isMultiGroupMode
                                              ? () => handleToggleAllowedActivity(subj.key, cand.id)
                                              : undefined
                                        }
                                      />
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        isOpen={pendingClearAction !== null}
        title={clearDialogProps.title}
        message={clearDialogProps.message}
        confirmText={clearDialogProps.confirmText}
        cancelText="Cancelar"
        variant={clearDialogProps.variant}
        onConfirm={handleConfirmClearAction}
        onCancel={() => setPendingClearAction(null)}
      />
    </div>
  );
}
