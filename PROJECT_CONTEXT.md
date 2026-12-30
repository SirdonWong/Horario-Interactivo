# PROJECT_CONTEXT.md

## 1. Resumen general

- **Qué hace la app:** Aplicación web interactiva ("**Horario Interactivo**") para planificar y optimizar horarios universitarios a partir de ofertas en CSV o Excel (`.xlsx`, `.xls`) y materias personalizadas manuales. Permite seleccionar asignaturas en una grilla semanal deslizable (7:00 a 21:00), detectar traslapes de horario y agrupar visualmente actividades solapadas en bloques combinados, marcar sesiones asíncronas (exención de conflicto si al menos una sesión es asíncrona y al menos una actividad es personalizada o de modalidad `"Libre"`), validar prerrequisitos con switch global y acordeón semestral, y exportar la agenda en PDF vectorial de 2 páginas, impresión nativa (`window.print()`), Excel multilámina estilizado, iCalendar (`.ics`), imagen PNG y CSV con BOM. Incluye un **generador de horarios** sin traslapes que corre en un Web Worker (ver sección 6).
- **Stack tecnológico:**
  - **Framework / UI:** React 19 (`react@^19.0.1`, `react-dom@^19.0.1`)
  - **Lenguaje:** TypeScript 5.8 (`typescript@~5.8.2`)
  - **Bundler / Build Tool:** Vite 6 (`vite@^6.2.3`, `@vitejs/plugin-react@^5.0.4`) con chunk splitting manual (`vendor-xlsx`, `vendor-pdf` para `jspdf` + `html-to-image`, y `@radix-ui`), y `rollup-plugin-visualizer` para análisis de bundle (`scratch/bundle-report.html`).
  - **Estilos:** Tailwind CSS v4 (`@tailwindcss/vite@^4.1.14`, `tailwindcss@^4.1.14`) con tokens y variables CSS en `:root` y `.dark`.
  - **Primitivas UI Accesibles:** `@radix-ui/react-select@^2.3.7`
  - **Animaciones UI / Motion:** Motion (`motion@^12.23.24`, importado desde `motion/react`)
  - **Librerías clave:** `papaparse@^5.5.4` (CSV), `xlsx-js-style@^1.2.0` (Excel matricial estilizado), `jspdf@^4.2.1` + `jspdf-autotable@^5.0.8` (PDF vectorial), `html-to-image@^1.11.13` (exportación PNG/PDF), `lucide-react@^0.546.0` (Iconos), `clsx@^2.1.1` y `tailwind-merge@^3.6.0`.

---

## 2. Estructura de archivos

```text
Horario-Académico/
├── .agents/                        # Reglas de proyecto para agentes de IA.
│   └── AGENTS.md                   # Reglas de desarrollo en Windows PowerShell, gestión de puertos y protocolo de verificación.
├── .env.local                      # Variables de entorno locales.
├── .gitignore                      # Archivos y carpetas excluidos de control de versiones.
├── DESIGN.md                       # Especificación del sistema de diseño (tokens de color, tipografía y temas).
├── PRODUCT.md                      # Definición de producto, propuesta de valor y visión del usuario.
├── PROJECT_CONTEXT.md              # Este archivo: documentación técnica integral del estado real del código.
├── README.md                       # Guía pública de uso e información del proyecto.
├── index.html                      # Plantilla HTML base y punto de entrada para Vite (Título: Horario Interactivo).
├── package.json                    # Dependencias, scripts de ejecución/construcción y metadatos.
├── tsconfig.json                   # Configuración del compilador de TypeScript.
├── vite.config.ts                  # Configuración de Vite (alias, servidor dev en puerto 3000, visualizer y chunk splitting).
├── scratch/                        # Scripts de verificación funcional en runtime y análisis del bundle.
│   ├── analyze_report.mjs          # Analizador de distribución de peso de paquetes en bundle-report.html.
│   ├── bundle-report.html          # Reporte gráfico interactivo generado por rollup-plugin-visualizer.
│   ├── capture_excel_range.ps1     # Utilidad PowerShell para captura de rangos en Excel.
│   ├── parse_report.mjs            # Parser auxiliar de datos para reportes.
│   ├── test-export.mjs             # Prueba sintética de funciones de exportación de datos.
│   ├── test_async_conflict.mjs     # Prueba funcional de reglas de conflicto y exención de sesiones asíncronas (ejecutar con `npx tsx`).
│   ├── test_async_export_text.mjs  # Prueba de texto exportado para sesiones asíncronas.
│   ├── test_day_hours.mjs          # Inicio/cierre y criterio de entrada.
│   ├── test_diversity.mjs          # Selección de opciones variadas.
│   ├── test_generator.mjs          # Búsqueda de combinaciones, límites y diagnósticos.
│   ├── test_generator_config.mjs   # Configuración persistida y armado de la petición al worker.
│   ├── test_generator_sections.mjs # Agrupación de materias por sección.
│   ├── test_offer_update.mjs       # Recarga de la oferta (`applyOfferUpdate`).
│   ├── test_ranking.mjs            # Ordenamiento de opciones por criterios.
│   ├── test_time_formats.mjs       # Formatos de hora admitidos y avisos de horario no leído.
│   ├── test_creditos_fallback.mjs  # Verificación de inferencia de créditos entre filas de la misma asignatura.
│   ├── test_excel.mjs              # Prueba de parseo y conversión de libros Excel (.xlsx).
│   ├── test_excel_floor_real.mjs   # Prueba de piso mínimo de filas en la hoja matriz de Excel.
│   ├── test_export_async.mjs       # Prueba de exportación con sesiones asíncronas.
│   ├── test_grouping.mjs           # Prueba unitaria del algoritmo DSU de agrupamiento de solapes horarios.
│   ├── test_http_and_html.mjs      # Prueba de conectividad HTTP en servidor local.
│   ├── test_ics.ts                 # Prueba de generación de eventos iCalendar (.ics).
│   ├── test_manual_activities.mjs  # Prueba de creación, edición y parseo de materias/eventos manuales.
│   ├── test_matrix_excel.mjs       # Prueba de generación de Excel matricial multilámina con xlsx-js-style.
│   ├── test_matrix_floor.mjs       # Prueba del cálculo de piso mínimo de filas en la matriz.
│   ├── test_matrix_placement.mjs   # Prueba de `computeMatrixCellPlacements`.
│   ├── test_matrix_sheet.mjs       # Prueba de la generación de hoja matriz.
│   ├── test_pdf_export_flow.mjs    # OBSOLETA: busca `PdfExportDialog.tsx`, que ya no existe (ver sección 8).
│   ├── test_real_ics.mjs           # Prueba funcional con la lógica real de exportación a iCalendar.
│   ├── test_real_matrix_excel_file.mjs # Prueba de archivo Excel matricial real.
│   ├── test_ui_flow.mjs            # Verificación de integración de componentes UI.
│   ├── test_uploader_accessibility.mjs # Prueba estática de accesibilidad en el componente Uploader.
│   ├── verify_components.mjs       # Verificación de eliminación de checkboxes nativos y toggles en modales.
│   ├── verify_day_column.mjs       # Verificación de `DayColumn` con múltiples sesiones el mismo día.
│   ├── verify_excel_floor_com.ps1  # Verificación COM en Excel para piso de filas.
│   ├── verify_excel_open.ps1       # Verificación de apertura de archivo Excel.
│   ├── verify_preserve_async.mjs   # Verificación de `preserveAsyncMarks`.
│   ├── verify_bulk_optional.mjs    # Marcado masivo de opcionales.
│   ├── verify_day_hours_ui.mjs     # Interfaz de inicio/cierre.
│   ├── verify_generator_results.mjs # Worker y pantalla de resultados.
│   ├── verify_generator_step1.mjs  # Paso 1 del generador.
│   ├── verify_generator_steps23.mjs # Pasos 2 y 3 del generador.
│   ├── verify_saved_results.mjs    # Resultados guardados de la última búsqueda.
│   ├── verify_step_subjects.mjs    # Lista de materias del generador.
│   └── verify_touch_improvements.mjs # Controles táctiles.
├── src/                            # Código fuente de la aplicación.
│   ├── App.tsx                     # Componente raíz: estado global, persistencia, pie con botón Lista Rápida, apertura del generador, colas de hojas Excel, exportación y modales.
│   ├── main.tsx                    # Punto de entrada React que monta App en el DOM.
│   ├── index.css                   # Importación de Tailwind v4, variables CSS, .exporting-mode y reglas @media print.
│   ├── types.ts                    # Interfaces TypeScript (`Activity`, `ActivitySchedule`, `TimeRange`, `LoadedFile`, `DayOfWeek`).
│   ├── workers/
│   │   └── generator.worker.ts     # Ejecuta la búsqueda y el ranking fuera del hilo principal.
│   ├── components/                 # Componentes de la interfaz de usuario.
│   │   ├── ActivityCard.tsx        # Tarjeta visual de clase agendada (color picker, toggle asíncrono, tooltip y elevación hover).
│   │   ├── Calendar.tsx            # Grilla principal semanal (horas 7-21, backdrop para descarte de menú y delegación de eventos).
│   │   ├── ColumnMappingDialog.tsx # Modal dinámico accesible para mapear columnas no reconocidas (Radix Select + Motion).
│   │   ├── ConfirmDialog.tsx       # Diálogo modal de confirmación con variantes visuales que sustituye window.confirm.
│   │   ├── DayColumn.tsx           # Columna diaria: celdas horarias, dropdown de opciones y agrupación visual de solapes en bloques.
│   │   ├── ExcelSheetDialog.tsx    # Diálogo interactivo tipo tarjeta para elegir qué hojas de un .xlsx importar.
│   │   ├── ExportDropdown.tsx      # Menú desplegable del Header para exportar en PDF, Imprimir, PNG, Excel, ICS o CSV.
│   │   ├── ManualActivityFormModal.tsx # Formulario modal para crear y editar asignaturas/eventos personalizados manualmente.
│   │   ├── PrerequisiteChecklist.tsx # Modal de materias aprobadas con tarjetas seleccionables, acordeón y switch pill por semestre.
│   │   ├── SettingsModal.tsx       # Modal de configuración de la app (toggle para exentar conflictos de materias con sesiones asíncronas).
│   │   ├── SubjectSelectionModal.tsx # Modal de "Selección Rápida": buscador multi-campo para agregar asignaturas en masa.
│   │   ├── TimeSelectInput.tsx     # Selector de hora (opciones de 07:00 a 22:45 cada 15 min).
│   │   ├── generator/              # Pantalla del generador (ver sección 6).
│   │   │   ├── GeneratorScreen.tsx  # Contenedor de 3 pasos, worker y aplicación al calendario.
│   │   │   ├── StepSubjects.tsx     # Paso 1: materias, grupos, cantidad de opcionales y créditos.
│   │   │   ├── StepRestrictions.tsx # Paso 2: inicio/cierre, bloqueos y sesiones asíncronas.
│   │   │   ├── StepPreferences.tsx  # Paso 3: prioridades, tolerancia, variedad y profesores.
│   │   │   ├── StateSelector.tsx    # Selector de estado (botones en horizontal, menú en vertical).
│   │   │   └── GeneratorResults.tsx # Opciones, vista semanal compacta, avisos y diagnósticos.
│   │   ├── TourOrchestrator.tsx    # Orquestador del tutorial guiado interactivo (etapas welcome, loaded y color con supresión inteligente).
│   │   ├── TourSpotlight.tsx       # Overlay con máscara de recorte y anillo de color que enfoca elementos objetivo en el tutorial.
│   │   └── Uploader.tsx            # Componente de carga drag-and-drop de archivos CSV y Excel (.csv, .xlsx, .xls) con feedback.
│   ├── data/                       # Catálogos de datos estáticos.
│   │   ├── aliasAsignaturas.ts     # Tabla de equivalencias y normalización de nombres de asignaturas.
│   │   └── mallaCurricular.json    # Plan de estudios oficial con materias obligatorias, créditos y prerrequisitos.
│   ├── lib/                        # Integración de utilidades.
│   │   └── utils.ts                # Helper `cn` (clsx + tailwind-merge) para composición condicional de clases CSS.
│   └── utils/                      # Módulos de lógica de negocio y cálculo.
│       ├── colors.ts               # Paleta de 14 colores predefinidos y lógica de resolución de swatches.
│       ├── columnMapping.ts        # Encabezados canónicos, auto-sugerencias fuzzy y persistencia de firmas de mapeo.
│       ├── csv.ts                  # Parseo de CSV con PapaParse, remoción de BOM UTF-8 e inferencia de créditos.
│       ├── curriculum.ts           # Verificación de prerrequisitos, resolución de IDs canónicos y cálculo de optativas.
│       ├── diversity.ts            # Selección de opciones variadas.
│       ├── generator.ts            # Backtracking de combinaciones y diagnósticos.
│       ├── generatorConfig.ts      # Configuración persistida y armado de la petición.
│       ├── generatorSections.ts    # Secciones del paso 1.
│       ├── offerUpdate.ts          # Fusión de la oferta al recargar archivos.
│       ├── ranking.ts              # Métricas y orden de las opciones.
│       ├── dummy.ts                # Stub de módulo para resolver alias en Vite/Rollup (`fs`, `stream`, `crypto`).
│       ├── excel.ts                # Conversión de hojas de Excel a archivos CSV virtuales mediante import dinámico de xlsx.
│       ├── export.ts               # Exportación multiformato: PDF de 2 páginas, Calendario .ics, Excel multilámina y CSV.
│       ├── manualActivities.ts     # Ciclo de vida de actividades manuales (creación con id `manual:UUID`, edición, parseo y persistencia).
│       ├── progress.ts             # Exportación e importación del avance del checklist en formato JSON.
│       ├── storage.ts              # Wrapper de `localStorage` con validación estricta y versionado de esquema (`SCHEMA_VERSION = 1`).
│       ├── time.ts                 # Parseo horario flexible, agrupamiento DSU de solapes y reglas de conflicto con exención asíncrona.
│       └── tourStorage.ts          # Persistencia del progreso del tutorial guiado (`welcomeSeen`, `loadedSeen`, `colorSeen`).
```

---

## 3. Modelo de datos

### Tipos de TypeScript (`src/types.ts`)

```typescript
export type DayOfWeek = 'Lunes' | 'Martes' | 'Miércoles' | 'Jueves' | 'Viernes' | 'Sábado' | 'Domingo';

export const DAYS: DayOfWeek[] = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
export const HOURS = Array.from({ length: 15 }, (_, i) => i + 7); // 7 a 21 (horas de inicio)

export interface TimeRange {
  start: number; // Minutos desde la medianoche (ej. 8:00 = 480)
  end: number;   // Minutos desde la medianoche (ej. 10:00 = 600)
  originalText: string;
}

export interface ActivitySchedule {
  day: DayOfWeek;
  timeRange: TimeRange;
  isAsync?: boolean; // true si esta sesión específica es asíncrona / trabajo en plataforma
}

export interface LoadedFile {
  id: string;
  name: string;
  count: number;
}

export interface Activity {
  id: string;             // CSV/Excel: Asignatura + "-" + Grupo | Manuales: `manual:${crypto.randomUUID()}`
  modalidad: string;
  asignatura: string;
  creditos: string;
  grupo: string;
  profesor: string;
  antecedentes: string;
  sala: string;
  horarioTexto: string;
  schedules: ActivitySchedule[];
  color: string;
  sourceFile?: string;
  unreadSchedule?: string[]; // horarios del archivo que no se pudieron leer, ej. "Lunes: 8:00-"
}
```

> **Nota sobre actividades manuales:** En la interfaz `Activity`, no existe una propiedad booleana `isManual`. La condición manual se determina mediante la convención del identificador: `activity.id.startsWith('manual:')`.

### Tipos de soporte para agrupación, tutorial y actividades manuales

- **Item de grupo horario (`src/utils/time.ts`):**
  ```typescript
  export interface ScheduleGroupItem {
    activity: Activity;
    schedule: ActivitySchedule;
  }
  ```
- **Progreso del tutorial (`src/utils/tourStorage.ts`):**
  ```typescript
  export interface TourProgress {
    welcomeSeen: boolean;
    loadedSeen: boolean;
    colorSeen: boolean;
  }
  ```
- **Valores del formulario manual (`src/utils/manualActivities.ts`):**
  ```typescript
  export interface ManualActivityFormValues {
    asignatura: string;
    grupo: string;
    modalidad: string;
    profesor: string;
    creditos: string;
    sala: string;
    antecedentes: string;
    horarios: Partial<Record<DayOfWeek, string>>;
  }
  ```

### Esquema de Columnas CSV Reconocidas (`src/utils/columnMapping.ts`)

Encabezados canónicos que el sistema mapea desde archivos CSV o libros de Excel:

- `asignatura`: Nombre de la materia (Obligatoria).
- `grupo`: Código o identificador de grupo (Obligatoria).
- `modalidad`: Modalidad de impartición (Presencial, Virtual, Libre, etc.).
- `creditos`: Créditos de la materia (si viene vacía en una fila, se infiere automáticamente de otra fila de la misma asignatura).
- `profesor`: Nombre del docente.
- `antecedentes`: Requisitos previos descritos en texto.
- `sala`: Aula o espacio asignado.
- Columnas por día: `lunes`, `martes`, `miercoles`, `jueves`, `viernes`, `sabado`, `domingo` (al menos un día con horario válido para agendar la opción).

---

## 4. Componentes y módulos clave

- **`src/App.tsx`**: Orquesta el estado global de la aplicación (materias disponibles/seleccionadas, archivos cargados, checklist de aprobadas, actividades manuales, modo colorido, switches de prerrequisitos y de sesiones asíncronas `markAsyncEnabled`, cola de mapeo de hojas Excel `pendingSheetQueue`), pie con el contador y el botón Lista Rápida, carga diferida de `GeneratorScreen`, aviso tras recargar la oferta (horarios no leídos, grupos que ya no están, cambios y traslapes nuevos), sincronización versionada en `localStorage` y disparo de exportaciones.
- **`src/components/Calendar.tsx`**: Contenedor principal del horario semanal con columna de horas fijas (7:00 a 21:00), elevación del estado `activeCell` y backdrop transparente global (`z-[60]`) que descarta menús abiertos al hacer clic fuera.
- **`src/components/DayColumn.tsx`**: Renderiza las celdas horarias de un día, gestiona el desplegable de opciones por celda y la posición absoluta de materias seleccionadas, agrupando actividades solapadas mediante `groupOverlappingActivities` en bloques con borde de advertencia (`.overlap-group-wrapper`).
- **`src/components/ActivityCard.tsx`**: Tarjeta visual de clase agendada; renderiza estilos Neón/Glassmorphism, botón de eliminación, selector de color flotante portaled, tooltip informativo de prerrequisitos y botón toggle de sesión asíncrona (icono WiFi) cuando `markAsyncEnabled` está activo.
- **`src/components/SubjectSelectionModal.tsx`**: Modal de "Selección Rápida" con buscador multi-campo (materia, grupo, profesor, sala, horario) para añadir o quitar materias en masa respetando exclusividades y conflictos con `activitiesConflict`.
- **`src/components/PrerequisiteChecklist.tsx`**: Modal de materias cursadas organizado por semestres mediante acordeón, con tarjetas seleccionables estilizadas y toggle switch estilo pill en cabeceras.
- **`src/components/SettingsModal.tsx`**: Diálogo de configuración accesible para activar o desactivar la exención de conflictos en materias con sesiones asíncronas (`markAsyncEnabled`).
- **`src/components/ManualActivityFormModal.tsx`**: Modal con formulario interactivo para registrar o editar materias y eventos personalizados con horarios diarios, créditos, profesor, aula y asignación de color.
- **`src/components/ExcelSheetDialog.tsx`**: Diálogo interactivo para elegir qué hojas de un archivo `.xlsx` importar usando filas de tarjetas seleccionables sin checkboxes nativos.
- **`src/components/ColumnMappingDialog.tsx`**: Modal lazy-loaded (`React.lazy`) para mapear columnas de archivos CSV no estándar o de hojas de Excel en cola (`pendingSheetQueue`), con selectors accesibles de Radix UI.
- **`src/components/ExportDropdown.tsx`**: Menú en el Header que centraliza la descarga en PDF de 2 páginas (`jsPDF`), impresión nativa (`window.print()`), imagen PNG, Excel multilámina (`xlsx-js-style`), calendario (`.ics`) y CSVs UTF-8 con BOM.
- **`src/components/ConfirmDialog.tsx`**: Modal estilizado de confirmación con variantes (`danger`, `warning`, `info`) para reemplazar llamadas bloqueantes a `window.confirm`.
- **`src/components/TourOrchestrator.tsx`**: Controlador del tutorial guiado interactivo en tres etapas ("welcome", "loaded", "color"), con apertura/cierre responsivo del drawer móvil y auto-supresión al detectar datos previos del usuario en el primer render.
- **`src/components/TourSpotlight.tsx`**: Máscara visual SVG/CSS que recorta un hueco con anillo de acento sobre el elemento del DOM enfocado por el tutorial.
- **`src/components/Uploader.tsx`**: Zona de carga drag-and-drop y selector de archivos CSV/Excel (`.csv`, `.xlsx`, `.xls`) con validación y feedback visual.
- **`src/utils/time.ts`**: Normalización y parseo de horarios ("16:00-18:00", "16.00-18.00", "1600-1800", "8:00 a.m. - 10:00 a.m."; `parseTimeRangesWithUnread` devuelve además lo que no entendió), cálculo de solapes horarios (`checkOverlap`), agrupación de sesiones por conectividad de traslape (`groupOverlappingActivities`, `getGroupTimeSpan`) y lógica de conflicto con exenciones asíncronas (`activitiesConflict`, `isConflictExemptActivity`).
- **`src/utils/manualActivities.ts`**: Creación, actualización, parseo y serialización de actividades manuales con identificador `manual:${crypto.randomUUID()}`.
- **`src/utils/export.ts`**: Módulo de exportación a PDF en 2 páginas (`jspdf` + `jspdf-autotable`), Calendario iCalendar `.ics` con reglas recurrentes `RRULE`, Excel multilámina (`xlsx-js-style`) y CSV UTF-8 con BOM.
- **`src/utils/csv.ts`**: Parseo de CSVs mediante PapaParse, remoción de caracteres BOM UTF-8 e inferencia de créditos entre filas de la misma asignatura.
- **`src/utils/columnMapping.ts`**: Mapeo fuzzy de encabezados, diccionarios de sinónimos canónicos y almacenamiento de firmas reconocidas en `localStorage`.
- **`src/utils/curriculum.ts`**: Verificación de prerrequisitos obligatorios y electivos contra `mallaCurricular.json` y alias en `aliasAsignaturas.ts`.
- **`src/utils/offerUpdate.ts`**: `applyOfferUpdate` reemplaza por completo un archivo vuelto a subir, actualiza las materias del calendario (conservando marcas asíncronas) y mantiene en él las que desaparecieron. Un archivo sin grupos válidos no vacía la oferta.
- **Generador:** sus módulos se describen en la sección 6.
- **`src/utils/storage.ts`**: Wrapper seguro de `localStorage` con versionado obligatorio (`SCHEMA_VERSION = 1`) y descarte de payloads sin formato válido.
- **`src/utils/tourStorage.ts`**: Persistencia y lectura de etapas vistas del tutorial interactivo.
- **`src/utils/colors.ts`**: Gestión de paleta Neón de 14 swatches, hashes deterministas por asignatura y precedencia de personalización de color.
- **`src/utils/dummy.ts`**: Stub liviano para sustitución de módulos nativos de Node.js (`fs`, `stream`, `crypto`) en el empaquetado del navegador.
- **`src/utils/excel.ts`**: Procesamiento lazy de libros Excel con conversión por hoja a CSV virtual.
- **`src/utils/progress.ts`**: Serialización de materias aprobadas a archivos `.json` para importar/exportar avance de carrera.

---

## 5. Lógica central (código real, no resumen)

### A. Filtrado de actividades disponibles por día/hora en el dropdown de cada celda

- **Archivo:** [`src/components/DayColumn.tsx`](file:///c:/Users/weded/antigravity/Horario-Acad%C3%A9mico/src/components/DayColumn.tsx#L75-L86) (Líneas 75 a 86)

```typescript
  const getAvailableForHour = (hour: number) => {
    const hourStart = hour * 60;
    const hourEnd = (hour + 1) * 60;
    const hourRange = { start: hourStart, end: hourEnd, originalText: '' };

    return availableActivities.filter(act => {
      if (!act.schedules.some(s => s.day === day && checkOverlap(s.timeRange, hourRange))) return false;
      if (selectedActivities.some(sa => sa.id === act.id)) return false;
      if (selectedActivities.some(sa => sa.asignatura === act.asignatura)) return false;
      return true;
    });
  };
```

---

### B. Fusión visual de celdas y agrupamiento de actividades solapadas

Cuando una actividad ocupa más de una hora, se calcula su porcentaje de inicio y duración respecto al día completo (15 horas: 7:00 a 21:00). Si existen actividades que se solapan en horario (por ejemplo, sesiones asíncronas exentas), se agrupan mediante `groupOverlappingActivities` y se renderizan dentro de un contenedor `.overlap-group-wrapper` con borde rojo de alerta y distribución flex vertical:

- **Archivo:** [`src/components/DayColumn.tsx`](file:///c:/Users/weded/antigravity/Horario-Acad%C3%A9mico/src/components/DayColumn.tsx#L212-L289) (Líneas 212 a 289)

```typescript
        {/* Selected Activities rendered absolutely, agrupadas por solape */}
        {groupOverlappingActivities(activitiesForThisDay).map((group) => {
          const calendarStartOffset = 7 * 60; // 07:00 AM
          const totalCalendarMinutes = 15 * 60; // 15 horas (07:00 a 21:00)

          if (group.length === 1) {
            const { activity, schedule } = group[0];
            const topMinutes = schedule.timeRange.start - calendarStartOffset;
            const durationMinutes = schedule.timeRange.end - schedule.timeRange.start;
            const topPercent = (topMinutes / totalCalendarMinutes) * 100;
            const heightPercent = (durationMinutes / totalCalendarMinutes) * 100;

            return (
              <div
                key={`${activity.id}::${schedule.day}::${schedule.timeRange.start}::${schedule.timeRange.end}`}
                className="absolute left-0 right-0 z-10 hover:z-[60] focus-within:z-[60] has-[.active-card]:z-[60] px-1"
                style={{
                  top: `${topPercent}%`,
                  height: `${heightPercent}%`,
                }}
              >
                <ActivityCard
                  activity={activity}
                  schedule={schedule}
                  onRemove={onRemoveActivity}
                  materiasCompletadas={materiasCompletadas}
                  showAntecedentes={showAntecedentes}
                  colorOverrides={colorOverrides}
                  onColorChange={onColorChange}
                  useColorfulMode={useColorfulMode}
                  markAsyncEnabled={markAsyncEnabled}
                  onToggleAsync={onToggleAsync}
                />
              </div>
            );
          }

          // Grupo con 2 o más actividades solapadas: bloque combinado
          const span = getGroupTimeSpan(group);
          const topMinutes = span.start - calendarStartOffset;
          const durationMinutes = span.end - span.start;
          const topPercent = (topMinutes / totalCalendarMinutes) * 100;
          const heightPercent = (durationMinutes / totalCalendarMinutes) * 100;
          const groupKey = group.map(g => `${g.activity.id}::${g.schedule.day}::${g.schedule.timeRange.start}::${g.schedule.timeRange.end}`).join('|');

          return (
            <div
              key={groupKey}
              className="overlap-group-wrapper absolute left-0 right-0 z-10 hover:z-[60] focus-within:z-[60] has-[.active-card]:z-[60] px-1"
              style={{
                top: `${topPercent}%`,
                height: `${heightPercent}%`,
              }}
            >
              <div className="flex flex-col h-full w-full gap-0.5 border-2 border-[var(--color-danger)] rounded-md overflow-y-auto overflow-x-hidden">
                {group.map(({ activity, schedule }) => (
                  <div
                    key={`${activity.id}::${schedule.day}::${schedule.timeRange.start}::${schedule.timeRange.end}`}
                    className="flex-1 min-h-[58px]"
                  >
                    <ActivityCard
                      activity={activity}
                      schedule={schedule}
                      onRemove={onRemoveActivity}
                      materiasCompletadas={materiasCompletadas}
                      showAntecedentes={showAntecedentes}
                      colorOverrides={colorOverrides}
                      onColorChange={onColorChange}
                      useColorfulMode={useColorfulMode}
                      markAsyncEnabled={markAsyncEnabled}
                      onToggleAsync={onToggleAsync}
                    />
                  </div>
                ))}
              </div>
            </div>
          );
        })}
```

---

### C. Exclusividad de grupos/horarios (ocultar otras opciones de la misma Asignatura al elegir una)

La exclusividad se garantiza en dos niveles: en el filtrado base de opciones por celda, y en la resolución canónica de nombres de asignaturas dentro de `DayColumn.tsx` y `SubjectSelectionModal.tsx`.

1. **Filtrado base en celda:**
   - **Archivo:** [`src/components/DayColumn.tsx`](file:///c:/Users/weded/antigravity/Horario-Acad%C3%A9mico/src/components/DayColumn.tsx#L83) (Línea 83)
   ```typescript
   if (selectedActivities.some(sa => sa.asignatura === act.asignatura)) return false;
   ```

2. **Resolución canónica y bloqueo en dropdown de celda:**
   - **Archivo:** [`src/components/DayColumn.tsx`](file:///c:/Users/weded/antigravity/Horario-Acad%C3%A9mico/src/components/DayColumn.tsx#L52-L59) y [`#L156-L183`](file:///c:/Users/weded/antigravity/Horario-Acad%C3%A9mico/src/components/DayColumn.tsx#L156-L183) (Líneas 52 a 59 y 156 a 183)
   ```typescript
   // Creación del conjunto de asignaturas ya seleccionadas (por ID canónico o nombre en minúsculas)
   const selectedAsignaturas = useMemo(() => {
     const set = new Set<string>();
     selectedActivities.forEach(a => {
       const key = resolveMateriaId(a.asignatura) || a.asignatura.trim().toLowerCase();
       set.add(key);
     });
     return set;
   }, [selectedActivities]);

   // Verificación en el mapeo de opciones dentro del desplegable
   const actKey = resolveMateriaId(act.asignatura) || act.asignatura.trim().toLowerCase();
   const isSameSubjectSelected = selectedAsignaturas.has(actKey);
   ...
   onClick={(e) => {
     e.stopPropagation();
     if (isConflict || isApproved || isSameSubjectSelected) return;
     onSelectActivity(act);
     onCloseCell();
   }}
   ```

3. **Exclusividad en Lista Rápida (`SubjectSelectionModal.tsx`):**
   - **Archivo:** [`src/components/SubjectSelectionModal.tsx`](file:///c:/Users/weded/antigravity/Horario-Acad%C3%A9mico/src/components/SubjectSelectionModal.tsx#L45-L52) y [`#L135-L155`](file:///c:/Users/weded/antigravity/Horario-Acad%C3%A9mico/src/components/SubjectSelectionModal.tsx#L135-L155) (Líneas 45 a 52 y 135 a 155)
   ```typescript
   const isSelected = selectedIds.has(activity.id);
   const isOtraCatedraSeleccionada = !isSelected && selectedAsignaturas.has(materiaKey);
   ...
   const isDisabled = isOtraCatedraSeleccionada || isConflicting || isCompletada;
   ```

---

### D. Detección y bloqueo de conflictos de horario

- **Archivo:** [`src/utils/time.ts`](file:///c:/Users/weded/antigravity/Horario-Acad%C3%A9mico/src/utils/time.ts#L108-L123), [`#L167-L196`](file:///c:/Users/weded/antigravity/Horario-Acad%C3%A9mico/src/utils/time.ts#L167-L196), [`#L209-L263`](file:///c:/Users/weded/antigravity/Horario-Acad%C3%A9mico/src/utils/time.ts#L209-L263) y [`#L380-L400`](file:///c:/Users/weded/antigravity/Horario-Acad%C3%A9mico/src/utils/time.ts#L380-L400)

```typescript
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
```

---

### E. Guardado y recuperación en localStorage

- **Archivo:** [`src/utils/storage.ts`](file:///c:/Users/weded/antigravity/Horario-Acad%C3%A9mico/src/utils/storage.ts#L1-L49) (Líneas 1 a 49)

```typescript
export const SCHEMA_VERSION = 1;

interface VersionedPayload<T> {
  version: number;
  data: T;
}

export function loadFromStorage<T>(key: string, fallback: T): T {
  const raw = localStorage.getItem(key);
  if (!raw) return fallback;

  try {
    const parsed = JSON.parse(raw);

    // Formato anterior sin versión (o corrupto) → se descarta. NO se migra
    // automáticamente: preferimos perder el dato y regenerarlo (resubir CSV,
    // volver a marcar el checklist) a aceptar una forma que no podemos
    // verificar. Esto es intencional, no un descuido — no lo cambies sin
    // discutirlo primero.
    if (!parsed || typeof parsed !== 'object' || !('version' in parsed) || !('data' in parsed)) {
      console.warn(`[storage] "${key}" sin versión de esquema, se descarta.`);
      return fallback;
    }

    const versioned = parsed as VersionedPayload<T>;
    if (versioned.version !== SCHEMA_VERSION) {
      console.warn(`[storage] "${key}" con esquema desactualizado (v${versioned.version} ≠ v${SCHEMA_VERSION}), se descarta.`);
      return fallback;
    }

    // Si esperamos un array (el fallback lo es) pero lo guardado no lo es,
    // los datos están corruptos o fueron editados a mano — se descartan en
    // vez de dejar que el resto de la app truene al intentar usar .map()/.filter().
    if (Array.isArray(fallback) && !Array.isArray(versioned.data)) {
      console.warn(`[storage] "${key}" con forma inesperada (se esperaba un array), se descarta.`);
      return fallback;
    }

    return versioned.data;
  } catch (e) {
    console.error(`[storage] Error al leer "${key}" de localStorage`, e);
    return fallback;
  }
}

export function saveToStorage<T>(key: string, data: T): void {
  const payload: VersionedPayload<T> = { version: SCHEMA_VERSION, data };
  localStorage.setItem(key, JSON.stringify(payload));
}
```

---

## 6. Generador de horarios

Arma horarios sin traslapes a partir de la oferta cargada (incluidas las actividades personalizadas). Se abre con el botón **Generar horarios** de la barra lateral, deshabilitado si no hay actividades.

### Flujo

1. `App.tsx` carga `GeneratorScreen` con `React.lazy` y le pasa oferta, calendario, materias aprobadas y el switch de prerrequisitos.
2. **Paso 1, Materias** (`StepSubjects`): cada materia queda como No incluir, Obligatoria, Opcional o Grupo fijo. Aquí se indican cuántas opcionales incluir y los créditos mínimos y máximos. Con prerrequisitos activos se pueden marcar en bloque las disponibles como opcionales.
3. **Paso 2, Restricciones** (`StepRestrictions`): inicio y cierre, bloqueos por día y el interruptor `asyncCounts`.
4. **Paso 3, Preferencias** (`StepPreferences`): orden de criterios, tolerancia (15, 30 o 60 min), variedad y profesores (preferido, penalizado o excluido).
5. `buildGeneratorRequest` (`generatorConfig.ts`) convierte la configuración en la entrada del motor y las preferencias de ranking.
6. `GeneratorScreen` crea el worker, que llama a `generateSchedules`. Cada horario válido pasa al momento al ranker (`createRanker`, o `createDiverseRanker` si hay variedad). Cancelar o cerrar termina el worker.
7. `GeneratorResults` muestra hasta 5 opciones. **Aplicar al calendario** pide confirmación, **reemplaza** el calendario por la opción (conserva las marcas asíncronas) y vacía `dismissedCalendarIds`.

Los resultados de la última búsqueda se guardan solo en memoria (`App.tsx`) con una firma de la configuración, la oferta, el calendario y las aprobadas. Si algo de eso cambia, se descartan. Se pierden al recargar.

### Archivos

| Archivo | Contenido |
|---|---|
| `src/utils/generator.ts` | `generateSchedules`: filtros, backtracking (fijas y obligatorias primero, con menos grupos antes), poda por traslape y créditos, y diagnósticos (`sin_grupos`, `par_incompatible`, `opcionales_insuficientes`, `creditos`, `combinacion`). |
| `src/utils/generatorConfig.ts` | Tipos, valores por defecto, carga y guardado, `listAvailableSubjects`, `buildGeneratorRequest`, marcas asíncronas. |
| `src/utils/generatorSections.ts` | Secciones: Semestre N, Optativas, Libres, Personalizadas y Otras. |
| `src/utils/ranking.ts` | Métricas (entrada, huecos, días libres de lunes a sábado, puntaje de profesores), comparación y eliminación de opciones con igual firma. |
| `src/utils/diversity.ts` | Ranker con variedad. |
| `src/workers/generator.worker.ts` | `runGeneratorWorkerTask`. |
| `src/components/generator/` | `GeneratorScreen`, `StepSubjects`, `StepRestrictions`, `StepPreferences`, `StateSelector`, `GeneratorResults`. |

Dos opciones con los mismos días, horas y materias cuentan como una sola aunque cambien de grupo o profesor: se conserva la mejor.

### Persistencia

Clave de `localStorage`: **`generatorConfig`** (`GENERATOR_CONFIG_STORAGE_KEY`), con el formato versionado de `storage.ts`. Campos: `subjects` (`key`, `tag`, `fixedActivityId`, `allowedActivityIds`), `optionalCount`, `minCredits`, `maxCredits`, `blocks`, `dayStart`, `dayEnd`, `asyncCounts`, `asyncMarks`, `professorPrefs`, `order`, `gapTolerance`, `varietyEnabled`, `varietyLevel`, `dismissedCalendarIds`, `collapsedSections`.

Valores por defecto: sin materias, 0 opcionales, orden entrada → huecos → días libres → profesores, tolerancia 60, `asyncCounts` y variedad apagados, nivel 1. **Reiniciar Calendario** no borra esta clave; dentro del generador, **Limpiar → Restablecer todo** la devuelve a los valores por defecto.

Al cambiar una marca asíncrona desde el calendario, `clearSavedAsyncMark` borra la guardada en el generador: manda la última decisión.

### Límites de búsqueda

| Constante | Valor | Efecto |
|---|---|---|
| `MAX_TIME_MS` | 5 000 ms | Corta la búsqueda. Se revisa cada 1 024 nodos y cada 256 horarios encontrados. |
| `MAX_NODES` | 5 000 000 | Corta la búsqueda. |
| `MAX_RESULTS` | 50 000 | **Solo aplica si `generateSchedules` se llama sin callback.** El worker siempre pasa uno, así que en la app no limita. |
| `MAX_RANKED_OPTIONS` | 5 | Opciones que se muestran. |
| `MAX_CANDIDATE_BUCKETS` | 5 000 | Candidatos que retiene el ranker con variedad. |

Si la búsqueda se corta, la pantalla avisa "Resultado parcial" (con opciones) o "No se terminó de buscar" (sin ellas) y no afirma una causa.

### Decisiones registradas

1. **Obligatorias y opcionales permiten elegir grupos; sin elegir, vale cualquiera.** Se guarda en `allowedActivityIds`.
2. **Lo que está en el calendario entra como fijo y se puede quitar.** "Quitar fijo" añade la actividad a `dismissedCalendarIds`; "Restaurar" la saca. Una fija del calendario marcada como opcional cuenta dentro de la cantidad de opcionales pedida.
3. **Inicio y cierre son límites; fijas y personalizadas quedan exentas.** Los bloqueos y los créditos sí les aplican; la exclusión de profesores no afecta a las fijas.
4. **"Entrada" es un criterio ordenable que usa el promedio diario y la misma tolerancia que los huecos.** Mide cuántos minutos después de `dayStart` empieza cada día, promedia y agrupa en bloques del tamaño de la tolerancia. Sin hora de inicio no actúa.
5. **La variedad es opcional, con niveles 1 a 3.** El nivel pide que las opciones difieran en esa cantidad de materias (hasta donde lo permitan las opcionales); si no hay materias que variar, pide 25, 50 o 75 % de sesiones distintas. La primera opción es siempre la mejor y, si faltan, se relaja la exigencia y se avisa.

### Matices del código respecto a estas decisiones

- **Decisión 1:** si **ninguno** de los grupos elegidos sigue en la oferta, la materia se **omite** (aunque sea obligatoria) y aparece en el aviso de materias no encontradas. El paso 1 no muestra ningún grupo marcado, como si valiera cualquiera. Se corrige poniendo la materia en "No incluir" y marcándola de nuevo.
- **Decisión 3:** en la métrica de Entrada, un día con solo fijas o personalizadas no cuenta, pero en un día mixto se mide la primera clase del día **aunque sea exenta**.
- **Decisión 4:** la tolerancia compara bloques fijos (`floor(valor / tolerancia)`), no diferencias: con 30 min, 29 y 31 no empatan. El paso 3 la titula "Tolerancia de huecos" y su texto no menciona Entrada.
- Con `asyncCounts` apagado, las sesiones asíncronas se ignoran en bloqueos, inicio/cierre, huecos, días libres y entrada. No cambia la regla de traslapes (`activitiesConflict`), y la variedad sí las cuenta.

---

## 7. Cambios respecto al plan original

- **Feature de Sesiones Asíncronas y Exención Selectiva de Conflictos (`activitiesConflict`, `isConflictExemptActivity`, `preserveAsyncMarks`, `SettingsModal.tsx`, `ActivityCard.tsx`):** Originalmente todo choque horario bloqueaba la selección o arrojaba error. Se implementó una lógica de excepción: un traslape queda exento si **al menos una de las dos sesiones** tiene `isAsync: true` **y al menos una de las dos actividades** es una Actividad Personalizada (`manual:`) o tiene modalidad `"Libre"`, sin importar en cuál de las dos esté la marca. Para habilitar la marcación de asíncronas en las tarjetas de actividad, se agregó el modal de ajustes `SettingsModal.tsx` con el switch `markAsyncEnabled`, persistido en `localStorage`. Al editar una actividad personalizada ya seleccionada, `preserveAsyncMarks` conserva las marcas `isAsync` de las sesiones cuyo día, hora de inicio y hora de fin no cambiaron, y el aviso de traslape evalúa conflictos con `activitiesConflict`.
- **Agrupamiento Visual de Solapes en Calendario (`groupOverlappingActivities`, `DayColumn.tsx`, `index.css`):** Cuando dos o más actividades coinciden en horario y día en el calendario (por ejemplo, por exención asíncrona), ya no se apilan de forma invisible una encima de otra. Se agrupan usando un algoritmo de conjuntos disjuntos (DSU) y se renderizan en un contenedor combinado `.overlap-group-wrapper` con borde rojo y distribución flex vertical. En modo exportación (`.exporting-mode`), se anula la altura porcentual fija forzando `height: auto !important` para que ninguna actividad quede recortada.
- **Supresión Inteligente del Tutorial para Usuarios Existentes (`TourOrchestrator.tsx`):** Se resolvió el comportamiento donde recargar la página en desarrollo o producción re-disparaba etapas del tutorial (especialmente la de colores). Al montar el orquestador, si ya existen materias disponibles o seleccionadas, se marcan automáticamente como vistas las etapas correspondientes en `tourStorage` evitando molestias.
- **Sustitución de Checkboxes Nativos por Tarjetas e Insumos Visuales Seleccionables (`PrerequisiteChecklist.tsx` / `ExcelSheetDialog.tsx`):** Se eliminaron los checkboxes nativos del navegador. En `PrerequisiteChecklist.tsx`, cada asignatura es una tarjeta interactiva con resalte en azul primario (`bg-[var(--color-primary-light)]`, `border-[var(--color-primary)]`), mientras que la acción masiva por semestre en la cabecera utiliza un toggle switch estilo pill deslizable. En `ExcelSheetDialog.tsx`, las hojas de Excel se seleccionan mediante filas tipo tarjeta con acento de borde lateral.
- **Creación y Edición de Materias/Eventos Personalizados (`ManualActivityFormModal.tsx` / `manualActivities.ts`):** Incorporación de un formulario modal completo para crear o editar actividades personalizadas directamente en la app con configuración por día, créditos, profesor, aula y coloración neón.
- **Renombrado y Marca Oficial ("Horario Interactivo"):** Actualización del título y branding general del sistema a "Horario Interactivo" en `index.html`, Header principal, `TourOrchestrator` y exportadores.
- **Elevación Hover y Posicionamiento Portaled (`ActivityCard.tsx` / `DayColumn.tsx`):** Unificación de elevación a `z-[60]` (`has-[.active-card]:z-[60]`). Tooltips y selectores de color se renderizan con `React.createPortal` calculando bordes dinámicos para abrirse hacia arriba si falta espacio inferior en pantalla.
- **Gestión Accesible de Cierre de Celdas (`Calendar.tsx` / `DayColumn.tsx`):** Elevación del estado `activeCell` a `Calendar.tsx` con un backdrop transparente (`fixed inset-0 z-[60]`) que intercepta clics fuera del menú para cerrarlo sin seleccionar accidentalmente otra celda.
- **Botón Lista Rápida en el pie (`App.tsx`):** Sustituye al botón flotante (FAB) con detección de scroll, que ya no existe.
- **Exportación a PDF Nativa y Vectorial en 2 Páginas (`exportToPDF`):** Descarga de PDF en formato A4 apaisado: Página 1 con captura visual en 2x usando `.exporting-mode` y Página 2 con tabla estructurada vectorial mediante `jspdf-autotable`.
- **Exportación a Calendario iCalendar (`.ics`):** Módulo de generación de eventos recurrentes semanales (`RRULE:FREQ=WEEKLY`) con UIDs únicos y descripción estructurada.
- **Modo de Impresión Nativo (`window.print()`):** Opción "Imprimir" con estilos `@media print` en `index.css`: `@page { margin: 5mm; size: landscape; }`, anulación de `height: 100vh` e higiene de márgenes.
- **Pipeline de Mapeo Continuo para Excel Multilámina (`pendingSheetQueue`):** Encolado automático de hojas pendientes que requieren mapeo de columnas en `pendingSheetQueue` con subtítulo `"Hoja: NombreHoja"`.
- **Inferencia automática de créditos entre filas (`csv.ts`):** Propagación de créditos entre filas de la misma materia cuando una fila carece del dato.
- **Sustitución de alertas nativas por `<ConfirmDialog />`:** Sustitución de `window.confirm` por un modal accesible con variantes de estilo.

---

## 8. Pendientes / incompleto

- **Comentarios TODO / FIXME en el código:** No existen comentarios `TODO` o `FIXME` en el código fuente actual.
- **El proyecto no tiene `@types/react`** (ni `@types/react-dom`): el lint revisa menos de lo que parece, porque lo que viene de React queda sin tipos. Además, `tsconfig.json` no activa `strict`.
- **Paletas de color:** siguen aplazadas.
- **Generador:** revisar los matices de la sección 6 (en especial, los grupos elegidos que desaparecen de la oferta).
- **`scratch/test_pdf_export_flow.mjs`** falla porque busca `PdfExportDialog.tsx`, eliminado antes de esta rama.
- **`scratch/verify_excel_floor_com.ps1`** puede quedarse colgado al exportar a PDF con Excel.
- **`scratch/` está en `.gitignore`:** las pruebas existen solo en la copia local.

---

## 9. Cómo correr el proyecto

### Instalación de dependencias

```powershell
npm install
```

### Iniciar servidor de desarrollo (puerto 3000)

```powershell
npm run dev
```

### Verificación estática de tipos (TypeScript Lint)

```powershell
npm run lint
```

### Compilar para producción

```powershell
npm run build
```

### Previsualizar build de producción

```powershell
npm run preview
```

### Ejecutar scripts de pruebas funcionales / integración y análisis (Runtime)

```powershell
npx tsx scratch/test_ics.ts
npx tsx scratch/test_generator.mjs
npx tsx scratch/test_generator_config.mjs
npx tsx scratch/test_generator_sections.mjs
npx tsx scratch/test_ranking.mjs
npx tsx scratch/test_diversity.mjs
npx tsx scratch/test_day_hours.mjs
npx tsx scratch/test_offer_update.mjs
npx tsx scratch/test_time_formats.mjs
npx tsx scratch/verify_generator_results.mjs
npx tsx scratch/verify_generator_step1.mjs
npx tsx scratch/verify_generator_steps23.mjs
# El resto de test_*.mjs y verify_*.mjs también corre con npx tsx.
# test_http_and_html.mjs requiere `npm run dev` activo.
npx tsx scratch/test_async_conflict.mjs
node scratch/test_real_ics.mjs
node scratch/verify_day_column.mjs
node scratch/verify_preserve_async.mjs
node scratch/test_grouping.mjs
node scratch/test_ui_flow.mjs
node scratch/test_http_and_html.mjs
node scratch/test_creditos_fallback.mjs
node scratch/test_uploader_accessibility.mjs
node scratch/test_excel.mjs
node scratch/test_matrix_excel.mjs
node scratch/test_pdf_export_flow.mjs
node scratch/test_manual_activities.mjs
node scratch/verify_components.mjs
node scratch/test-export.mjs
node scratch/analyze_report.mjs
```
