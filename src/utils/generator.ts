import { Activity, DayOfWeek } from '../types';
import { activitiesConflict, checkOverlap } from './time';

export const MAX_RESULTS = 50_000;
export const MAX_NODES = 5_000_000;
export const MAX_TIME_MS = 5_000;

export type SubjectTag = 'fijo' | 'obligatoria' | 'opcional';

export interface GeneratorSubject {
  key: string;
  tag: SubjectTag;
  candidates: Activity[];
}

export interface TimeBlock {
  day: DayOfWeek;
  start: number; // minutos desde la medianoche; día completo = 0 a 1440
  end: number;
}

export interface GeneratorInput {
  subjects: GeneratorSubject[];
  optionalCount: number;
  minCredits?: number;
  maxCredits?: number;
  blocks: TimeBlock[];
  dayStart?: number;
  dayEnd?: number;
  exemptActivityIds?: string[];
  asyncCounts: boolean;
  excludedProfessors: string[];
  maxTimeMs?: number;
}

export interface Diagnostic {
  type: 'sin_grupos' | 'par_incompatible' | 'opcionales_insuficientes' | 'creditos' | 'combinacion';
  subjects: string[];
}

export interface GeneratorResult {
  schedules: Activity[][];
  truncated: boolean;
  diagnostics: Diagnostic[];
}

interface InternalCandidate {
  id: number;
  activity: Activity;
  credits: number;
}

interface InternalSubject {
  origIdx: number;
  key: string;
  tag: SubjectTag;
  candidates: InternalCandidate[];
  minCredits: number;
  maxCredits: number;
}

function getActivityCredits(activity: Activity): number {
  const match = (activity.creditos || '').match(/\d+/);
  return match ? parseInt(match[0], 10) : 0;
}

function violatesBlocks(activity: Activity, blocks: TimeBlock[], asyncCounts: boolean): boolean {
  if (blocks.length === 0) return false;
  for (const s of activity.schedules) {
    if (!asyncCounts && s.isAsync === true) continue;
    for (const block of blocks) {
      if (block.start >= block.end) continue;
      if (s.day !== block.day) continue;
      if (checkOverlap(s.timeRange, { start: block.start, end: block.end, originalText: '' })) {
        return true;
      }
    }
  }
  return false;
}

function violatesDayBounds(
  activity: Activity,
  dayStart: number | undefined,
  dayEnd: number | undefined,
  asyncCounts: boolean
): boolean {
  if (dayStart === undefined && dayEnd === undefined) return false;
  for (const s of activity.schedules) {
    if (!asyncCounts && s.isAsync === true) continue;
    if (dayStart !== undefined && s.timeRange.start < dayStart) return true;
    if (dayEnd !== undefined && s.timeRange.end > dayEnd) return true;
  }
  return false;
}

function createConflictChecker(allCandidates: Activity[]) {
  const count = allCandidates.length;
  const cache = count <= 2000 ? new Uint8Array(count * count) : null;

  return function hasConflictBetween(idA: number, idB: number): boolean {
    if (cache) {
      const idx = idA * count + idB;
      const cached = cache[idx];
      if (cached !== 0) return cached === 2;
      const conflict = activitiesConflict(allCandidates[idA], allCandidates[idB]);
      const val = conflict ? 2 : 1;
      cache[idx] = val;
      cache[idB * count + idA] = val;
      return conflict;
    }
    return activitiesConflict(allCandidates[idA], allCandidates[idB]);
  };
}

function computeOptionalCreditBounds(
  optionals: InternalSubject[],
  optionalCount: number
): { optSuffixMin: number[][]; optSuffixMax: number[][] } {
  const m = optionals.length;
  const k = Math.max(0, optionalCount);
  const optSuffixMin: number[][] = Array.from({ length: m + 1 }, () =>
    new Array<number>(k + 1).fill(Infinity)
  );
  const optSuffixMax: number[][] = Array.from({ length: m + 1 }, () =>
    new Array<number>(k + 1).fill(-Infinity)
  );

  for (let i = 0; i <= m; i++) {
    optSuffixMin[i][0] = 0;
    optSuffixMax[i][0] = 0;
  }

  for (let i = m - 1; i >= 0; i--) {
    const subj = optionals[i];
    for (let r = 1; r <= k; r++) {
      const skipMin = optSuffixMin[i + 1][r];
      const takeMin =
        optSuffixMin[i + 1][r - 1] === Infinity
          ? Infinity
          : subj.minCredits + optSuffixMin[i + 1][r - 1];
      optSuffixMin[i][r] = Math.min(skipMin, takeMin);

      const skipMax = optSuffixMax[i + 1][r];
      const takeMax =
        optSuffixMax[i + 1][r - 1] === -Infinity
          ? -Infinity
          : subj.maxCredits + optSuffixMax[i + 1][r - 1];
      optSuffixMax[i][r] = Math.max(skipMax, takeMax);
    }
  }

  return { optSuffixMin, optSuffixMax };
}

interface SearchOptions {
  required: InternalSubject[];
  optionals: InternalSubject[];
  optionalCount: number;
  totalSubjectSlots: number;
  hasConflict: (idA: number, idB: number) => boolean;
  optSuffixMin: number[][];
  optSuffixMax: number[][];
  reqSuffixMin: number[];
  reqSuffixMax: number[];
  minCredits?: number;
  maxCredits?: number;
  useCredits: boolean;
  maxResults: number;
  maxNodes: number;
  deadline: number;
  onSchedule?: (schedule: Activity[]) => void;
}

interface SearchOutcome {
  schedules: Activity[][];
  foundCount: number;
  truncated: boolean;
  creditPruned: boolean;
}

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function runBacktrackingSearch(opts: SearchOptions): SearchOutcome {
  const {
    required,
    optionals,
    optionalCount,
    totalSubjectSlots,
    hasConflict,
    optSuffixMin,
    optSuffixMax,
    reqSuffixMin,
    reqSuffixMax,
    minCredits,
    maxCredits,
    useCredits,
    maxResults,
    maxNodes,
    deadline,
    onSchedule,
  } = opts;

  const schedules: Activity[][] = [];
  const chosenCandIds: number[] = [];
  const slotByOrigIdx: (Activity | undefined)[] = new Array(totalSubjectSlots).fill(undefined);

  let nodes = 0;
  let foundCount = 0;
  let truncated = false;
  let creditPruned = false;

  if (nowMs() >= deadline) {
    return { schedules, foundCount, truncated: true, creditPruned };
  }

  function searchOptional(optIdx: number, remaining: number, currentCredits: number): void {
    if (truncated) return;

    if (remaining === 0) {
      if (useCredits) {
        if (
          (minCredits !== undefined && currentCredits < minCredits) ||
          (maxCredits !== undefined && currentCredits > maxCredits)
        ) {
          creditPruned = true;
          return;
        }
      }

      const schedule: Activity[] = [];
      for (let i = 0; i < slotByOrigIdx.length; i++) {
        const act = slotByOrigIdx[i];
        if (act !== undefined) schedule.push(act);
      }
      foundCount++;
      if (onSchedule) {
        onSchedule(schedule);
        if ((foundCount & 255) === 0 && nowMs() >= deadline) {
          truncated = true;
        }
      } else {
        schedules.push(schedule);
        if (foundCount >= maxResults) {
          truncated = true;
        }
      }
      return;
    }

    if (optionals.length - optIdx < remaining) return;

    if (useCredits) {
      if (maxCredits !== undefined && currentCredits + optSuffixMin[optIdx][remaining] > maxCredits) {
        creditPruned = true;
        return;
      }
      if (minCredits !== undefined && currentCredits + optSuffixMax[optIdx][remaining] < minCredits) {
        creditPruned = true;
        return;
      }
    }

    const subject = optionals[optIdx];
    const remAfterTakeMin = optSuffixMin[optIdx + 1][remaining - 1];
    const remAfterTakeMax = optSuffixMax[optIdx + 1][remaining - 1];

    // Rama 1: incluir esta materia opcional
    for (let i = 0; i < subject.candidates.length; i++) {
      if (truncated) return;
      nodes++;
      if (nodes >= maxNodes || ((nodes & 1023) === 0 && nowMs() >= deadline)) {
        truncated = true;
        return;
      }

      const cand = subject.candidates[i];

      let conflict = false;
      for (let j = 0; j < chosenCandIds.length; j++) {
        if (hasConflict(cand.id, chosenCandIds[j])) {
          conflict = true;
          break;
        }
      }
      if (conflict) continue;

      const nextCredits = currentCredits + cand.credits;

      if (useCredits) {
        if (maxCredits !== undefined && nextCredits + remAfterTakeMin > maxCredits) {
          creditPruned = true;
          continue;
        }
        if (minCredits !== undefined && nextCredits + remAfterTakeMax < minCredits) {
          creditPruned = true;
          continue;
        }
      }

      chosenCandIds.push(cand.id);
      slotByOrigIdx[subject.origIdx] = cand.activity;

      searchOptional(optIdx + 1, remaining - 1, nextCredits);

      chosenCandIds.pop();
      slotByOrigIdx[subject.origIdx] = undefined;
    }

    // Rama 2: omitir esta materia opcional
    if (!truncated && optionals.length - (optIdx + 1) >= remaining) {
      nodes++;
      if (nodes >= maxNodes || ((nodes & 1023) === 0 && nowMs() >= deadline)) {
        truncated = true;
        return;
      }
      searchOptional(optIdx + 1, remaining, currentCredits);
    }
  }

  function searchRequired(reqIdx: number, currentCredits: number): void {
    if (truncated) return;

    if (reqIdx === required.length) {
      searchOptional(0, optionalCount, currentCredits);
      return;
    }

    const subject = required[reqIdx];
    const remMin = reqSuffixMin[reqIdx + 1];
    const remMax = reqSuffixMax[reqIdx + 1];

    for (let i = 0; i < subject.candidates.length; i++) {
      if (truncated) return;
      nodes++;
      if (nodes >= maxNodes || ((nodes & 1023) === 0 && nowMs() >= deadline)) {
        truncated = true;
        return;
      }

      const cand = subject.candidates[i];

      let conflict = false;
      for (let j = 0; j < chosenCandIds.length; j++) {
        if (hasConflict(cand.id, chosenCandIds[j])) {
          conflict = true;
          break;
        }
      }
      if (conflict) continue;

      const nextCredits = currentCredits + cand.credits;

      if (useCredits) {
        if (maxCredits !== undefined && nextCredits + remMin > maxCredits) {
          creditPruned = true;
          continue;
        }
        if (minCredits !== undefined && nextCredits + remMax < minCredits) {
          creditPruned = true;
          continue;
        }
      }

      chosenCandIds.push(cand.id);
      slotByOrigIdx[subject.origIdx] = cand.activity;

      searchRequired(reqIdx + 1, nextCredits);

      chosenCandIds.pop();
      slotByOrigIdx[subject.origIdx] = undefined;
    }
  }

  searchRequired(0, 0);

  return { schedules, foundCount, truncated, creditPruned };
}

export function generateSchedules(
  input: GeneratorInput,
  onSchedule?: (schedule: Activity[]) => void
): GeneratorResult {
  const maxTimeMs = input.maxTimeMs ?? MAX_TIME_MS;
  const deadline = nowMs() + maxTimeMs;
  const excludedProfSet = new Set(
    input.excludedProfessors
      .map(p => p.trim().toLowerCase())
      .filter(p => p.length > 0)
  );
  const exemptActivityIdSet =
    input.exemptActivityIds && input.exemptActivityIds.length > 0
      ? new Set(input.exemptActivityIds)
      : null;
  const hasDayBounds = input.dayStart !== undefined || input.dayEnd !== undefined;

  const allCandidates: Activity[] = [];
  const requiredRaw: InternalSubject[] = [];
  const optionalRaw: InternalSubject[] = [];

  for (let origIdx = 0; origIdx < input.subjects.length; origIdx++) {
    const subj = input.subjects[origIdx];
    const isSubjectExempt = subj.tag === 'fijo';
    const viableCandidates: InternalCandidate[] = [];
    let minC = Infinity;
    let maxC = -Infinity;

    for (const act of subj.candidates) {
      if (violatesBlocks(act, input.blocks, input.asyncCounts)) continue;

      if (
        hasDayBounds &&
        !isSubjectExempt &&
        !act.id.startsWith('manual:') &&
        (exemptActivityIdSet === null || !exemptActivityIdSet.has(act.id)) &&
        violatesDayBounds(act, input.dayStart, input.dayEnd, input.asyncCounts)
      ) {
        continue;
      }

      if (subj.tag !== 'fijo' && excludedProfSet.size > 0) {
        const prof = (act.profesor || '').trim().toLowerCase();
        if (prof && excludedProfSet.has(prof)) continue;
      }

      const id = allCandidates.length;
      allCandidates.push(act);
      const credits = getActivityCredits(act);
      if (credits < minC) minC = credits;
      if (credits > maxC) maxC = credits;

      viableCandidates.push({ id, activity: act, credits });
    }

    const internal: InternalSubject = {
      origIdx,
      key: subj.key,
      tag: subj.tag,
      candidates: viableCandidates,
      minCredits: viableCandidates.length > 0 ? minC : 0,
      maxCredits: viableCandidates.length > 0 ? maxC : 0,
    };

    if (subj.tag === 'opcional') {
      optionalRaw.push(internal);
    } else {
      requiredRaw.push(internal);
    }
  }

  const hasConflict = createConflictChecker(allCandidates);
  const diagnostics: Diagnostic[] = [];

  // 1. Materias fijas u obligatorias sin grupos viables
  for (const req of requiredRaw) {
    if (req.candidates.length === 0) {
      diagnostics.push({ type: 'sin_grupos', subjects: [req.key] });
    }
  }

  // 2. Pares de materias obligatorias o fijas sin ninguna pareja compatible
  for (let i = 0; i < requiredRaw.length; i++) {
    const subjA = requiredRaw[i];
    if (subjA.candidates.length === 0) continue;
    for (let j = i + 1; j < requiredRaw.length; j++) {
      const subjB = requiredRaw[j];
      if (subjB.candidates.length === 0) continue;

      let anyCompatible = false;
      for (const cA of subjA.candidates) {
        for (const cB of subjB.candidates) {
          if (!hasConflict(cA.id, cB.id)) {
            anyCompatible = true;
            break;
          }
        }
        if (anyCompatible) break;
      }

      if (!anyCompatible) {
        diagnostics.push({ type: 'par_incompatible', subjects: [subjA.key, subjB.key] });
      }
    }
  }

  // 3. Opcionales insuficientes
  const viableOptionals = optionalRaw.filter(opt => opt.candidates.length > 0);
  if (input.optionalCount < 0 || viableOptionals.length < input.optionalCount) {
    const emptyOptionals = optionalRaw.filter(opt => opt.candidates.length === 0);
    const diagSubjects =
      emptyOptionals.length > 0
        ? emptyOptionals.map(opt => opt.key)
        : optionalRaw.map(opt => opt.key);
    diagnostics.push({ type: 'opcionales_insuficientes', subjects: diagSubjects });
  }

  if (diagnostics.length > 0) {
    return { schedules: [], truncated: false, diagnostics };
  }

  // Filtrar candidatos opcionales incompatibles con alguna materia fija/obligatoria
  // (arc-consistency: ningún candidato que choque con todos los grupos de una obligatoria puede formar horario válido)
  const activeOptionals: InternalSubject[] = [];
  const incompatibleOptionalKeys: string[] = [];

  if (input.optionalCount > 0) {
    for (const opt of viableOptionals) {
      const compatibleCands = opt.candidates.filter(cand =>
        requiredRaw.every(req =>
          req.candidates.some(reqCand => !hasConflict(cand.id, reqCand.id))
        )
      );

      if (compatibleCands.length > 0) {
        let minC = Infinity;
        let maxC = -Infinity;
        for (const c of compatibleCands) {
          if (c.credits < minC) minC = c.credits;
          if (c.credits > maxC) maxC = c.credits;
        }
        activeOptionals.push({
          ...opt,
          candidates: compatibleCands,
          minCredits: minC,
          maxCredits: maxC,
        });
      } else {
        incompatibleOptionalKeys.push(opt.key);
      }
    }

    if (activeOptionals.length < input.optionalCount) {
      diagnostics.push({
        type: 'opcionales_insuficientes',
        subjects:
          incompatibleOptionalKeys.length > 0
            ? incompatibleOptionalKeys
            : optionalRaw.map(opt => opt.key),
      });
      return { schedules: [], truncated: false, diagnostics };
    }
  }

  // Ordenar por menor número de candidatos primero (MRV) para podar antes
  const required = [...requiredRaw].sort((a, b) => a.candidates.length - b.candidates.length);
  const optionals = [...activeOptionals].sort((a, b) => a.candidates.length - b.candidates.length);

  const { optSuffixMin, optSuffixMax } = computeOptionalCreditBounds(optionals, input.optionalCount);

  const reqSuffixMin = new Array<number>(required.length + 1).fill(0);
  const reqSuffixMax = new Array<number>(required.length + 1).fill(0);
  reqSuffixMin[required.length] = optSuffixMin[0][input.optionalCount];
  reqSuffixMax[required.length] = optSuffixMax[0][input.optionalCount];
  for (let i = required.length - 1; i >= 0; i--) {
    reqSuffixMin[i] = required[i].minCredits + reqSuffixMin[i + 1];
    reqSuffixMax[i] = required[i].maxCredits + reqSuffixMax[i + 1];
  }

  const participatingKeys = [
    ...requiredRaw.map(s => s.key),
    ...(input.optionalCount > 0 ? activeOptionals.map(s => s.key) : []),
  ];

  // 4. Verificación global de rango de créditos
  const hasCreditBounds = input.minCredits !== undefined || input.maxCredits !== undefined;
  if (hasCreditBounds) {
    const globalMin = reqSuffixMin[0];
    const globalMax = reqSuffixMax[0];
    const invalidRange =
      input.minCredits !== undefined &&
      input.maxCredits !== undefined &&
      input.minCredits > input.maxCredits;
    const tooFewCredits = input.minCredits !== undefined && globalMax < input.minCredits;
    const tooManyCredits = input.maxCredits !== undefined && globalMin > input.maxCredits;

    if (invalidRange || tooFewCredits || tooManyCredits) {
      return {
        schedules: [],
        truncated: false,
        diagnostics: [{ type: 'creditos', subjects: participatingKeys }],
      };
    }
  }

  // Búsqueda principal con backtracking y poda por conflicto y créditos
  const outcome = runBacktrackingSearch({
    required,
    optionals,
    optionalCount: input.optionalCount,
    totalSubjectSlots: input.subjects.length,
    hasConflict,
    optSuffixMin,
    optSuffixMax,
    reqSuffixMin,
    reqSuffixMax,
    minCredits: input.minCredits,
    maxCredits: input.maxCredits,
    useCredits: hasCreditBounds,
    maxResults: MAX_RESULTS,
    maxNodes: MAX_NODES,
    deadline,
    onSchedule,
  });

  if (outcome.foundCount > 0) {
    return {
      schedules: outcome.schedules,
      truncated: outcome.truncated,
      diagnostics: [],
    };
  }

  // Búsqueda cortada: no se sabe si existía un horario, así que no se afirma una causa
  if (outcome.truncated) {
    return { schedules: [], truncated: true, diagnostics: [] };
  }

  // Sin resultados: distinguir si la causa fueron los créditos o la combinación de horarios
  if (hasCreditBounds && outcome.creditPruned) {
    const conflictOnlyProbe = runBacktrackingSearch({
      required,
      optionals,
      optionalCount: input.optionalCount,
      totalSubjectSlots: input.subjects.length,
      hasConflict,
      optSuffixMin,
      optSuffixMax,
      reqSuffixMin,
      reqSuffixMax,
      useCredits: false,
      maxResults: 1,
      maxNodes: MAX_NODES,
      deadline,
    });

    // Si la comprobación se cortó, lo único demostrado es que ninguna cumple los créditos
    if (conflictOnlyProbe.foundCount > 0 || conflictOnlyProbe.truncated) {
      return {
        schedules: [],
        truncated: false,
        diagnostics: [{ type: 'creditos', subjects: participatingKeys }],
      };
    }
  }

  return {
    schedules: [],
    truncated: false,
    diagnostics: [{ type: 'combinacion', subjects: participatingKeys }],
  };
}
