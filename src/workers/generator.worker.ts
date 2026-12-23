import { Diagnostic, GeneratorInput, generateSchedules } from '../utils/generator';
import { RankedOption, RankingPreferences, createRanker } from '../utils/ranking';

export const MAX_RANKED_OPTIONS = 5;

export interface GeneratorWorkerRequest {
  generatorInput: GeneratorInput;
  rankingPrefs: RankingPreferences;
}

export interface GeneratorWorkerResponse {
  options: RankedOption[];
  truncated: boolean;
  diagnostics: Diagnostic[];
}

export function runGeneratorWorkerTask(
  payload: GeneratorWorkerRequest
): GeneratorWorkerResponse {
  const ranker = createRanker(payload.rankingPrefs, MAX_RANKED_OPTIONS);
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
