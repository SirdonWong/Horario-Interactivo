import { Activity } from '../types';
import {
  DAY_TO_INDEX,
  MetricsBuffer,
  RankedOption,
  RankingCriterion,
  RankingPreferences,
  ScoreComparable,
  TOTAL_DAYS,
  compareScores,
  computeScheduleMetricsInto,
  computeSignature,
  normalizeProfessorSet,
} from './ranking';

export type VarietyLevel = 1 | 2 | 3;

export interface DiverseRankerOptions {
  level: VarietyLevel;
  maxOptions?: number;
  maxSubjectDiff: number;
}

export interface DiverseRankerResult {
  options: RankedOption[];
  relaxed: boolean;
}

export interface DiverseScheduleRanker {
  add: (schedule: Activity[]) => void;
  result: () => DiverseRankerResult;
}

export const MAX_CANDIDATE_BUCKETS = 5000;

const MORNING_END_MINUTES = 12 * 60; // < 12:00 -> mañana
const AFTERNOON_END_MINUTES = 18 * 60; // 12:00..17:59 -> tarde; >= 18:00 -> noche
const SUBJECT_CACHE_LIMIT = 4096;
const SESSION_STRIDE = 4096;

const SESSION_PERCENT_BY_LEVEL: Record<VarietyLevel, number> = {
  1: 25,
  2: 50,
  3: 75,
};

const SESSION_RELAX_PERCENTS = [75, 50, 25] as const;

interface BucketEntry extends ScoreComparable {
  activities: Activity[];
  bucketKey: string;
  heapIndex: number;
}

interface FallbackEntry extends ScoreComparable {
  activities: Activity[];
  signature: string;
}

interface MaterializedCandidate {
  entry: ScoreComparable & { activities: Activity[] };
  signature: string | null;
  subjects: string[] | null;
  sessions: number[] | null;
}

type DiversityStage =
  | { kind: 'subjects'; minDiff: number }
  | { kind: 'sessions'; minPercent: number }
  | { kind: 'any' };

function computeDayPeriodMask(schedule: Activity[]): number {
  let mask = 0;
  for (let i = 0; i < schedule.length; i++) {
    const sessions = schedule[i].schedules;
    for (let j = 0; j < sessions.length; j++) {
      const s = sessions[j];
      const d = DAY_TO_INDEX[s.day];
      if (d === undefined) continue;

      const base = d * 3;
      const start = s.timeRange.start;
      const end = s.timeRange.end;

      if (start < MORNING_END_MINUTES) {
        mask |= 1 << base;
      }
      if (start < AFTERNOON_END_MINUTES && end > MORNING_END_MINUTES) {
        mask |= 1 << (base + 1);
      }
      if (end > AFTERNOON_END_MINUTES || start >= AFTERNOON_END_MINUTES) {
        mask |= 1 << (base + 2);
      }
    }
  }
  return mask;
}

function extractSortedUniqueSubjects(
  schedule: Activity[],
  normalizeSubject: (raw: string) => string
): string[] {
  const len = schedule.length;
  if (len === 0) return [];

  const arr: string[] = new Array(len);
  for (let i = 0; i < len; i++) {
    arr[i] = normalizeSubject(schedule[i].asignatura || '');
  }

  for (let i = 1; i < len; i++) {
    const cur = arr[i];
    let j = i - 1;
    while (j >= 0 && arr[j] > cur) {
      arr[j + 1] = arr[j];
      j--;
    }
    arr[j + 1] = cur;
  }

  let write = 1;
  for (let i = 1; i < len; i++) {
    if (arr[i] !== arr[write - 1]) {
      arr[write++] = arr[i];
    }
  }
  arr.length = write;
  return arr;
}

function extractSortedUniqueSessions(schedule: Activity[]): number[] {
  const arr: number[] = [];
  for (let i = 0; i < schedule.length; i++) {
    const sessions = schedule[i].schedules;
    for (let j = 0; j < sessions.length; j++) {
      const s = sessions[j];
      const d = DAY_TO_INDEX[s.day];
      if (d === undefined) continue;
      arr.push((d * SESSION_STRIDE + s.timeRange.start) * SESSION_STRIDE + s.timeRange.end);
    }
  }

  const len = arr.length;
  if (len <= 1) return arr;

  arr.sort((a, b) => a - b);

  let write = 1;
  for (let i = 1; i < len; i++) {
    if (arr[i] !== arr[write - 1]) {
      arr[write++] = arr[i];
    }
  }
  arr.length = write;
  return arr;
}

function countCommonStrings(a: string[], b: string[]): number {
  let i = 0;
  let j = 0;
  let common = 0;
  while (i < a.length && j < b.length) {
    const sa = a[i];
    const sb = b[j];
    if (sa === sb) {
      common++;
      i++;
      j++;
    } else if (sa < sb) {
      i++;
    } else {
      j++;
    }
  }
  return common;
}

function subjectDifference(a: string[], b: string[]): number {
  const maxLen = a.length >= b.length ? a.length : b.length;
  return maxLen - countCommonStrings(a, b);
}

function countCommonNumbers(a: number[], b: number[]): number {
  let i = 0;
  let j = 0;
  let common = 0;
  while (i < a.length && j < b.length) {
    const na = a[i];
    const nb = b[j];
    if (na === nb) {
      common++;
      i++;
      j++;
    } else if (na < nb) {
      i++;
    } else {
      j++;
    }
  }
  return common;
}

function meetsSessionDiffPercent(a: number[], b: number[], minPercent: number): boolean {
  const maxLen = a.length >= b.length ? a.length : b.length;
  if (maxLen === 0) return false;
  const diffCount = maxLen - countCommonNumbers(a, b);
  return diffCount * 100 >= minPercent * maxLen;
}

function buildStages(
  level: VarietyLevel,
  maxSubjectDiff: number
): { strict: DiversityStage; relax: DiversityStage[] } {
  const requiredSubjects = Math.min(level, maxSubjectDiff);
  const levelSessionPercent = SESSION_PERCENT_BY_LEVEL[level];

  if (requiredSubjects > 0) {
    const relax: DiversityStage[] = [];
    for (let d = requiredSubjects - 1; d >= 1; d--) {
      relax.push({ kind: 'subjects', minDiff: d });
    }
    for (let i = 0; i < SESSION_RELAX_PERCENTS.length; i++) {
      const pct = SESSION_RELAX_PERCENTS[i];
      if (pct <= levelSessionPercent) {
        relax.push({ kind: 'sessions', minPercent: pct });
      }
    }
    relax.push({ kind: 'any' });
    return {
      strict: { kind: 'subjects', minDiff: requiredSubjects },
      relax,
    };
  }

  const relax: DiversityStage[] = [];
  for (let i = 0; i < SESSION_RELAX_PERCENTS.length; i++) {
    const pct = SESSION_RELAX_PERCENTS[i];
    if (pct < levelSessionPercent) {
      relax.push({ kind: 'sessions', minPercent: pct });
    }
  }
  relax.push({ kind: 'any' });
  return {
    strict: { kind: 'sessions', minPercent: levelSessionPercent },
    relax,
  };
}

export function createDiverseRanker(
  prefs: RankingPreferences,
  options: DiverseRankerOptions
): DiverseScheduleRanker {
  const limit = options.maxOptions ?? 5;
  const level: VarietyLevel = options.level;
  const safeMaxSubjectDiff = Math.max(0, Math.floor(options.maxSubjectDiff));

  const gapToleranceMinutes = prefs.gapToleranceMinutes ?? 60;
  const preferredSet = normalizeProfessorSet(prefs.preferredProfessors);
  const penalizedSet = normalizeProfessorSet(prefs.penalizedProfessors);
  const order: RankingCriterion[] = [...prefs.order];
  const asyncCounts = prefs.asyncCounts;
  const dayStart = prefs.dayStart;
  const hasDayStart = dayStart !== undefined;
  const exemptSet =
    hasDayStart && prefs.exemptActivityIds && prefs.exemptActivityIds.length > 0
      ? new Set(prefs.exemptActivityIds)
      : null;

  const dayStarts: number[][] = Array.from({ length: TOTAL_DAYS }, () => []);
  const dayEnds: number[][] = Array.from({ length: TOTAL_DAYS }, () => []);
  const metricsBuf: MetricsBuffer = {
    gapMinutes: 0,
    freeDays: 0,
    professorScore: 0,
    startDeviation: 0,
  };
  const probe: ScoreComparable = {
    originalIndex: 0,
    startDeviation: 0,
    startDeviationBucket: 0,
    gapMinutes: 0,
    gapBucket: 0,
    freeDays: 0,
    professorScore: 0,
  };

  // Caché acotada para normalización de asignaturas en el hot path
  const rawSubjectCache = new Map<string, string>();
  const subjectScratch: string[] = [];

  function normalizeSubject(raw: string): string {
    let norm = rawSubjectCache.get(raw);
    if (norm === undefined) {
      norm = raw.trim().toLowerCase();
      if (rawSubjectCache.size < SUBJECT_CACHE_LIMIT) {
        rawSubjectCache.set(raw, norm);
      }
    }
    return norm;
  }

  function computeBucketKey(schedule: Activity[]): string {
    const periodMask = computeDayPeriodMask(schedule);
    const len = schedule.length;
    if (len === 0) return `${periodMask}|`;

    subjectScratch.length = len;
    for (let i = 0; i < len; i++) {
      subjectScratch[i] = normalizeSubject(schedule[i].asignatura || '');
    }

    // Insertion sort sobre el arreglo reutilizable (pocas materias por horario)
    for (let i = 1; i < len; i++) {
      const cur = subjectScratch[i];
      let j = i - 1;
      while (j >= 0 && subjectScratch[j] > cur) {
        subjectScratch[j + 1] = subjectScratch[j];
        j--;
      }
      subjectScratch[j + 1] = cur;
    }

    let key = `${periodMask}|${subjectScratch[0]}`;
    let prev = subjectScratch[0];
    for (let i = 1; i < len; i++) {
      const cur = subjectScratch[i];
      if (cur !== prev) {
        key += `\x1f${cur}`;
        prev = cur;
      }
    }
    return key;
  }

  // Max-heap por peor puntuación (heap[0] es siempre el peor bucket retenido)
  const buckets = new Map<string, BucketEntry>();
  const heap: BucketEntry[] = [];

  function swapHeap(i: number, j: number): void {
    const tmp = heap[i];
    heap[i] = heap[j];
    heap[j] = tmp;
    heap[i].heapIndex = i;
    heap[j].heapIndex = j;
  }

  function siftUp(idx: number): void {
    while (idx > 0) {
      const parent = (idx - 1) >>> 1;
      if (compareScores(heap[idx], heap[parent], order) > 0) {
        swapHeap(idx, parent);
        idx = parent;
      } else {
        break;
      }
    }
  }

  function siftDown(idx: number): void {
    const len = heap.length;
    while (true) {
      const left = (idx << 1) + 1;
      if (left >= len) break;
      const right = left + 1;
      let worst = left;
      if (right < len && compareScores(heap[right], heap[left], order) > 0) {
        worst = right;
      }
      if (compareScores(heap[worst], heap[idx], order) > 0) {
        swapHeap(idx, worst);
        idx = worst;
      } else {
        break;
      }
    }
  }

  // Respaldo acotado (máx. maxOptions) por firma única para no perder distribuciones
  // distintas cuando todos los horarios caen en muy pocos buckets de franja/materias
  const fallbackTop: FallbackEntry[] = [];
  const fallbackSigToEntry = new Map<string, FallbackEntry>();

  function updateFallbackTop(schedule: Activity[]): void {
    const signature = computeSignature(schedule);
    const existing = fallbackSigToEntry.get(signature);

    if (existing !== undefined) {
      if (compareScores(probe, existing, order) > 0) {
        return;
      }
      const existingIdx = fallbackTop.indexOf(existing);
      if (existingIdx !== -1) {
        fallbackTop.splice(existingIdx, 1);
      }
    }

    const entry: FallbackEntry = {
      originalIndex: probe.originalIndex,
      activities: [...schedule],
      startDeviation: probe.startDeviation,
      startDeviationBucket: probe.startDeviationBucket,
      gapMinutes: probe.gapMinutes,
      gapBucket: probe.gapBucket,
      freeDays: probe.freeDays,
      professorScore: probe.professorScore,
      signature,
    };

    let lo = 0;
    let hi = fallbackTop.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (compareScores(entry, fallbackTop[mid], order) < 0) {
        hi = mid;
      } else {
        lo = mid + 1;
      }
    }
    fallbackTop.splice(lo, 0, entry);
    fallbackSigToEntry.set(signature, entry);

    if (fallbackTop.length > limit) {
      const evicted = fallbackTop.pop()!;
      fallbackSigToEntry.delete(evicted.signature);
    }
  }

  let seenCount = 0;

  function add(schedule: Activity[]): void {
    if (limit <= 0) return;

    const originalIndex = seenCount++;

    computeScheduleMetricsInto(
      schedule,
      preferredSet,
      penalizedSet,
      asyncCounts,
      dayStarts,
      dayEnds,
      metricsBuf,
      dayStart,
      exemptSet
    );

    probe.originalIndex = originalIndex;
    probe.startDeviation = metricsBuf.startDeviation ?? 0;
    probe.startDeviationBucket = hasDayStart
      ? Math.floor(probe.startDeviation / gapToleranceMinutes)
      : 0;
    probe.gapMinutes = metricsBuf.gapMinutes;
    probe.gapBucket = Math.floor(metricsBuf.gapMinutes / gapToleranceMinutes);
    probe.freeDays = metricsBuf.freeDays;
    probe.professorScore = metricsBuf.professorScore;

    if (
      fallbackTop.length < limit ||
      compareScores(probe, fallbackTop[limit - 1], order) <= 0
    ) {
      updateFallbackTop(schedule);
    }

    // Rechazo O(1) sin calcular bucketKey cuando el pool está lleno y probe es peor que el peor retenido
    if (
      heap.length >= MAX_CANDIDATE_BUCKETS &&
      compareScores(probe, heap[0], order) > 0
    ) {
      return;
    }

    const bucketKey = computeBucketKey(schedule);
    const existing = buckets.get(bucketKey);

    if (existing !== undefined) {
      if (compareScores(probe, existing, order) > 0) {
        return;
      }
      existing.originalIndex = probe.originalIndex;
      existing.activities = [...schedule];
      existing.startDeviation = probe.startDeviation;
      existing.startDeviationBucket = probe.startDeviationBucket;
      existing.gapMinutes = probe.gapMinutes;
      existing.gapBucket = probe.gapBucket;
      existing.freeDays = probe.freeDays;
      existing.professorScore = probe.professorScore;
      // Al mejorar puntuación, el nodo solo puede bajar en el max-heap
      siftDown(existing.heapIndex);
      return;
    }

    if (heap.length < MAX_CANDIDATE_BUCKETS) {
      const entry: BucketEntry = {
        originalIndex: probe.originalIndex,
        activities: [...schedule],
        startDeviation: probe.startDeviation,
        startDeviationBucket: probe.startDeviationBucket,
        gapMinutes: probe.gapMinutes,
        gapBucket: probe.gapBucket,
        freeDays: probe.freeDays,
        professorScore: probe.professorScore,
        bucketKey,
        heapIndex: heap.length,
      };
      heap.push(entry);
      buckets.set(bucketKey, entry);
      siftUp(entry.heapIndex);
      return;
    }

    // Pool lleno y probe mejora al peor bucket (heap[0]): reemplazar raíz y reordenar
    const worst = heap[0];
    buckets.delete(worst.bucketKey);

    const entry: BucketEntry = {
      originalIndex: probe.originalIndex,
      activities: [...schedule],
      startDeviation: probe.startDeviation,
      startDeviationBucket: probe.startDeviationBucket,
      gapMinutes: probe.gapMinutes,
      gapBucket: probe.gapBucket,
      freeDays: probe.freeDays,
      professorScore: probe.professorScore,
      bucketKey,
      heapIndex: 0,
    };
    heap[0] = entry;
    buckets.set(bucketKey, entry);
    siftDown(0);
  }

  function getSignature(cand: MaterializedCandidate): string {
    if (cand.signature === null) {
      cand.signature = computeSignature(cand.entry.activities);
    }
    return cand.signature;
  }

  function getSubjects(cand: MaterializedCandidate): string[] {
    if (cand.subjects === null) {
      cand.subjects = extractSortedUniqueSubjects(cand.entry.activities, normalizeSubject);
    }
    return cand.subjects;
  }

  function getSessions(cand: MaterializedCandidate): number[] {
    if (cand.sessions === null) {
      cand.sessions = extractSortedUniqueSessions(cand.entry.activities);
    }
    return cand.sessions;
  }

  function satisfiesStage(
    cand: MaterializedCandidate,
    chosen: MaterializedCandidate[],
    stage: DiversityStage
  ): boolean {
    if (stage.kind === 'any') return true;

    if (stage.kind === 'subjects') {
      const candSubjects = getSubjects(cand);
      for (let i = 0; i < chosen.length; i++) {
        if (subjectDifference(candSubjects, getSubjects(chosen[i])) < stage.minDiff) {
          return false;
        }
      }
      return true;
    }

    const candSessions = getSessions(cand);
    for (let i = 0; i < chosen.length; i++) {
      if (!meetsSessionDiffPercent(candSessions, getSessions(chosen[i]), stage.minPercent)) {
        return false;
      }
    }
    return true;
  }

  function selectFromPool(
    pool: MaterializedCandidate[],
    usedFlags: Uint8Array,
    selected: MaterializedCandidate[],
    selectedSignatures: Set<string>,
    stage: DiversityStage
  ): number {
    let added = 0;
    for (let i = 0; i < pool.length && selected.length < limit; i++) {
      if (usedFlags[i] === 1) continue;
      const cand = pool[i];
      const sig = getSignature(cand);
      if (selectedSignatures.has(sig)) {
        usedFlags[i] = 1;
        continue;
      }
      if (!satisfiesStage(cand, selected, stage)) continue;

      usedFlags[i] = 1;
      selectedSignatures.add(sig);
      selected.push(cand);
      added++;
    }
    return added;
  }

  function result(): DiverseRankerResult {
    if (limit <= 0 || heap.length === 0) {
      return { options: [], relaxed: false };
    }

    const sortedEntries = heap.slice().sort((a, b) => compareScores(a, b, order));
    const pool: MaterializedCandidate[] = new Array(sortedEntries.length);
    for (let i = 0; i < sortedEntries.length; i++) {
      pool[i] = {
        entry: sortedEntries[i],
        signature: null,
        subjects: null,
        sessions: null,
      };
    }

    const used = new Uint8Array(pool.length);
    const selected: MaterializedCandidate[] = [];
    const selectedSignatures = new Set<string>();

    // Opción 1 = siempre la mejor
    const best = pool[0];
    used[0] = 1;
    selectedSignatures.add(getSignature(best));
    selected.push(best);

    const { strict, relax } = buildStages(level, safeMaxSubjectDiff);
    let relaxed = false;

    if (selected.length < limit) {
      selectFromPool(pool, used, selected, selectedSignatures, strict);
    }

    // Relajación progresiva sobre el pool principal si faltan opciones
    for (let s = 0; s < relax.length && selected.length < limit; s++) {
      const added = selectFromPool(pool, used, selected, selectedSignatures, relax[s]);
      if (added > 0) {
        relaxed = true;
      }
    }

    // Si aún faltan opciones tras agotar todos los buckets, completar desde el respaldo
    // de distribuciones únicas (primero con diferencia de sesiones, luego cualquier distribución)
    if (selected.length < limit && fallbackTop.length > 0) {
      const fbPool: MaterializedCandidate[] = new Array(fallbackTop.length);
      for (let i = 0; i < fallbackTop.length; i++) {
        fbPool[i] = {
          entry: fallbackTop[i],
          signature: fallbackTop[i].signature,
          subjects: null,
          sessions: null,
        };
      }
      const fbUsed = new Uint8Array(fbPool.length);
      const fbStages: DiversityStage[] = [];
      const levelSessionPercent = SESSION_PERCENT_BY_LEVEL[level];
      for (let i = 0; i < SESSION_RELAX_PERCENTS.length; i++) {
        const pct = SESSION_RELAX_PERCENTS[i];
        if (pct <= levelSessionPercent) {
          fbStages.push({ kind: 'sessions', minPercent: pct });
        }
      }
      fbStages.push({ kind: 'any' });

      for (let s = 0; s < fbStages.length && selected.length < limit; s++) {
        const stage = fbStages[s];
        const added = selectFromPool(fbPool, fbUsed, selected, selectedSignatures, stage);
        const matchesStrict =
          strict.kind === 'sessions' &&
          stage.kind === 'sessions' &&
          stage.minPercent === strict.minPercent;
        if (added > 0 && !matchesStrict) {
          relaxed = true;
        }
      }
    }

    const optionsOut: RankedOption[] = new Array(selected.length);
    for (let i = 0; i < selected.length; i++) {
      const e = selected[i].entry;
      optionsOut[i] = {
        activities: [...e.activities],
        metrics: {
          gapMinutes: e.gapMinutes,
          freeDays: e.freeDays,
          professorScore: e.professorScore,
          ...(hasDayStart ? { startDeviation: e.startDeviation ?? 0 } : {}),
        },
      };
    }

    return {
      options: optionsOut,
      relaxed,
    };
  }

  return { add, result };
}
