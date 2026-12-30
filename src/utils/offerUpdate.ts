import { Activity } from '../types';
import { preserveAsyncMarks } from './time';

export interface OfferUpdateResult {
  available: Activity[];
  selected: Activity[];
  /** Materias del calendario cuyo horario cambió con la oferta nueva */
  changedIds: string[];
  /** Materias que siguen en el calendario aunque ya no están en la oferta */
  missingIds: string[];
}

function scheduleSignature(activity: Activity): string {
  return activity.schedules
    .map((s) => `${s.day}::${s.timeRange.start}::${s.timeRange.end}`)
    .sort()
    .join('|');
}

/**
 * Incorpora los grupos recién cargados. Un archivo que se vuelve a subir
 * reemplaza por completo su versión anterior: los grupos que ya no trae salen
 * de la oferta. En el calendario, los grupos que siguen en la oferta toman sus
 * datos nuevos (conservando la marca asíncrona) y los que desaparecieron se
 * mantienen, para que quien usa la app decida qué hacer con ellos.
 */
export function applyOfferUpdate(
  prevAvailable: Activity[],
  prevSelected: Activity[],
  newActivities: Activity[],
  fileNames: string[]
): OfferUpdateResult {
  // Un archivo sin grupos válidos no debe vaciar la oferta que ya funcionaba
  if (newActivities.length === 0) {
    return { available: prevAvailable, selected: prevSelected, changedIds: [], missingIds: [] };
  }

  const newById = new Map(newActivities.map((a) => [a.id, a]));
  const reloadedFiles = new Set(fileNames);
  const removedIds = new Set<string>();

  const merged = new Map<string, Activity>();
  for (const act of prevAvailable) {
    const isStale =
      act.sourceFile !== undefined && reloadedFiles.has(act.sourceFile) && !newById.has(act.id);
    if (isStale) removedIds.add(act.id);
    else merged.set(act.id, act);
  }
  for (const act of newActivities) merged.set(act.id, act);

  const changedIds: string[] = [];
  const missingIds: string[] = [];
  const selected = prevSelected.map((sel) => {
    if (removedIds.has(sel.id)) {
      missingIds.push(sel.id);
      return sel;
    }
    const fresh = newById.get(sel.id);
    if (!fresh) return sel;
    if (scheduleSignature(fresh) !== scheduleSignature(sel)) changedIds.push(sel.id);
    return preserveAsyncMarks(sel, fresh);
  });

  return { available: Array.from(merged.values()), selected, changedIds, missingIds };
}
