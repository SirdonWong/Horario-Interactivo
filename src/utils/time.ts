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

// Una hora: "8", "8:00", con am/pm opcional (ya unificado por unifyTimeNotation)
const TIME_PATTERN = '(\\d{1,2})(?::(\\d{1,2}))?(?:\\s*(am|pm))?';
const RANGE_PATTERN = `(?:^|[^\\d:])${TIME_PATTERN}\\s*(?:-+|hasta|a(?!m)(?:\\s+las?)?)\\s*${TIME_PATTERN}(?![\\d:])`;
// Texto que sí pretende ser una hora, aunque no se haya podido leer como rango
const TIME_HINT = /\d\s*[:.h]\s*\d|\d{3,4}\s*-|\d\s*-\s*\d|\d\s*[ap]\s*\.?\s*m\b/i;

/** Lleva las variantes de escritura a "8:00am": a.m., p. m., 16.00, 1600, 16h00, 16 hrs */
function unifyTimeNotation(text: string): string {
  return text
    .toLowerCase()
    .replace(/(\d)[^\da-z\s.:-]+:/g, '$1:') // errata suelta: 16}:00
    .replace(/(\d)\s*([ap])\s*\.?\s*m\b\.?/g, '$1$2m')
    .replace(/(^|[^\d.:])(\d{1,2})\s*[.h]\s*(\d{2})(?![\d.:])/g, '$1$2:$3')
    .replace(/(\d)\s*(?:horas|hrs?|hs|h)\b\.?/g, '$1')
    .replace(/(^|[^\d:])(\d{1,2})(\d{2})(?![\d:])/g, '$1$2:$3');
}

function toMinutes(hourText: string, minuteText?: string, meridiem?: string): number | null {
  let hours = parseInt(hourText, 10);
  const minutes = minuteText ? parseInt(minuteText, 10) : 0;
  if (hours > 24 || minutes >= 60) return null;
  if (meridiem === 'pm' && hours < 12) hours += 12;
  if (meridiem === 'am' && hours === 12) hours = 0;
  return hours * 60 + minutes;
}

function parseRangesInToken(token: string): TimeRange[] {
  const ranges: TimeRange[] = [];
  const regex = new RegExp(RANGE_PATTERN, 'g');
  const unified = unifyTimeNotation(token);
  let match: RegExpExecArray | null;
  while ((match = regex.exec(unified)) !== null) {
    const [, startHour, startMin, startMeridiem, endHour, endMin, endMeridiem] = match;
    let start = toMinutes(startHour, startMin, startMeridiem);
    let end = toMinutes(endHour, endMin, endMeridiem);
    if (start === null || end === null) continue;

    // "2:00 - 4:00 pm": el pm vale para ambas horas, salvo en "10:00 - 1:00 pm"
    if (endMeridiem === 'pm' && !startMeridiem) {
      const startAsPm = toMinutes(startHour, startMin, 'pm');
      if (startAsPm !== null && startAsPm < end) start = startAsPm;
    }
    // Formato de 12 horas sin am/pm (ej: 8:00 a 2:00 -> 8:00 a 14:00)
    if (end < start && end < 12 * 60) end += 12 * 60;
    if (start >= end) continue;

    ranges.push({ start, end, originalText: match[0].trim() });
  }
  // Con un solo rango se conserva el texto tal como venía
  if (ranges.length === 1) ranges[0].originalText = token;
  return ranges;
}

/**
 * Parsea los rangos de tiempo de una cadena y devuelve aparte los fragmentos
 * que parecen horas pero no se entendieron, para poder avisar de ellos.
 * Soporta, entre otros:
 * - "16:00-18:00", "16:00 a 18:00", "16.00-18.00", "1600-1800", "16 a 18 hrs"
 * - "2:00 pm - 4:00 pm", "8:00 a.m. - 10:00 a.m.", "2:00 - 4:00 p. m."
 * - varios rangos separados por coma, punto y coma, barra o espacio
 */
export function parseTimeRangesWithUnread(text: string): { ranges: TimeRange[]; unread: string[] } {
  const ranges: TimeRange[] = [];
  const unread: string[] = [];
  if (!text || typeof text !== 'string') return { ranges, unread };

  for (const rawToken of normalizeTimeString(text).split(/[,;/]+/)) {
    const token = rawToken.trim();
    const found = parseRangesInToken(token);
    if (found.length > 0) ranges.push(...found);
    else if (TIME_HINT.test(token)) unread.push(token);
  }
  // Una celda con números de la que no salió ninguna hora también merece aviso
  if (ranges.length === 0 && unread.length === 0 && /\d/.test(text)) unread.push(text.trim());
  return { ranges, unread };
}

// Tolera erratas de la oferta: "juevs", "vierne", "mipercoles", "sábados"
const DAY_WORD = /\b(?:(lun)[a-z]*|(mart)[a-z]*|(mi[a-z]*rc)[a-z]*|(juev)[a-z]*|(viern)[a-z]*|(sabad)[a-z]*|(doming)[a-z]*)/g;
const DAY_BY_GROUP: DayOfWeek[] = [
  'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo',
];

/**
 * Lee un horario descriptivo como "Lunes 12:00-14:00 (presencial) y sábado
 * 8:00-10:00". Los días sin hora propia comparten la siguiente ("martes y
 * jueves 10:00-12:00"). Si algún día o alguna hora no se entiende devuelve [],
 * porque un horario a medias sería peor que ninguno.
 */
export function parseScheduleText(text: string): ActivitySchedule[] {
  if (!text) return [];
  const plain = normalizeTimeString(text)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/(\d)(?=[a-z])/g, '$1 ');
  const matches = [...plain.matchAll(DAY_WORD)];
  if (matches.length === 0) return [];
  if (parseTimeRangesWithUnread(plain.slice(0, matches[0].index)).ranges.length > 0) return [];

  const schedules: ActivitySchedule[] = [];
  let pendingDays: DayOfWeek[] = [];
  for (let i = 0; i < matches.length; i++) {
    const match = matches[i];
    const day = DAY_BY_GROUP[match.slice(1).findIndex((group) => group !== undefined)];
    pendingDays.push(day);

    const segment = plain.slice(match.index + match[0].length, matches[i + 1]?.index);
    const { ranges, unread } = parseTimeRangesWithUnread(segment);
    if (unread.length > 0) return [];
    if (ranges.length === 0) {
      if (/^\s*al?\s*$/.test(segment)) return []; // "lunes a viernes": no se adivina
      continue;
    }
    for (const pendingDay of pendingDays) {
      for (const timeRange of ranges) {
        const isRepeated = schedules.some(
          (s) =>
            s.day === pendingDay &&
            s.timeRange.start === timeRange.start &&
            s.timeRange.end === timeRange.end
        );
        if (!isRepeated) schedules.push({ day: pendingDay, timeRange });
      }
    }
    pendingDays = [];
  }
  return pendingDays.length > 0 ? [] : schedules;
}

export function parseAllTimeRanges(text: string): TimeRange[] {
  return parseTimeRangesWithUnread(text).ranges;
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
 * sesiones asíncronas. Un traslape queda exento si al menos una de las dos
 * sesiones tiene isAsync === true Y al menos una de las dos actividades cumple
 * isConflictExemptActivity (Actividad Personalizada o modalidad "Libre"),
 * sin importar en cuál de las dos esté la marca.
 */
export function activitiesConflict(a: Activity, b: Activity): boolean {
  for (const sA of a.schedules) {
    for (const sB of b.schedules) {
      if (sA.day !== sB.day) continue;
      if (!checkOverlap(sA.timeRange, sB.timeRange)) continue;

      const exempt =
        (sA.isAsync === true || sB.isAsync === true) &&
        (isConflictExemptActivity(a) || isConflictExemptActivity(b));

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
