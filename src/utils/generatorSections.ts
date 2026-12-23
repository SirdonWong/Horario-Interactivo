import mallaObligatorias from '../data/mallaCurricular.json';
import { Activity } from '../types';

export interface SectionableSubject {
  key: string;
  label: string;
  candidates: Activity[];
}

export interface SubjectSection<T extends SectionableSubject = SectionableSubject> {
  id: string;
  title: string;
  items: T[];
}

const SEMESTER_BY_MATERIA_ID = new Map<string, number>(
  mallaObligatorias.materias.map((m) => [m.id, m.semestre])
);

const SECTION_ORDER_OPTATIVAS = 1000;
const SECTION_ORDER_LIBRES = 1001;
const SECTION_ORDER_PERSONALIZADAS = 1002;
const SECTION_ORDER_OTRAS = 1003;

function classifySubject(subject: SectionableSubject): { id: string; title: string; order: number } {
  // a) key con prefijo 'manual:' -> "Personalizadas"
  if (subject.key.startsWith('manual:')) {
    return {
      id: 'Personalizadas',
      title: 'Personalizadas',
      order: SECTION_ORDER_PERSONALIZADAS,
    };
  }

  // b) key que coincide con un id de mallaCurricular.json -> "Semestre N"
  const semestre = SEMESTER_BY_MATERIA_ID.get(subject.key);
  if (semestre !== undefined) {
    const label = `Semestre ${semestre}`;
    return {
      id: label,
      title: label,
      order: semestre,
    };
  }

  // c) algún candidato con modalidad que contenga 'optativa' -> "Optativas"
  const hasOptativa = subject.candidates.some((cand) =>
    (cand.modalidad || '').toLowerCase().includes('optativa')
  );
  if (hasOptativa) {
    return {
      id: 'Optativas',
      title: 'Optativas',
      order: SECTION_ORDER_OPTATIVAS,
    };
  }

  // d) algún candidato con modalidad que contenga 'libre' -> "Libres"
  const hasLibre = subject.candidates.some((cand) =>
    (cand.modalidad || '').toLowerCase().includes('libre')
  );
  if (hasLibre) {
    return {
      id: 'Libres',
      title: 'Libres',
      order: SECTION_ORDER_LIBRES,
    };
  }

  // e) lo demás -> "Otras"
  return {
    id: 'Otras',
    title: 'Otras',
    order: SECTION_ORDER_OTRAS,
  };
}

export function groupSubjectsIntoSections<T extends SectionableSubject>(
  subjects: T[]
): SubjectSection<T>[] {
  const buckets = new Map<string, { id: string; title: string; order: number; items: T[] }>();

  for (let i = 0; i < subjects.length; i++) {
    const subject = subjects[i];
    const info = classifySubject(subject);
    let bucket = buckets.get(info.id);
    if (!bucket) {
      bucket = {
        id: info.id,
        title: info.title,
        order: info.order,
        items: [],
      };
      buckets.set(info.id, bucket);
    }
    bucket.items.push(subject);
  }

  const ordered = Array.from(buckets.values()).sort((a, b) => a.order - b.order);

  return ordered.map((bucket) => ({
    id: bucket.id,
    title: bucket.title,
    items: bucket.items.sort((a, b) =>
      a.label.localeCompare(b.label, 'es', { sensitivity: 'base' })
    ),
  }));
}
