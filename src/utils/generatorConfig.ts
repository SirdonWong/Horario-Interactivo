import { Activity, ActivitySchedule } from '../types';
import { getPendingPrerequisites, resolveMateriaId } from './curriculum';
import { VarietyLevel } from './diversity';
import { GeneratorInput, GeneratorSubject, SubjectTag, TimeBlock } from './generator';
import { GapTolerance, RankingCriterion } from './ranking';
import { loadFromStorage, saveToStorage } from './storage';

export const GENERATOR_CONFIG_STORAGE_KEY = 'generatorConfig';

export type ProfessorPreference = 'preferido' | 'penalizado' | 'excluido';

export interface GeneratorSubjectConfig {
  key: string;
  tag: SubjectTag;
  fixedActivityId?: string;
  allowedActivityIds?: string[];
}

export interface GeneratorConfig {
  subjects: GeneratorSubjectConfig[];
  optionalCount: number;
  minCredits?: number;
  maxCredits?: number;
  blocks: TimeBlock[];
  dayStart?: number;
  dayEnd?: number;
  asyncCounts: boolean;
  asyncMarks: Record<string, boolean>;
  professorPrefs: Record<string, ProfessorPreference>;
  order: RankingCriterion[];
  gapTolerance: GapTolerance;
  varietyEnabled: boolean;
  varietyLevel: VarietyLevel;
  dismissedCalendarIds: string[];
  collapsedSections: string[];
}

export interface AvailableSubject {
  key: string;
  label: string;
  candidates: Activity[];
  pendingPrerequisites: string[];
}

export interface RankingPrefs {
  order: RankingCriterion[];
  preferredProfessors: string[];
  penalizedProfessors: string[];
  asyncCounts: boolean;
  gapToleranceMinutes: GapTolerance;
  dayStart?: number;
  exemptActivityIds?: string[];
}

export interface BuildGeneratorRequestParams {
  config: GeneratorConfig;
  offer: Activity[];
  selected: Activity[];
  completadas: Set<string>;
  showAntecedentes: boolean;
  dismissedKeys?: Set<string> | string[];
}

export interface BuiltGeneratorRequest {
  generatorInput: GeneratorInput;
  rankingPrefs: RankingPrefs;
  missingKeys: string[];
}

export function createDefaultGeneratorConfig(): GeneratorConfig {
  return {
    subjects: [],
    optionalCount: 0,
    blocks: [],
    asyncCounts: false,
    asyncMarks: {},
    professorPrefs: {},
    order: ['entrada', 'huecos', 'dias_libres', 'profesores'],
    gapTolerance: 60,
    varietyEnabled: false,
    varietyLevel: 1,
    dismissedCalendarIds: [],
    collapsedSections: [],
  };
}

function normalizeCriteriaOrder(
  rawOrder: unknown,
  defaults: RankingCriterion[]
): RankingCriterion[] {
  if (!Array.isArray(rawOrder)) return defaults;
  const unique: RankingCriterion[] = [];
  for (let i = 0; i < rawOrder.length; i++) {
    const c = rawOrder[i];
    if (
      (c === 'entrada' || c === 'huecos' || c === 'dias_libres' || c === 'profesores') &&
      !unique.includes(c)
    ) {
      unique.push(c);
    }
  }
  if (unique.length === 0) return defaults;
  if (!unique.includes('entrada')) {
    unique.unshift('entrada');
  }
  return unique;
}

export function loadGeneratorConfig(): GeneratorConfig {
  const defaults = createDefaultGeneratorConfig();
  const loaded = loadFromStorage<Partial<GeneratorConfig>>(GENERATOR_CONFIG_STORAGE_KEY, defaults);
  if (!loaded || typeof loaded !== 'object') {
    return defaults;
  }

  return {
    subjects: Array.isArray(loaded.subjects) ? loaded.subjects : defaults.subjects,
    optionalCount:
      typeof loaded.optionalCount === 'number' ? loaded.optionalCount : defaults.optionalCount,
    ...(typeof loaded.minCredits === 'number' ? { minCredits: loaded.minCredits } : {}),
    ...(typeof loaded.maxCredits === 'number' ? { maxCredits: loaded.maxCredits } : {}),
    blocks: Array.isArray(loaded.blocks) ? loaded.blocks : defaults.blocks,
    ...(typeof loaded.dayStart === 'number' && Number.isFinite(loaded.dayStart)
      ? { dayStart: loaded.dayStart }
      : {}),
    ...(typeof loaded.dayEnd === 'number' && Number.isFinite(loaded.dayEnd)
      ? { dayEnd: loaded.dayEnd }
      : {}),
    asyncCounts:
      typeof loaded.asyncCounts === 'boolean' ? loaded.asyncCounts : defaults.asyncCounts,
    asyncMarks:
      loaded.asyncMarks && typeof loaded.asyncMarks === 'object'
        ? loaded.asyncMarks
        : defaults.asyncMarks,
    professorPrefs:
      loaded.professorPrefs && typeof loaded.professorPrefs === 'object'
        ? loaded.professorPrefs
        : defaults.professorPrefs,
    order: normalizeCriteriaOrder(loaded.order, defaults.order),
    gapTolerance:
      loaded.gapTolerance === 15 || loaded.gapTolerance === 30 || loaded.gapTolerance === 60
        ? loaded.gapTolerance
        : defaults.gapTolerance,
    varietyEnabled:
      typeof loaded.varietyEnabled === 'boolean'
        ? loaded.varietyEnabled
        : defaults.varietyEnabled,
    varietyLevel:
      loaded.varietyLevel === 1 || loaded.varietyLevel === 2 || loaded.varietyLevel === 3
        ? loaded.varietyLevel
        : defaults.varietyLevel,
    dismissedCalendarIds: Array.isArray(loaded.dismissedCalendarIds)
      ? loaded.dismissedCalendarIds.filter((id): id is string => typeof id === 'string')
      : defaults.dismissedCalendarIds,
    collapsedSections: Array.isArray(loaded.collapsedSections)
      ? loaded.collapsedSections.filter((id): id is string => typeof id === 'string')
      : defaults.collapsedSections,
  };
}

export function saveGeneratorConfig(config: GeneratorConfig): void {
  saveToStorage<GeneratorConfig>(GENERATOR_CONFIG_STORAGE_KEY, config);
}

export function getSubjectKey(activity: Activity): string {
  if (activity.id.startsWith('manual:')) {
    return activity.id;
  }
  return resolveMateriaId(activity.asignatura) || activity.asignatura.trim().toLowerCase();
}

export function getSessionAsyncKey(activityId: string, schedule: ActivitySchedule): string {
  return `${activityId}::${schedule.day}::${schedule.timeRange.start}::${schedule.timeRange.end}`;
}

/**
 * Olvida la marca asíncrona guardada en el generador para una sesión. Se usa al
 * cambiar esa sesión desde el calendario: manda siempre la última decisión.
 */
export function clearSavedAsyncMark(activityId: string, schedule: ActivitySchedule): void {
  const config = loadGeneratorConfig();
  const markKey = getSessionAsyncKey(activityId, schedule);
  if (!Object.prototype.hasOwnProperty.call(config.asyncMarks, markKey)) return;
  const asyncMarks = { ...config.asyncMarks };
  delete asyncMarks[markKey];
  saveGeneratorConfig({ ...config, asyncMarks });
}

function isApprovedActivity(activity: Activity, completadas: Set<string>): boolean {
  if (activity.id.startsWith('manual:')) return false;
  const materiaId = resolveMateriaId(activity.asignatura);
  return materiaId !== null && completadas.has(materiaId);
}

function buildSelectedAsyncMap(selected: Activity[]): Map<string, boolean> {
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
}

function applyAsyncMarks(
  activity: Activity,
  asyncMarks: Record<string, boolean>,
  selectedAsyncMap?: Map<string, boolean>
): Activity {
  return {
    ...activity,
    schedules: activity.schedules.map((s) => {
      const markKey = getSessionAsyncKey(activity.id, s);
      const hasConfigMark = Object.prototype.hasOwnProperty.call(asyncMarks, markKey);
      const hasSelectedMark = selectedAsyncMap !== undefined && selectedAsyncMap.has(markKey);
      return {
        ...s,
        timeRange: { ...s.timeRange },
        ...(hasConfigMark
          ? { isAsync: asyncMarks[markKey] }
          : hasSelectedMark
            ? { isAsync: selectedAsyncMap.get(markKey) }
            : {}),
      };
    }),
  };
}

export function listAvailableSubjects(
  offer: Activity[],
  completadas: Set<string>,
  showAntecedentes: boolean
): AvailableSubject[] {
  const groups = new Map<string, AvailableSubject>();
  const pendingSets = new Map<string, Set<string>>();

  for (let i = 0; i < offer.length; i++) {
    const act = offer[i];

    if (showAntecedentes && isApprovedActivity(act, completadas)) {
      continue;
    }

    const key = getSubjectKey(act);
    let group = groups.get(key);

    if (!group) {
      group = {
        key,
        label: act.asignatura.trim() || act.asignatura,
        candidates: [],
        pendingPrerequisites: [],
      };
      groups.set(key, group);
      if (showAntecedentes) {
        pendingSets.set(key, new Set<string>());
      }
    }

    group.candidates.push(act);

    if (showAntecedentes) {
      const pendingSet = pendingSets.get(key)!;
      const pending = getPendingPrerequisites(act.asignatura, act.antecedentes, completadas);
      for (let j = 0; j < pending.length; j++) {
        const prereq = pending[j];
        if (!pendingSet.has(prereq)) {
          pendingSet.add(prereq);
          group.pendingPrerequisites.push(prereq);
        }
      }
    }
  }

  return Array.from(groups.values());
}

export function buildGeneratorRequest(
  params: BuildGeneratorRequestParams
): BuiltGeneratorRequest {
  const { config, offer, selected, completadas, showAntecedentes, dismissedKeys } = params;

  const dismissedSet =
    dismissedKeys instanceof Set ? dismissedKeys : new Set<string>(dismissedKeys ?? []);

  const selectedAsyncMap = buildSelectedAsyncMap(selected);

  const offerById = new Map<string, Activity>();
  const offerKeys = new Set<string>();
  for (let i = 0; i < offer.length; i++) {
    const act = offer[i];
    offerById.set(act.id, act);
    offerKeys.add(getSubjectKey(act));
  }

  const availableList = listAvailableSubjects(offer, completadas, showAntecedentes);
  const availableByKey = new Map<string, AvailableSubject>();
  for (let i = 0; i < availableList.length; i++) {
    availableByKey.set(availableList[i].key, availableList[i]);
  }

  const subjects: GeneratorSubject[] = [];
  const addedKeys = new Set<string>();
  const missingKeys: string[] = [];
  const missingKeySet = new Set<string>();

  const savedTagByKey = new Map<string, SubjectTag>();
  for (let i = 0; i < config.subjects.length; i++) {
    const item = config.subjects[i];
    if (!savedTagByKey.has(item.key)) {
      savedTagByKey.set(item.key, item.tag);
    }
  }

  // 1. Actividades actualmente seleccionadas (excepto las descartadas en dismissedKeys)
  let fixedSavedOptionalsCount = 0;
  for (let i = 0; i < selected.length; i++) {
    const sel = selected[i];
    const key = getSubjectKey(sel);
    if (dismissedSet.has(key) || addedKeys.has(key)) continue;

    addedKeys.add(key);
    if (savedTagByKey.get(key) === 'opcional') {
      fixedSavedOptionalsCount++;
    }
    subjects.push({
      key,
      tag: 'fijo',
      candidates: [applyAsyncMarks(sel, config.asyncMarks, selectedAsyncMap)],
    });
  }

  // 2. Materias guardadas en configuración (sin mutar config.subjects)
  for (let i = 0; i < config.subjects.length; i++) {
    const item = config.subjects[i];
    if (addedKeys.has(item.key)) continue;

    if (item.tag === 'fijo') {
      const fixedAct = item.fixedActivityId ? offerById.get(item.fixedActivityId) : undefined;
      if (!fixedAct) {
        if (!missingKeySet.has(item.key)) {
          missingKeySet.add(item.key);
          missingKeys.push(item.key);
        }
        continue;
      }
      // Igual que las demás etiquetas: una materia ya aprobada no entra
      if (showAntecedentes && isApprovedActivity(fixedAct, completadas)) continue;

      addedKeys.add(item.key);
      subjects.push({
        key: item.key,
        tag: 'fijo',
        candidates: [applyAsyncMarks(fixedAct, config.asyncMarks, selectedAsyncMap)],
      });
      continue;
    }

    const available = availableByKey.get(item.key);
    if (!available) {
      // Si ya no existe en la oferta, se reporta en missingKeys sin borrarla de config.
      // Si existe en la oferta pero fue omitida por estar aprobada (showAntecedentes=true), simplemente no entra.
      if (!offerKeys.has(item.key) && !missingKeySet.has(item.key)) {
        missingKeySet.add(item.key);
        missingKeys.push(item.key);
      }
      continue;
    }

    let chosenCandidates = available.candidates;
    if (item.allowedActivityIds && item.allowedActivityIds.length > 0) {
      const allowedSet = new Set(item.allowedActivityIds);
      chosenCandidates = available.candidates.filter((cand) => allowedSet.has(cand.id));
      if (chosenCandidates.length === 0) {
        if (!missingKeySet.has(item.key)) {
          missingKeySet.add(item.key);
          missingKeys.push(item.key);
        }
        continue;
      }
    }

    addedKeys.add(item.key);
    subjects.push({
      key: item.key,
      tag: item.tag,
      candidates: chosenCandidates.map((cand) =>
        applyAsyncMarks(cand, config.asyncMarks, selectedAsyncMap)
      ),
    });
  }

  // 3. Preferencias de profesores
  const excludedProfessors: string[] = [];
  const preferredProfessors: string[] = [];
  const penalizedProfessors: string[] = [];

  for (const [prof, pref] of Object.entries(config.professorPrefs)) {
    if (pref === 'excluido') {
      excludedProfessors.push(prof);
    } else if (pref === 'preferido') {
      preferredProfessors.push(prof);
    } else if (pref === 'penalizado') {
      penalizedProfessors.push(prof);
    }
  }

  const exemptActivityIdSet = new Set<string>();
  for (let i = 0; i < subjects.length; i++) {
    const subj = subjects[i];
    for (let j = 0; j < subj.candidates.length; j++) {
      const cand = subj.candidates[j];
      if (subj.tag === 'fijo' || cand.id.startsWith('manual:')) {
        exemptActivityIdSet.add(cand.id);
      }
    }
  }
  const exemptActivityIds = Array.from(exemptActivityIdSet);

  const generatorInput: GeneratorInput = {
    subjects,
    optionalCount: Math.max(0, config.optionalCount - fixedSavedOptionalsCount),
    ...(config.minCredits !== undefined ? { minCredits: config.minCredits } : {}),
    ...(config.maxCredits !== undefined ? { maxCredits: config.maxCredits } : {}),
    blocks: config.blocks.map((b) => ({ ...b })),
    ...(config.dayStart !== undefined ? { dayStart: config.dayStart } : {}),
    ...(config.dayEnd !== undefined ? { dayEnd: config.dayEnd } : {}),
    ...(exemptActivityIds.length > 0 ? { exemptActivityIds: [...exemptActivityIds] } : {}),
    asyncCounts: config.asyncCounts,
    excludedProfessors,
  };

  const rankingPrefs: RankingPrefs = {
    order: [...config.order],
    preferredProfessors,
    penalizedProfessors,
    asyncCounts: config.asyncCounts,
    gapToleranceMinutes: config.gapTolerance,
    ...(config.dayStart !== undefined ? { dayStart: config.dayStart } : {}),
    ...(exemptActivityIds.length > 0 ? { exemptActivityIds } : {}),
  };

  return {
    generatorInput,
    rankingPrefs,
    missingKeys,
  };
}
