import { TimeRange, ActivitySchedule, DayOfWeek, Activity } from '../types';

/**
 * Normaliza y limpia una cadena de texto que contiene horarios.
 * Reemplaza espacios especiales (\u00A0), guiones especiales (–, —) y conectores ("a").
 */
export function normalizeTimeString(text: string): string {
  if (!text) return '';
  return text
    .replace(/[\u00A0\u1680\u180E\u2000-\u200B\u202F\u205F\u3000]/g, ' ') // Espacios especiales a espacio común
    .replace(/[\u2010\u2011\u2012\u2013\u2014\u2015\u2212]/g, '-')         // Guiones especiales a '-'
    .replace(/\s+/g, ' ')                                                  // Colapsa espacios
    .trim();
}

/**
 * Parsea todos los rangos de tiempo encontrados en una cadena.
 * Soporta formatos:
 * - "16:00-18:00"
 * - "16:00- 18:00" (con espacio después del guión)
 * - "16:00 - 18:00"
 * - "16:00 a 18:00"
 * - "8:00-10:00"
 * - "16:00 - 18:00, 19:00 - 21:00" (múltiples rangos)
 */
export function parseAllTimeRanges(text: string): TimeRange[] {
  if (!text || typeof text !== 'string') return [];
  const normalized = normalizeTimeString(text);
  if (!normalized) return [];

  const results: TimeRange[] = [];

  // 1. Intentar dividir por comas/barras por si hay múltiples rangos separados
  const tokens = normalized.split(/[,;/]+/);

  for (const token of tokens) {
    const range = parseSingleTimeRange(token.trim());
    if (range) {
      results.push(range);
    }
  }

  // Fallback: Si no produjo resultados con split, probamos regex directa en toda la cadena
  if (results.length === 0) {
    const rangeRegex = /([0-2]?[0-9])(?::([0-5][0-9]))?\s*(?:am|pm)?\s*(?:-|a|A)\s*([0-2]?[0-9])(?::([0-5][0-9]))?\s*(?:am|pm)?/gi;
    let match: RegExpExecArray | null;
    while ((match = rangeRegex.exec(normalized)) !== null) {
      let startHour = parseInt(match[1], 10);
      const startMin = match[2] ? parseInt(match[2], 10) : 0;
      let endHour = parseInt(match[3], 10);
      const endMin = match[4] ? parseInt(match[4], 10) : 0;

      if (isNaN(startHour) || isNaN(endHour)) continue;
      if (startHour > 24 || endHour > 24 || startMin >= 60 || endMin >= 60) continue;

      if (endHour < startHour && endHour < 12 && startHour >= 7) {
        endHour += 12;
      }

      const startMinutes = startHour * 60 + startMin;
      const endMinutes = endHour * 60 + endMin;

      if (startMinutes >= endMinutes) continue;

      results.push({
        start: startMinutes,
        end: endMinutes,
        originalText: match[0].trim()
      });
    }
  }

  return results;
}

function parseSingleTimeRange(token: string): TimeRange | null {
  if (!token) return null;

  // Busca el separador "-" o "a"
  const parts = token.split(/\s*[-aA]\s*/);
  if (parts.length !== 2) return null;

  const start = parseTimeToken(parts[0]);
  const end = parseTimeToken(parts[1]);

  if (start === null || end === null) return null;

  let finalStart = start;
  let finalEnd = end;

  // Manejo de formato 12 horas si falta am/pm (ej: 8:00 a 2:00 -> 8:00 a 14:00)
  if (finalEnd < finalStart && finalEnd < 12 * 60) {
    finalEnd += 12 * 60;
  }

  if (finalStart >= finalEnd) return null;

  return {
    start: finalStart,
    end: finalEnd,
    originalText: token
  };
}

function parseTimeToken(timeStr: string): number | null {
  if (!timeStr) return null;
  const clean = timeStr.trim();
  
  const isPm = /pm/i.test(clean);
  const isAm = /am/i.test(clean);
  
  const digitsOnly = clean.replace(/[^\d:]/g, '');
  if (!digitsOnly) return null;

  const parts = digitsOnly.split(':');
  let hours = parseInt(parts[0], 10);
  const minutes = parts.length > 1 ? parseInt(parts[1], 10) : 0;

  if (isNaN(hours) || isNaN(minutes)) return null;
  if (hours > 24 || minutes >= 60) return null;

  if (isPm && hours < 12) hours += 12;
  if (isAm && hours === 12) hours = 0;

  return hours * 60 + minutes;
}

export function parseTimeRange(text: string): TimeRange | null {
  const ranges = parseAllTimeRanges(text);
  return ranges.length > 0 ? ranges[0] : null;
}

export function formatTime(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;
}

// Checks if two time ranges overlap
export function checkOverlap(a: TimeRange, b: TimeRange): boolean {
  return a.start < b.end && b.start < a.end;
}

export function hasConflict(scheduleA: ActivitySchedule[], scheduleB: ActivitySchedule[]): boolean {
  for (const sA of scheduleA) {
    for (const sB of scheduleB) {
      if (sA.day === sB.day && checkOverlap(sA.timeRange, sB.timeRange)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Formatea los horarios semanales acumulados de una materia.
 * Si la materia tiene > 1 sesión a la semana, devuelve un texto como:
 * - "Martes y Jueves 12:00-14:00"
 * - "Lunes, Miércoles y Viernes 08:00-10:00"
 * - "Martes 12:00-14:00, Jueves 14:00-16:00" (si tienen horarios distintos)
 * Si tiene 1 sola sesión o ninguna, devuelve "".
 */
export function formatWeeklySchedules(schedules: ActivitySchedule[]): string {
  if (!schedules || schedules.length === 0) return '';

  const groupsByTime = new Map<string, DayOfWeek[]>();

  for (const s of schedules) {
    const timeStr = `${formatTime(s.timeRange.start)}-${formatTime(s.timeRange.end)}`;
    if (!groupsByTime.has(timeStr)) {
      groupsByTime.set(timeStr, []);
    }
    const daysList = groupsByTime.get(timeStr)!;
    if (!daysList.includes(s.day)) {
      daysList.push(s.day);
    }
  }

  const parts: string[] = [];

  for (const [timeStr, days] of groupsByTime.entries()) {
    let daysStr = '';
    if (days.length === 1) {
      daysStr = days[0];
    } else if (days.length === 2) {
      daysStr = `${days[0]} y ${days[1]}`;
    } else {
      const last = days[days.length - 1];
      const rest = days.slice(0, days.length - 1).join(', ');
      daysStr = `${rest} y ${last}`;
    }
    parts.push(`${daysStr} ${timeStr}`);
  }

  return parts.join(', ');
}

/**
 * Determina si una actividad está exenta de conflictos de horario cuando la
 * sesión que choca contra ella es asíncrona. Están exentas las Actividades
 * Personalizadas (id con prefijo "manual:") y las materias con modalidad
 * "Libre" (comparación insensible a mayúsculas/minúsculas).
 */
export function isConflictExemptActivity(activity: Activity): boolean {
  if (activity.id.startsWith('manual:')) return true;
  return activity.modalidad.trim().toLowerCase() === 'libre';
}

/**
 * Compara dos actividades completas (no arrays de horarios sueltos) y
 * determina si tienen un traslape real, considerando las excepciones de
 * sesiones asíncronas. Una sesión marcada isAsync exime el traslape
 * ÚNICAMENTE si la otra actividad involucrada es una Actividad Personalizada
 * o tiene modalidad "Libre" — no exime traslapes entre dos materias
 * normales de facultad aunque ambas estén marcadas como asíncronas.
 */
export function activitiesConflict(a: Activity, b: Activity): boolean {
  for (const sA of a.schedules) {
    for (const sB of b.schedules) {
      if (sA.day !== sB.day) continue;
      if (!checkOverlap(sA.timeRange, sB.timeRange)) continue;

      const exempt =
        (sA.isAsync === true && isConflictExemptActivity(b)) ||
        (sB.isAsync === true && isConflictExemptActivity(a));

      if (!exempt) return true;
    }
  }
  return false;
}

export interface ScheduleGroupItem {
  activity: Activity;
  schedule: ActivitySchedule;
}

/**
 * Agrupa sesiones de UN MISMO DÍA por conectividad de solape: si A choca con
 * B, y B choca con C, los tres quedan en el mismo grupo aunque A y C no
 * choquen directamente entre sí. Asume que TODOS los items ya pertenecen al
 * mismo día — quien llama a esta función es responsable de filtrar por día
 * antes de invocarla; esta función no compara el campo `day` en absoluto,
 * solo timeRange.
 */
export function groupOverlappingActivities(items: ScheduleGroupItem[]): ScheduleGroupItem[][] {
  const n = items.length;
  const parent = Array.from({ length: n }, (_, i) => i);

  function find(i: number): number {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  }

  function union(i: number, j: number) {
    const ri = find(i);
    const rj = find(j);
    if (ri !== rj) parent[ri] = rj;
  }

  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (checkOverlap(items[i].schedule.timeRange, items[j].schedule.timeRange)) {
        union(i, j);
      }
    }
  }

  const groupsMap = new Map<number, ScheduleGroupItem[]>();
  for (let i = 0; i < n; i++) {
    const root = find(i);
    if (!groupsMap.has(root)) groupsMap.set(root, []);
    groupsMap.get(root)!.push(items[i]);
  }

  return Array.from(groupsMap.values());
}

/**
 * Dado un grupo (ya agrupado por groupOverlappingActivities), calcula el
 * rango de tiempo total que cubre: desde el inicio más temprano hasta el
 * fin más tardío de todas las sesiones del grupo.
 */
export function getGroupTimeSpan(group: ScheduleGroupItem[]): { start: number; end: number } {
  let start = Infinity;
  let end = -Infinity;
  for (const item of group) {
    start = Math.min(start, item.schedule.timeRange.start);
    end = Math.max(end, item.schedule.timeRange.end);
  }
  return { start, end };
}

/**
 * Igual que formatWeeklySchedules, pero NO agrupa sesiones que tengan el
 * mismo horario si una es asíncrona y la otra no (evita que una sesión
 * async "contamine" la etiqueta de una sync que coincide en horario), y
 * agrega el sufijo " (Asíncrona)" a los grupos donde isAsync sea true.
 */
export function formatWeeklySchedulesWithAsync(schedules: ActivitySchedule[]): string {
  if (!schedules || schedules.length === 0) return '';

  const groupsByKey = new Map<string, { days: DayOfWeek[]; timeStr: string; isAsync: boolean }>();

  for (const s of schedules) {
    const timeStr = `${formatTime(s.timeRange.start)}-${formatTime(s.timeRange.end)}`;
    const isAsync = s.isAsync === true;
    const key = `${timeStr}::${isAsync}`;
    if (!groupsByKey.has(key)) {
      groupsByKey.set(key, { days: [], timeStr, isAsync });
    }
    const group = groupsByKey.get(key)!;
    if (!group.days.includes(s.day)) {
      group.days.push(s.day);
    }
  }

  const parts: string[] = [];

  for (const { days, timeStr, isAsync } of groupsByKey.values()) {
    let daysStr = '';
    if (days.length === 1) {
      daysStr = days[0];
    } else if (days.length === 2) {
      daysStr = `${days[0]} y ${days[1]}`;
    } else {
      const last = days[days.length - 1];
      const rest = days.slice(0, days.length - 1).join(', ');
      daysStr = `${rest} y ${last}`;
    }
    const suffix = isAsync ? ' (Asíncrona)' : '';
    parts.push(`${daysStr} ${timeStr}${suffix}`);
  }

  return parts.join(', ');
}

export interface MatrixCellPlacement {
  activity: Activity;
  schedule: ActivitySchedule;
  /** 0 = ocupa ambas sub-columnas del día (fusionadas); 1 = sub-columna izquierda; 2 = sub-columna derecha */
  subColumn: 0 | 1 | 2;
  /** Rango vertical a fusionar en la hoja: el del grupo completo, no el individual de esta actividad */
  spanStart: number;
  spanEnd: number;
  /** Texto reducido: true = solo nombre + sala; false = nombre + grupo + sala completo */
  useShortText: boolean;
}

/**
 * Calcula, para UN MISMO DÍA, cómo debe distribuirse cada actividad entre
 * las 2 sub-columnas de ese día en la hoja matriz de Excel, según las
 * reglas acordadas:
 * - Grupo de 1 actividad: subColumn 0 (fusiona ambas sub-columnas), texto completo.
 * - Grupo de exactamente 2: cada una en su propia sub-columna (1 y 2), ambas
 *   con el mismo spanStart/spanEnd (el del grupo completo, vía getGroupTimeSpan).
 *   Texto completo si la duración del GRUPO (spanEnd - spanStart) es >= 120
 *   minutos; si no, texto corto.
 * - Grupo de 3 o más: subColumn 0 (fusiona ambas sub-columnas), texto SIEMPRE
 *   corto, todas comparten el mismo spanStart/spanEnd del grupo.
 */
export function computeMatrixCellPlacements(itemsForDay: ScheduleGroupItem[]): MatrixCellPlacement[] {
  const groups = groupOverlappingActivities(itemsForDay);
  const placements: MatrixCellPlacement[] = [];

  for (const group of groups) {
    const span = getGroupTimeSpan(group);

    if (group.length === 1) {
      const { activity, schedule } = group[0];
      placements.push({
        activity,
        schedule,
        subColumn: 0,
        spanStart: span.start,
        spanEnd: span.end,
        useShortText: false,
      });
    } else if (group.length === 2) {
      const groupDuration = span.end - span.start;
      const useShortText = groupDuration < 120;
      group.forEach((item, index) => {
        placements.push({
          activity: item.activity,
          schedule: item.schedule,
          subColumn: index === 0 ? 1 : 2,
          spanStart: span.start,
          spanEnd: span.end,
          useShortText,
        });
      });
    } else {
      for (const item of group) {
        placements.push({
          activity: item.activity,
          schedule: item.schedule,
          subColumn: 0,
          spanStart: span.start,
          spanEnd: span.end,
          useShortText: true,
        });
      }
    }
  }

  return placements;
}

/**
 * Conserva la marca `isAsync` de las sesiones de `previous` en las sesiones de
 * `next` que coincidan exactamente en día, hora de inicio y hora de fin.
 */
export function preserveAsyncMarks(previous: Activity, next: Activity): Activity {
  const asyncKeys = new Set<string>();
  for (const s of previous.schedules) {
    if (s.isAsync) {
      asyncKeys.add(`${s.day}::${s.timeRange.start}::${s.timeRange.end}`);
    }
  }
  if (asyncKeys.size === 0) return next;
  return {
    ...next,
    schedules: next.schedules.map(s => {
      const key = `${s.day}::${s.timeRange.start}::${s.timeRange.end}`;
      return asyncKeys.has(key) ? { ...s, isAsync: true } : s;
    }),
  };
}
