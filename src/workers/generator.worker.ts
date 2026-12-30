import { Diagnostic, GeneratorInput, generateSchedules } from '../utils/generator';
import { VarietyLevel, createDiverseRanker } from '../utils/diversity';
import { RankedOption, RankingPreferences, createRanker } from '../utils/ranking';

export const MAX_RANKED_OPTIONS = 5;

export interface GeneratorVarietyOptions {
  level: VarietyLevel;
}

export interface GeneratorWorkerRequest {
  generatorInput: GeneratorInput;
  rankingPrefs: RankingPreferences;
  variety?: GeneratorVarietyOptions;
}

export interface GeneratorWorkerResponse {
  options: RankedOption[];
  truncated: boolean;
  diagnostics: Diagnostic[];
  relaxed?: boolean;
  maxSubjectDiff?: number;
}

export function computeMaxSubjectDiff(generatorInput: GeneratorInput): number {
  let optionalsCount = 0;
  for (let i = 0; i < generatorInput.subjects.length; i++) {
    if (generatorInput.subjects[i].tag === 'opcional') {
      optionalsCount++;
    }
  }
  return Math.max(
    0,
    Math.min(generatorInput.optionalCount, optionalsCount - generatorInput.optionalCount)
  );
}

function resolveWorkerRankingPrefs(
  generatorInput: GeneratorInput,
  rankingPrefs: RankingPreferences
): RankingPreferences {
  if (rankingPrefs.dayStart === undefined || rankingPrefs.exemptActivityIds !== undefined) {
    return rankingPrefs;
  }

  const exemptSet = new Set<string>(generatorInput.exemptActivityIds ?? []);
  for (let i = 0; i < generatorInput.subjects.length; i++) {
    const subj = generatorInput.subjects[i];
    for (let j = 0; j < subj.candidates.length; j++) {
      const cand = subj.candidates[j];
      if (subj.tag === 'fijo' || cand.id.startsWith('manual:')) {
        exemptSet.add(cand.id);
      }
    }
  }

  if (exemptSet.size === 0) {
    return rankingPrefs;
  }

  return {
    ...rankingPrefs,
    exemptActivityIds: Array.from(exemptSet),
  };
}

export function runGeneratorWorkerTask(
  payload: GeneratorWorkerRequest
): GeneratorWorkerResponse {
  const effectiveRankingPrefs = resolveWorkerRankingPrefs(
    payload.generatorInput,
    payload.rankingPrefs
  );

  if (payload.variety) {
    const maxSubjectDiff = computeMaxSubjectDiff(payload.generatorInput);
    const diverseRanker = createDiverseRanker(effectiveRankingPrefs, {
      level: payload.variety.level,
      maxOptions: MAX_RANKED_OPTIONS,
      maxSubjectDiff,
    });
    const result = generateSchedules(payload.generatorInput, (schedule) => {
      diverseRanker.add(schedule);
    });
    const diverseResult = diverseRanker.result();

    return {
      options: diverseResult.options,
      relaxed: diverseResult.relaxed,
      maxSubjectDiff,
      truncated: result.truncated,
      diagnostics: result.diagnostics,
    };
  }

  const ranker = createRanker(effectiveRankingPrefs, MAX_RANKED_OPTIONS);
  const result = generateSchedules(payload.generatorInput, (schedule) => {
    ranker.add(schedule);
  });

  return {
    options: ranker.result(),
    truncated: result.truncated,
    diagnostics: result.diagnostics,
  };
}

interface WorkerGlobalScopeLike {
  onmessage: ((event: MessageEvent<GeneratorWorkerRequest>) => void) | null;
  postMessage: (message: GeneratorWorkerResponse) => void;
}

if (typeof self !== 'undefined') {
  const workerScope = self as unknown as WorkerGlobalScopeLike;
  workerScope.onmessage = (event: MessageEvent<GeneratorWorkerRequest>) => {
    const response = runGeneratorWorkerTask(event.data);
    workerScope.postMessage(response);
  };
}
