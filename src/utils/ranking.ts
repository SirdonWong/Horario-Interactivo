import { Activity, DayOfWeek } from '../types';

export type RankingCriterion = 'entrada' | 'huecos' | 'dias_libres' | 'profesores';

export type GapTolerance = 15 | 30 | 60;

export interface RankingPreferences {
  order: RankingCriterion[];
  preferredProfessors: string[];
  penalizedProfessors: string[];
  asyncCounts: boolean;
  gapToleranceMinutes?: GapTolerance;
  dayStart?: number;
  exemptActivityIds?: string[];
}

export interface RankingInput extends RankingPreferences {
  schedules: Activity[][];
  maxOptions?: number;
}

export interface RankedOption {
  activities: Activity[];
  metrics: {
    gapMinutes: number;
    freeDays: number;
    professorScore: number;
    startDeviation?: number;
  };
}

export interface ScheduleRanker {
  add: (schedule: Activity[]) => void;
  result: () => RankedOption[];
}

export const DAY_TO_INDEX: Record<DayOfWeek, number> = {
  Lunes: 0,
  Martes: 1,
  Miércoles: 2,
  Jueves: 3,
  Viernes: 4,
  Sábado: 5,
  Domingo: 6,
};

const WORKWEEK_DAYS = 6; // Lunes a Sábado
export const TOTAL_DAYS = 7;

export interface ScoreComparable {
  originalIndex: number;
  startDeviation?: number;
  startDeviationBucket?: number;
  gapMinutes: number;
  gapBucket: number;
  freeDays: number;
  professorScore: number;
}

interface RankedEntry extends ScoreComparable {
  activities: Activity[];
  signature: string;
}

export interface MetricsBuffer {
  gapMinutes: number;
  freeDays: number;
  professorScore: number;
  startDeviation?: number;
}

export function normalizeProfessorSet(names: string[]): Set<string> {
  const set = new Set<string>();
  for (let i = 0; i < names.length; i++) {
    const normalized = names[i].trim().toLowerCase();
    if (normalized.length > 0) {
      set.add(normalized);
    }
  }
  return set;
}

export function computeScheduleMetricsInto(
  schedule: Activity[],
  preferredSet: Set<string>,
  penalizedSet: Set<string>,
  asyncCounts: boolean,
  dayStarts: number[][],
  dayEnds: number[][],
  out: MetricsBuffer,
  dayStart?: number,
  exemptSet?: Set<string> | null
): void {
  const hasDayStart = dayStart !== undefined;
  let touchedDaysMask = 0;
  let occupiedMonToSatMask = 0;
  let nonExemptDaysMask = 0;
  let professorScore = 0;
  const checkProf = preferredSet.size > 0 || penalizedSet.size > 0;

  for (let i = 0; i < schedule.length; i++) {
    const act = schedule[i];

    if (checkProf) {
      const prof = (act.profesor || '').trim().toLowerCase();
      if (prof.length > 0) {
        if (preferredSet.has(prof)) professorScore++;
        if (penalizedSet.has(prof)) professorScore--;
      }
    }

    const isNonExempt =
      hasDayStart &&
      !act.id.startsWith('manual:') &&
      (exemptSet === undefined || exemptSet === null || !exemptSet.has(act.id));

    const sessions = act.schedules;
    for (let j = 0; j < sessions.length; j++) {
      const s = sessions[j];
      if (!asyncCounts && s.isAsync === true) continue;

      const d = DAY_TO_INDEX[s.day];
      if (d === undefined) continue;

      const bit = 1 << d;
      if ((touchedDaysMask & bit) === 0) {
        touchedDaysMask |= bit;
        dayStarts[d].length = 0;
        dayEnds[d].length = 0;
      }

      if (d < WORKWEEK_DAYS) {
        occupiedMonToSatMask |= bit;
      }

      if (isNonExempt) {
        nonExemptDaysMask |= bit;
      }

      dayStarts[d].push(s.timeRange.start);
      dayEnds[d].push(s.timeRange.end);
    }
  }

  let occupiedCount = 0;
  for (let d = 0; d < WORKWEEK_DAYS; d++) {
    if ((occupiedMonToSatMask & (1 << d)) !== 0) {
      occupiedCount++;
    }
  }
  const freeDays = WORKWEEK_DAYS - occupiedCount;

  let gapMinutes = 0;
  let startDeviationSum = 0;
  let startDeviationDays = 0;
  if (touchedDaysMask !== 0) {
    for (let d = 0; d < TOTAL_DAYS; d++) {
      const bit = 1 << d;
      if ((touchedDaysMask & bit) === 0) continue;
      const starts = dayStarts[d];
      const len = starts.length;

      if (len > 1) {
        const ends = dayEnds[d];

        // Insertion sort por inicio ascendente, luego fin ascendente
        for (let i = 1; i < len; i++) {
          const curStart = starts[i];
          const curEnd = ends[i];
          let j = i - 1;
          while (j >= 0 && (starts[j] > curStart || (starts[j] === curStart && ends[j] > curEnd))) {
            starts[j + 1] = starts[j];
            ends[j + 1] = ends[j];
            j--;
          }
          starts[j + 1] = curStart;
          ends[j + 1] = curEnd;
        }

        // Unir intervalos traslapados o contiguos y sumar el tiempo libre entre ellos
        let mergedEnd = ends[0];
        for (let i = 1; i < len; i++) {
          const s = starts[i];
          const e = ends[i];
          if (s > mergedEnd) {
            gapMinutes += s - mergedEnd;
            mergedEnd = e;
          } else if (e > mergedEnd) {
            mergedEnd = e;
          }
        }
      }

      if (hasDayStart && (nonExemptDaysMask & bit) !== 0) {
        const dev = starts[0] - dayStart!;
        if (dev > 0) {
          startDeviationSum += dev;
        }
        startDeviationDays++;
      }
    }
  }

  const startDeviation =
    hasDayStart && startDeviationDays > 0 ? startDeviationSum / startDeviationDays : 0;

  out.gapMinutes = gapMinutes;
  out.freeDays = freeDays;
  out.professorScore = professorScore;
  out.startDeviation = startDeviation;
}

export function computeSignature(schedule: Activity[]): string {
  const entries: { d: number; s: number; e: number; subj: string }[] = [];

  for (let i = 0; i < schedule.length; i++) {
    const act = schedule[i];
    const subj = (act.asignatura || '').trim().toLowerCase();
    const sessions = act.schedules;
    // Sin horario también cuenta: dos opciones pueden diferir solo en esa materia
    if (sessions.length === 0) entries.push({ d: -1, s: 0, e: 0, subj });
    for (let j = 0; j < sessions.length; j++) {
      const ses = sessions[j];
      entries.push({
        d: DAY_TO_INDEX[ses.day],
        s: ses.timeRange.start,
        e: ses.timeRange.end,
        subj,
      });
    }
  }

  const len = entries.length;
  if (len === 0) return '';

  // Ordenar por (día, inicio, fin, asignatura) para ser independiente del orden de actividades
  entries.sort((a, b) => {
    if (a.d !== b.d) return a.d - b.d;
    if (a.s !== b.s) return a.s - b.s;
    if (a.e !== b.e) return a.e - b.e;
    if (a.subj < b.subj) return -1;
    if (a.subj > b.subj) return 1;
    return 0;
  });

  let sig = `${entries[0].d}:${entries[0].s}-${entries[0].e}:${entries[0].subj}`;
  for (let i = 1; i < len; i++) {
    const item = entries[i];
    sig += `|${item.d}:${item.s}-${item.e}:${item.subj}`;
  }
  return sig;
}

export function compareScores(
  a: ScoreComparable,
  b: ScoreComparable,
  order: RankingCriterion[]
): number {
  for (let i = 0; i < order.length; i++) {
    const criterion = order[i];
    let diff = 0;
    if (criterion === 'entrada') {
      diff = (a.startDeviationBucket ?? 0) - (b.startDeviationBucket ?? 0);
    } else if (criterion === 'huecos') {
      diff = a.gapBucket - b.gapBucket;
    } else if (criterion === 'dias_libres') {
      diff = b.freeDays - a.freeDays;
    } else if (criterion === 'profesores') {
      diff = b.professorScore - a.professorScore;
    }
    if (diff !== 0) return diff;
  }

  // Desempate final: startDeviation exacto, gapMinutes exacto, orden original
  const devA = a.startDeviation ?? 0;
  const devB = b.startDeviation ?? 0;
  if (devA !== devB) {
    return devA - devB;
  }
  if (a.gapMinutes !== b.gapMinutes) {
    return a.gapMinutes - b.gapMinutes;
  }
  return a.originalIndex - b.originalIndex;
}

export function createRanker(
  prefs: RankingPreferences,
  maxOptions = 5
): ScheduleRanker {
  const limit = maxOptions;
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

  const top: RankedEntry[] = [];
  const sigToEntry = new Map<string, RankedEntry>();
  let seenCount = 0;

  function insertSorted(entry: RankedEntry): void {
    let lo = 0;
    let hi = top.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (compareScores(entry, top[mid], order) < 0) {
        hi = mid;
      } else {
        lo = mid + 1;
      }
    }
    top.splice(lo, 0, entry);
  }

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

    // Rechazo rápido sin calcular firma ni copiar el arreglo cuando top está lleno
    if (top.length >= limit && compareScores(probe, top[limit - 1], order) > 0) {
      return;
    }

    const signature = computeSignature(schedule);
    const existing = sigToEntry.get(signature);

    if (existing !== undefined) {
      if (compareScores(probe, existing, order) > 0) {
        return;
      }
      const existingIdx = top.indexOf(existing);
      if (existingIdx !== -1) {
        top.splice(existingIdx, 1);
      }
    }

    const entry: RankedEntry = {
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

    insertSorted(entry);
    sigToEntry.set(signature, entry);

    if (top.length > limit) {
      const evicted = top.pop()!;
      sigToEntry.delete(evicted.signature);
    }
  }

  function result(): RankedOption[] {
    const out: RankedOption[] = new Array(top.length);
    for (let i = 0; i < top.length; i++) {
      const e = top[i];
      out[i] = {
        activities: [...e.activities],
        metrics: {
          gapMinutes: e.gapMinutes,
          freeDays: e.freeDays,
          professorScore: e.professorScore,
          ...(hasDayStart ? { startDeviation: e.startDeviation ?? 0 } : {}),
        },
      };
    }
    return out;
  }

  return { add, result };
}

export function rankSchedules(input: RankingInput): RankedOption[] {
  const ranker = createRanker(
    {
      order: input.order,
      preferredProfessors: input.preferredProfessors,
      penalizedProfessors: input.penalizedProfessors,
      asyncCounts: input.asyncCounts,
      gapToleranceMinutes: input.gapToleranceMinutes,
      dayStart: input.dayStart,
      exemptActivityIds: input.exemptActivityIds,
    },
    input.maxOptions ?? 5
  );

  for (let i = 0; i < input.schedules.length; i++) {
    ranker.add(input.schedules[i]);
  }

  return ranker.result();
}
