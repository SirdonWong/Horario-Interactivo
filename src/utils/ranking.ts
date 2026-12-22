import { Activity, DayOfWeek } from '../types';

export type RankingCriterion = 'huecos' | 'dias_libres' | 'profesores';

export type GapTolerance = 15 | 30 | 60;

export interface RankingInput {
  schedules: Activity[][];
  order: RankingCriterion[];
  preferredProfessors: string[];
  penalizedProfessors: string[];
  asyncCounts: boolean;
  gapToleranceMinutes?: GapTolerance;
  maxOptions?: number;
}

export interface RankedOption {
  activities: Activity[];
  metrics: {
    gapMinutes: number;
    freeDays: number;
    professorScore: number;
  };
}

const DAY_TO_INDEX: Record<DayOfWeek, number> = {
  Lunes: 0,
  Martes: 1,
  Miércoles: 2,
  Jueves: 3,
  Viernes: 4,
  Sábado: 5,
  Domingo: 6,
};

const WORKWEEK_DAYS = 6; // Lunes a Sábado
const TOTAL_DAYS = 7;

interface ScoredEntry {
  originalIndex: number;
  schedule: Activity[];
  gapMinutes: number;
  gapBucket: number;
  freeDays: number;
  professorScore: number;
}

function normalizeProfessorSet(names: string[]): Set<string> {
  const set = new Set<string>();
  for (let i = 0; i < names.length; i++) {
    const normalized = names[i].trim().toLowerCase();
    if (normalized.length > 0) {
      set.add(normalized);
    }
  }
  return set;
}

function computeScheduleMetrics(
  schedule: Activity[],
  preferredSet: Set<string>,
  penalizedSet: Set<string>,
  asyncCounts: boolean,
  dayStarts: number[][],
  dayEnds: number[][]
): { gapMinutes: number; freeDays: number; professorScore: number } {
  for (let d = 0; d < TOTAL_DAYS; d++) {
    dayStarts[d].length = 0;
    dayEnds[d].length = 0;
  }

  let occupiedMonToSatMask = 0;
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

    const sessions = act.schedules;
    for (let j = 0; j < sessions.length; j++) {
      const s = sessions[j];
      if (!asyncCounts && s.isAsync === true) continue;

      const d = DAY_TO_INDEX[s.day];
      if (d === undefined) continue;

      if (d < WORKWEEK_DAYS) {
        occupiedMonToSatMask |= 1 << d;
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
  for (let d = 0; d < TOTAL_DAYS; d++) {
    const starts = dayStarts[d];
    const len = starts.length;
    if (len <= 1) continue;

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

  return { gapMinutes, freeDays, professorScore };
}

function computeSignature(schedule: Activity[]): string {
  const entries: { d: number; s: number; e: number; subj: string }[] = [];

  for (let i = 0; i < schedule.length; i++) {
    const act = schedule[i];
    const subj = (act.asignatura || '').trim().toLowerCase();
    const sessions = act.schedules;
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

export function rankSchedules(input: RankingInput): RankedOption[] {
  const maxOptions = input.maxOptions ?? 5;
  if (input.schedules.length === 0 || maxOptions <= 0) {
    return [];
  }

  const gapToleranceMinutes = input.gapToleranceMinutes ?? 60;
  const preferredSet = normalizeProfessorSet(input.preferredProfessors);
  const penalizedSet = normalizeProfessorSet(input.penalizedProfessors);
  const order = input.order;

  const dayStarts: number[][] = Array.from({ length: TOTAL_DAYS }, () => []);
  const dayEnds: number[][] = Array.from({ length: TOTAL_DAYS }, () => []);

  const scored: ScoredEntry[] = new Array(input.schedules.length);

  for (let i = 0; i < input.schedules.length; i++) {
    const schedule = input.schedules[i];
    const { gapMinutes, freeDays, professorScore } = computeScheduleMetrics(
      schedule,
      preferredSet,
      penalizedSet,
      input.asyncCounts,
      dayStarts,
      dayEnds
    );

    scored[i] = {
      originalIndex: i,
      schedule,
      gapMinutes,
      gapBucket: Math.floor(gapMinutes / gapToleranceMinutes),
      freeDays,
      professorScore,
    };
  }

  scored.sort((a, b) => {
    for (let i = 0; i < order.length; i++) {
      const criterion = order[i];
      let diff = 0;
      if (criterion === 'huecos') {
        diff = a.gapBucket - b.gapBucket;
      } else if (criterion === 'dias_libres') {
        diff = b.freeDays - a.freeDays;
      } else if (criterion === 'profesores') {
        diff = b.professorScore - a.professorScore;
      }
      if (diff !== 0) return diff;
    }

    // Desempate: menor gapMinutes exacto; después, orden original
    if (a.gapMinutes !== b.gapMinutes) {
      return a.gapMinutes - b.gapMinutes;
    }
    return a.originalIndex - b.originalIndex;
  });

  const seenSignatures = new Set<string>();
  const results: RankedOption[] = [];

  for (let i = 0; i < scored.length; i++) {
    const entry = scored[i];
    const sig = computeSignature(entry.schedule);
    if (seenSignatures.has(sig)) continue;

    seenSignatures.add(sig);
    results.push({
      activities: [...entry.schedule],
      metrics: {
        gapMinutes: entry.gapMinutes,
        freeDays: entry.freeDays,
        professorScore: entry.professorScore,
      },
    });

    if (results.length >= maxOptions) {
      break;
    }
  }

  return results;
}
