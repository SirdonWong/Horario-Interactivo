import React, { useState, useEffect, Suspense } from 'react';
import { Activity, LoadedFile, ActivitySchedule } from './types';
import { Uploader, PendingMappingFile, processFileAfterMapping, processCsvFiles } from './components/Uploader';
import { Calendar } from './components/Calendar';
const ColumnMappingDialog = React.lazy(() => 
  import('./components/ColumnMappingDialog').then(m => 
    ({ default: m.ColumnMappingDialog })
  )
);
import type { SavedGeneratorResults } from './components/generator/GeneratorScreen';
const GeneratorScreen = React.lazy(() =>
  import('./components/generator/GeneratorScreen').then(m => ({
    default: m.GeneratorScreen,
  }))
);
import { ExcelSheetDialog } from './components/ExcelSheetDialog';
import { Download, FileSpreadsheet, Trash2, Sun, Moon, Calendar as CalendarIcon, RotateCcw, AlertTriangle, Loader2, Menu, X, GraduationCap, Palette, HelpCircle, Info, Plus, Edit3, BookOpen, Settings, Sparkles } from 'lucide-react';
import { TourOrchestrator } from './components/TourOrchestrator';

import { loadFromStorage, saveToStorage } from './utils/storage';
import { loadManualActivities, saveManualActivities } from './utils/manualActivities';
import { activitiesConflict, formatWeeklySchedulesWithAsync, preserveAsyncMarks } from './utils/time';
import { applyOfferUpdate } from './utils/offerUpdate';
import { clearSavedAsyncMark } from './utils/generatorConfig';
import { ManualActivityFormModal } from './components/ManualActivityFormModal';
import { PrerequisiteChecklist } from './components/PrerequisiteChecklist';
import { ColumnMapping, fingerprintHeaders } from './utils/columnMapping';
import { ConfirmDialog } from './components/ConfirmDialog';
import { convertSheetToCSV } from './utils/excel';
import { AnimatePresence } from 'motion/react';
import { SubjectSelectionModal } from './components/SubjectSelectionModal';
import { ListPlus } from 'lucide-react';
import { ExportDropdown } from './components/ExportDropdown';
import { SettingsModal } from './components/SettingsModal';
import { exportToExcel, exportToCSV, exportToICS, exportToPDF } from './utils/export';
import { normalizeColorOverrideKey } from './utils/colors';

// Horario Interactivo Main App Component - Impeccable Design
export default function App() {

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('theme');
    if (saved === 'light' || saved === 'dark') return saved;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });

  const [isExporting, setIsExporting] = useState(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isPrerequisiteModalOpen, setIsPrerequisiteModalOpen] = useState(false);
  const [confirmState, setConfirmState] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    variant?: 'danger' | 'warning' | 'info';
    onConfirm: () => void;
  } | null>(null);

  const [isSubjectModalOpen, setIsSubjectModalOpen] = useState(false);
  const [manualTriggerSignal, setManualTriggerSignal] = useState(0);

  useEffect(() => {
    localStorage.setItem('theme', theme);
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [theme]);


  const toggleTheme = () => {
    setTheme(prev => (prev === 'light' ? 'dark' : 'light'));
  };

  const [availableActivities, setAvailableActivities] = useState<Activity[]>(() =>
    loadFromStorage<Activity[]>('availableActivities', [])
  );

  const [selectedActivities, setSelectedActivities] = useState<Activity[]>(() =>
    loadFromStorage<Activity[]>('selectedActivities', [])
  );

  const [loadedFiles, setLoadedFiles] = useState<LoadedFile[]>(() =>
    loadFromStorage<LoadedFile[]>('loadedFiles', [])
  );

  const [materiasCompletadas, setMateriasCompletadas] = useState<string[]>(() =>
    loadFromStorage<string[]>('materiasCompletadas', [])
  );
  const [showChecklist, setShowChecklist] = useState(false);
  const [showAntecedentes, setShowAntecedentes] = useState<boolean>(() =>
    loadFromStorage<boolean>('showAntecedentes', true)
  );
  const [colorOverrides, setColorOverrides] = useState<Record<string, string>>(() => {
    const raw = loadFromStorage<Record<string, string>>('colorOverrides', {});
    const migrated: Record<string, string> = {};
    for (const [key, value] of Object.entries(raw)) {
      migrated[normalizeColorOverrideKey(key)] = value;
    }
    return migrated;
  });
  const [pendingMapping, setPendingMapping] = useState<PendingMappingFile | null>(null);
  const [pendingSheetQueue, setPendingSheetQueue] = useState<File[]>([]);
  const [pendingExcel, setPendingExcel] = useState<{ file: File; sheets: string[] } | null>(null);
  const [csvUploadError, setCsvUploadError] = useState<string | null>(null);
  // Lo que conviene revisar tras la última carga de archivos
  const [offerNotice, setOfferNotice] = useState<{ changedIds: string[]; missingIds: string[]; unreadIds: string[] } | null>(null);
  const [useColorfulMode, setUseColorfulMode] = useState<boolean>(() =>
    loadFromStorage<boolean>('useColorfulMode', false)
  );

  const [manualActivities, setManualActivities] = useState<Activity[]>(() =>
    loadManualActivities()
  );
  const [manualActivityModalState, setManualActivityModalState] = useState<{ mode: 'create' | 'edit'; activity?: Activity } | null>(null);
  const [manualActivityConflictWarning, setManualActivityConflictWarning] = useState<string | null>(null);

  const [markAsyncEnabled, setMarkAsyncEnabled] = useState<boolean>(() =>
    loadFromStorage<boolean>('markAsyncEnabled', false)
  );
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [isGeneratorOpen, setIsGeneratorOpen] = useState(false);
  const [savedGeneratorResults, setSavedGeneratorResults] = useState<SavedGeneratorResults | null>(null);

  const isFirstRender = React.useRef(true);

  useEffect(() => {
    if (isFirstRender.current) return;
    saveToStorage('availableActivities', availableActivities);
  }, [availableActivities]);

  useEffect(() => {
    if (isFirstRender.current) return;
    saveToStorage('selectedActivities', selectedActivities);
  }, [selectedActivities]);

  useEffect(() => {
    if (isFirstRender.current) return;
    saveToStorage('loadedFiles', loadedFiles);
  }, [loadedFiles]);

  useEffect(() => {
    if (isFirstRender.current) return;
    saveToStorage('materiasCompletadas', materiasCompletadas);
  }, [materiasCompletadas]);

  useEffect(() => {
    if (isFirstRender.current) return;
    saveToStorage('colorOverrides', colorOverrides);
  }, [colorOverrides]);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    saveToStorage('showAntecedentes', showAntecedentes);
  }, [showAntecedentes]);

  useEffect(() => {
    if (isFirstRender.current) return;
    saveToStorage('useColorfulMode', useColorfulMode);
  }, [useColorfulMode]);

  useEffect(() => {
    if (isFirstRender.current) return;
    saveToStorage('markAsyncEnabled', markAsyncEnabled);
  }, [markAsyncEnabled]);

  useEffect(() => {
    if (isFirstRender.current) return;
    saveManualActivities(manualActivities);
  }, [manualActivities]);

  const handleColorChange = (asignatura: string, colorId: string) => {
    const key = normalizeColorOverrideKey(asignatura);
    setColorOverrides(prev => ({ ...prev, [key]: colorId }));
  };

  const materiasCompletadasSet = React.useMemo(() => new Set(materiasCompletadas), [materiasCompletadas]);

  const allAvailableActivities = React.useMemo(
    () => [...availableActivities, ...manualActivities],
    [availableActivities, manualActivities]
  );

  // Se recalcula con el calendario actual: cada línea desaparece al resolverse
  const offerNoticeLines = React.useMemo(() => {
    if (!offerNotice) return [];
    const label = (a: Activity) => `${a.asignatura} (Grupo ${a.grupo})`;
    const availableIds = new Set(availableActivities.map(a => a.id));
    const changed = selectedActivities.filter(a => offerNotice.changedIds.includes(a.id));
    const missing = selectedActivities.filter(
      a => offerNotice.missingIds.includes(a.id) && !availableIds.has(a.id)
    );
    const conflicts = new Set<string>();
    for (const a of changed) {
      for (const b of selectedActivities) {
        if (a.id !== b.id && activitiesConflict(a, b)) {
          conflicts.add([label(a), label(b)].sort().join(' y '));
        }
      }
    }
    const unread = availableActivities.filter(
      a => a.unreadSchedule && offerNotice.unreadIds.includes(a.id)
    );
    const lines: string[] = [];
    if (unread.length > 0) {
      const shown = unread.slice(0, 5).map(a => `${label(a)} — ${a.unreadSchedule!.join('; ')}`);
      const rest = unread.length - shown.length;
      lines.push(
        `No se pudo leer parte del horario, así que sus choques no se detectan: ${shown.join(' · ')}${rest > 0 ? ` y ${rest} más` : ''}.`
      );
    }
    if (missing.length > 0) {
      lines.push(`Ya no están en la oferta, pero siguen en tu calendario: ${missing.map(label).join(', ')}.`);
    }
    if (changed.length > 0) {
      lines.push(`Cambió el horario de: ${changed.map(label).join(', ')}.`);
    }
    if (conflicts.size > 0) {
      lines.push(`Ahora se traslapan: ${Array.from(conflicts).join('; ')}.`);
    }
    return lines;
  }, [offerNotice, availableActivities, selectedActivities]);

  const toggleMateriaCompletada = (materiaId: string) => {
    setMateriasCompletadas((prev) =>
      prev.includes(materiaId) ? prev.filter((id) => id !== materiaId) : [...prev, materiaId]
    );
  };

  // Una carga de varios archivos llama a handleDataLoaded varias veces desde el
  // mismo render: la referencia evita que cada archivo parta de datos viejos.
  const offerStateRef = React.useRef({ available: availableActivities, selected: selectedActivities });
  React.useLayoutEffect(() => {
    offerStateRef.current = { available: availableActivities, selected: selectedActivities };
  }, [availableActivities, selectedActivities]);

  const handleDataLoaded = (newActivities: Activity[], newFiles: LoadedFile[]) => {
    const { available, selected } = offerStateRef.current;
    const update = applyOfferUpdate(available, selected, newActivities, newFiles.map(f => f.name));
    offerStateRef.current = { available: update.available, selected: update.selected };
    setAvailableActivities(update.available);
    setSelectedActivities(update.selected);
    const unreadIds = newActivities.filter(a => a.unreadSchedule).map(a => a.id);
    if (update.changedIds.length > 0 || update.missingIds.length > 0 || unreadIds.length > 0) {
      setOfferNotice(prev => ({
        changedIds: [...(prev?.changedIds ?? []), ...update.changedIds],
        missingIds: [...(prev?.missingIds ?? []), ...update.missingIds],
        unreadIds: [...(prev?.unreadIds ?? []), ...unreadIds],
      }));
    }

    setLoadedFiles(prev => {
      const fileMap = new Map(prev.map(f => [f.name, f]));
      for (const nf of newFiles) {
        fileMap.set(nf.name, nf);
      }
      return Array.from(fileMap.values());
    });
  };

  const handleMappingNeeded = (pending: PendingMappingFile) => {
    setPendingMapping(pending);
  };

  const handleExcelSheetsNeeded = (file: File, sheets: string[]) => {
    setPendingExcel({ file, sheets });
  };

  const handleExcelConfirm = async (selectedSheets: string[]) => {
    if (!pendingExcel) return;
    setCsvUploadError(null);
    // Capturar referencia local antes de limpiar el estado
    const excelFile = pendingExcel.file;
    setPendingExcel(null);
    try {
      // Convertir TODAS las hojas seleccionadas a CSV virtuales de una vez
      // y construir un mapa de archivo virtual → nombre de hoja para el diálogo
      const virtualFiles: File[] = [];
      const sheetNameByFile = new Map<File, string>();
      for (const sheet of selectedSheets) {
        const virtualCsv = await convertSheetToCSV(excelFile, sheet);
        virtualFiles.push(virtualCsv);
        sheetNameByFile.set(virtualCsv, sheet);
      }

      await processCsvFiles(
        virtualFiles,
        () => setCsvUploadError(null),
        handleExcelSheetsNeeded,
        setCsvUploadError,
        handleDataLoaded,
        // Inyectar sheetName y cola restante en cada PendingMappingFile
        (pending) => {
          const idx = virtualFiles.indexOf(pending.file);
          setPendingSheetQueue(idx >= 0 ? virtualFiles.slice(idx + 1) : []);
          setPendingMapping({ ...pending, sheetName: sheetNameByFile.get(pending.file) });
        },
      );
    } catch (err: any) {
      console.error('Error processing Excel', err);
      setCsvUploadError(err.message || 'Hubo un error al extraer las hojas de Excel.');
    }
  };

  const handleExcelCancel = () => {
    setPendingExcel(null);
  };

  const handleMappingConfirm = async (mapping: ColumnMapping) => {
    if (!pendingMapping) return;
    setCsvUploadError(null);
    const queue = pendingSheetQueue;
    // Limpiar estado de mapeo y cola ANTES de procesar para evitar renders dobles
    setPendingMapping(null);
    setPendingSheetQueue([]);
    try {
      const fingerprint = fingerprintHeaders(pendingMapping.preview.headers);
      const savedMappings = loadFromStorage<Record<string, ColumnMapping>>('columnMappings', {});
      savedMappings[fingerprint] = mapping;
      saveToStorage('columnMappings', savedMappings);

      await processFileAfterMapping(pendingMapping.file, mapping, handleDataLoaded);

      // Reanudar las hojas restantes de la cola (si las hay)
      if (queue.length > 0) {
        await processCsvFiles(
          queue,
          () => setCsvUploadError(null),
          handleExcelSheetsNeeded,
          setCsvUploadError,
          handleDataLoaded,
          (pending) => {
            // Si hay más hojas que necesitan mapeo, mantener la cola actualizada
            const idx = queue.indexOf(pending.file);
            // Extraer el nombre de hoja del nombre del archivo virtual
            // (patrón: "FileName.xlsx - SheetName.csv")
            const rawName = pending.file.name;
            const dashIdx = rawName.indexOf(' - ');
            const sheetName = dashIdx >= 0
              ? rawName.slice(dashIdx + 3).replace(/\.csv$/i, '')
              : undefined;
            setPendingSheetQueue(idx >= 0 ? queue.slice(idx + 1) : []);
            setPendingMapping({ ...pending, sheetName });
          },
        );
      }
    } catch (err: any) {
      console.error('Error processing file after mapping', err);
      setCsvUploadError(err.message || 'Hubo un error al procesar el archivo.');
    }
  };

  const handleMappingCancel = () => {
    // Descartar tanto el mapeo pendiente como cualquier hoja restante en la cola
    setPendingMapping(null);
    setPendingSheetQueue([]);
  };

  const handleRemoveFile = (fileName: string) => {
    setConfirmState({
      isOpen: true,
      title: `¿Eliminar "${fileName}"?`,
      message: `Se eliminarán las materias asociadas a este archivo de tu oferta disponible.`,
      variant: 'danger',
      onConfirm: () => {
        setAvailableActivities(prev => prev.filter(a => a.sourceFile !== fileName));
        setSelectedActivities(prev => prev.filter(a => a.sourceFile !== fileName));
        setLoadedFiles(prev => prev.filter(f => f.name !== fileName));
        setConfirmState(null);
      },
    });
  };

  const handleSelectActivity = (activity: Activity) => {
    setSelectedActivities(prev => [...prev, activity]);
  };

  const handleRemoveActivity = (activityId: string) => {
    setSelectedActivities(prev => prev.filter(a => a.id !== activityId));
  };

  const handleReset = () => {
    setConfirmState({
      isOpen: true,
      title: '¿Reiniciar Horario Seleccionado?',
      message: 'Esta acción desmarcará todas las materias agregadas a tu calendario semanal.',
      variant: 'danger',
      onConfirm: () => {
        setSelectedActivities([]);
        setConfirmState(null);
      },
    });
  };

  const handleClearData = () => {
    setConfirmState({
      isOpen: true,
      title: '¿Limpiar Todo el Calendario y Archivos Cargados?',
      message: 'Se eliminarán todas las asignaturas cargadas y selecciones de tu sesión actual.',
      variant: 'danger',
      onConfirm: () => {
        setAvailableActivities([]);
        setSelectedActivities([]);
        setLoadedFiles([]);
        setConfirmState(null);
      },
    });
  };

  const handleOpenCreateManualActivity = () => {
    setManualActivityModalState({ mode: 'create' });
  };

  const handleOpenEditManualActivity = (activity: Activity) => {
    setManualActivityModalState({ mode: 'edit', activity });
  };

  const handleSaveManualActivity = (activity: Activity) => {
    if (manualActivityModalState?.mode === 'create') {
      setManualActivities(prev => [...prev, activity]);
    } else {
      setManualActivities(prev => prev.map(a => a.id === activity.id ? activity : a));
      
      const previousSelected = selectedActivities.find(a => a.id === activity.id);
      if (previousSelected) {
        const updatedActivity = preserveAsyncMarks(previousSelected, activity);
        setSelectedActivities(prev => prev.map(a => a.id === activity.id ? updatedActivity : a));
        
        const conflictingActivities = selectedActivities.filter(a => 
          a.id !== updatedActivity.id && activitiesConflict(updatedActivity, a)
        );
        
        if (conflictingActivities.length > 0) {
          const names = conflictingActivities.map(a => `${a.asignatura} (Grupo ${a.grupo})`);
          setManualActivityConflictWarning(`Traslape de horario entre "${updatedActivity.asignatura}" y: ${names.join(', ')}.`);
        } else {
          setManualActivityConflictWarning(null);
        }
      }
    }
    setManualActivityModalState(null);
  };

  const handleToggleAsync = (activityId: string, schedule: ActivitySchedule) => {
    clearSavedAsyncMark(activityId, schedule);
    setSelectedActivities(prev =>
      prev.map(a =>
        a.id !== activityId
          ? a
          : {
              ...a,
              schedules: a.schedules.map(s =>
                s === schedule ? { ...s, isAsync: !s.isAsync } : s
              ),
            }
      )
    );
  };

  const handleDeleteManualActivity = (activity: Activity) => {
    setConfirmState({
      isOpen: true,
      title: `¿Eliminar '${activity.asignatura}'?`,
      message: 'Esta actividad personalizada será eliminada de tu lista y del calendario si estaba seleccionada.',
      variant: 'danger',
      onConfirm: () => {
        setManualActivities(prev => prev.filter(a => a.id !== activity.id));
        setSelectedActivities(prev => prev.filter(a => a.id !== activity.id));
        setConfirmState(null);
      },
    });
  };

  const handleExport = async () => {
    const el = document.getElementById('calendar-export-area');
    if (!el || isExporting) return;
    setIsExporting(true);
    try {
      const { toPng } = await import('html-to-image');
      const isDark = document.documentElement.classList.contains('dark');

      const targetWidth = Math.max(1200, el.clientWidth);
      let exportNode = el;
      let tempContainer: HTMLDivElement | null = null;

      if (el.clientWidth < 1200) {
        tempContainer = document.createElement('div');
        tempContainer.style.position = 'absolute';
        tempContainer.style.left = '-9999px';
        tempContainer.style.top = '0';
        tempContainer.style.width = '1200px';
        // Use opacity 0 instead of visibility hidden, as visibility hidden sometimes causes html-to-image to skip rendering contents
        tempContainer.style.opacity = '0';
        tempContainer.style.pointerEvents = 'none';
        
        exportNode = el.cloneNode(true) as HTMLElement;
        exportNode.style.width = '1200px';
        exportNode.style.minWidth = '1200px';
        exportNode.style.height = 'max-content';
        
        tempContainer.appendChild(exportNode);
        document.body.appendChild(tempContainer);
        
        // Allow the browser to calculate layout/computed styles for the clone
        await new Promise(resolve => setTimeout(resolve, 50));
      }

      let dataUrl = '';
      try {
        exportNode.classList.add('exporting-mode');
        dataUrl = await toPng(exportNode, {
          backgroundColor: isDark ? '#111827' : '#ffffff',
          cacheBust: true,
          pixelRatio: 2,
          width: targetWidth,
        });
      } finally {
        exportNode.classList.remove('exporting-mode');
      }

      if (tempContainer) {
        document.body.removeChild(tempContainer);
      }

      const response = await fetch(dataUrl);
      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);

      const link = document.createElement('a');
      link.download = 'horario_interactivo.png';
      link.href = blobUrl;
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
    } catch (err) {
      console.error('Error exporting calendar', err);
      alert('Hubo un error al exportar el calendario.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportExcel = async () => {
    if (selectedActivities.length === 0) {
      setConfirmState({
        isOpen: true,
        title: 'Horario sin asignaturas',
        message: 'No has agregado ninguna asignatura al horario. ¿Deseas exportar la plantilla vacía a Excel?',
        variant: 'info',
        onConfirm: async () => {
          setConfirmState(null);
          await exportToExcel(selectedActivities);
        },
      });
      return;
    }
    await exportToExcel(selectedActivities);
  };

  const handleExportCsvMaterias = () => {
    if (selectedActivities.length === 0) {
      setConfirmState({
        isOpen: true,
        title: 'Horario sin asignaturas',
        message: 'No has agregado ninguna asignatura al horario. ¿Deseas exportar la lista de materias vacía?',
        variant: 'info',
        onConfirm: () => {
          setConfirmState(null);
          exportToCSV(selectedActivities, 'materias');
        },
      });
      return;
    }
    exportToCSV(selectedActivities, 'materias');
  };

  const handleExportCsvAgenda = () => {
    if (selectedActivities.length === 0) {
      setConfirmState({
        isOpen: true,
        title: 'Horario sin asignaturas',
        message: 'No has agregado ninguna asignatura al horario. ¿Deseas exportar la agenda vacía?',
        variant: 'info',
        onConfirm: () => {
          setConfirmState(null);
          exportToCSV(selectedActivities, 'agenda');
        },
      });
      return;
    }
    exportToCSV(selectedActivities, 'agenda');
  };

  const handleExportIcs = () => {
    if (selectedActivities.length === 0) {
      setConfirmState({
        isOpen: true,
        title: 'Horario sin asignaturas',
        message: 'No has agregado ninguna asignatura al horario. ¿Deseas exportar el calendario vacío?',
        variant: 'info',
        onConfirm: () => {
          setConfirmState(null);
          exportToICS(selectedActivities);
        },
      });
      return;
    }
    exportToICS(selectedActivities);
  };

  const handleExportPdf = async () => {
    try {
      await exportToPDF(selectedActivities);
    } catch (err) {
      console.error('Error exportando PDF', err);
      alert('Hubo un error al generar el PDF.');
    }
  };

  const totalCreditos = selectedActivities.reduce((acc, curr) => {
    const match = curr.creditos.match(/\d+/);
    return acc + (match ? parseInt(match[0], 10) : 0);
  }, 0);

  // Derived: any modal open (for TourOrchestrator)
  const anyModalOpen =
    pendingMapping !== null ||
    pendingExcel !== null ||
    isPrerequisiteModalOpen ||
    confirmState !== null ||
    isSubjectModalOpen ||
    manualActivityModalState !== null ||
    isSettingsModalOpen ||
    isGeneratorOpen;

  return (
    <div className="flex flex-col h-dvh w-full max-w-[100vw] bg-[var(--bg-app)] text-[var(--text-main)] font-sans overflow-hidden transition-colors duration-200 print-app-root">
      {/* Top Header */}
      <header className="flex items-center justify-between px-3 sm:px-6 py-3 sm:py-2 bg-[var(--bg-surface)] border-b border-[var(--border-subtle)] shrink-0 z-[85] shadow-[var(--shadow-sm)]">
        <div className="flex items-center space-x-1 sm:space-x-2.5 min-w-0 pr-1 sm:pr-2">
          {/* Mobile Sidebar Toggle Button */}
          <button
            onClick={() => setIsMobileSidebarOpen(prev => !prev)}
            className="p-2 sm:p-0 sm:w-8 sm:h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-main)] lg:hidden hover:border-[var(--border-strong)] transition-all shrink-0 flex items-center justify-center"
            aria-label="Abrir panel de opciones"
            title="Panel de opciones"
          >
            <Menu className="w-5 h-5 sm:w-4 sm:h-4" />
          </button>

          <img src="/favicon.svg" alt="Logo" className="w-6 h-6 sm:w-7 sm:h-7 shrink-0 select-none" />

          <div className="min-w-0">
            <h1 
              className="text-base sm:text-lg font-bold italic tracking-tight text-[var(--text-main)] leading-none truncate"
              style={{ fontFamily: "'SF Pro Display', 'SF Pro Text', -apple-system, BlinkMacSystemFont, 'Inter', 'Segoe UI', sans-serif" }}
            >
              Horario Interactivo
            </h1>
            <p className="hidden sm:block text-[11px] text-[var(--text-muted)] font-medium mt-1 truncate">
              Planificación y optimización
            </p>
          </div>
        </div>

        <div className="flex items-center space-x-1 sm:space-x-3">
          {/* Antecedentes Pill Toggle (Hidden on very small screens, visible in drawer) */}
          <button
            data-tour="prereq-toggle"
            onClick={() => setShowAntecedentes(prev => !prev)}
            className={`hidden lg:flex items-center space-x-2 text-xs font-medium cursor-pointer px-3.5 sm:h-8 rounded-lg border transition-all select-none ${
              showAntecedentes
                ? 'border-[var(--color-primary)] bg-[var(--color-primary-light)] text-[var(--color-primary)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-muted)] hover:text-[var(--text-main)] hover:border-[var(--border-strong)]'
            }`}
            aria-pressed={showAntecedentes}
            title="Validar Prerrequisitos"
          >
            <span>Validar Prerrequisitos</span>
          </button>

          {/* Colorful Mode Toggle Button */}
          <button
            onClick={() => setUseColorfulMode(prev => !prev)}
            className={`hidden sm:flex p-2 sm:p-0 sm:w-8 sm:h-8 rounded-lg border transition-all items-center justify-center ${
              useColorfulMode 
                ? "border-[var(--color-primary)] bg-[var(--color-primary-light)] text-[var(--color-primary)]" 
                : "border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-muted)] hover:text-[var(--text-main)] hover:border-[var(--border-strong)]"
            }`}
            title="Alternar colores automáticos"
            aria-label="Toggle colorful mode"
          >
            <Palette className={`w-5 h-5 sm:w-4 sm:h-4 ${useColorfulMode ? "opacity-100" : "opacity-70"}`} />
          </button>

          {/* Tutorial Help Button (desktop only) */}
          <button
            onClick={() => setManualTriggerSignal(prev => prev + 1)}
            className="hidden sm:flex p-2 sm:p-0 sm:w-8 sm:h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-muted)] hover:text-[var(--text-main)] hover:border-[var(--border-strong)] transition-all items-center justify-center"
            title="Ver tutorial"
            aria-label="Ver tutorial"
          >
            <HelpCircle className="w-5 h-5 sm:w-4 sm:h-4" />
          </button>

          {/* Settings Button (desktop only) */}
          <button
            onClick={() => setIsSettingsModalOpen(true)}
            className="hidden sm:flex p-2 sm:p-0 sm:w-8 sm:h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-muted)] hover:text-[var(--text-main)] hover:border-[var(--border-strong)] transition-all items-center justify-center"
            title="Configuración"
            aria-label="Configuración"
          >
            <Settings className="w-5 h-5 sm:w-4 sm:h-4" />
          </button>

          {/* Theme Toggle Button */}
          <button
            onClick={toggleTheme}
            className="p-2 sm:p-0 sm:w-8 sm:h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-main)] hover:border-[var(--border-strong)] transition-all flex items-center justify-center"
            title={`Cambiar a modo ${theme === 'dark' ? 'claro' : 'oscuro'}`}
            aria-label="Toggle theme"
          >
            {theme === 'dark' ? <Sun className="w-5 h-5 sm:w-4 sm:h-4 text-amber-400" /> : <Moon className="w-5 h-5 sm:w-4 sm:h-4 text-slate-600" />}
          </button>

          {/* Uploader Component */}
          <Uploader
            onDataLoaded={handleDataLoaded}
            onMappingNeeded={handleMappingNeeded}
            onExcelSheetsNeeded={handleExcelSheetsNeeded}
            onError={setCsvUploadError}
            onClearError={() => {
              setCsvUploadError(null);
              setOfferNotice(null);
            }}
          />

          {/* Export Dropdown */}
          {allAvailableActivities.length > 0 && (
            <ExportDropdown
              onExportPng={handleExport}
              onExportExcel={handleExportExcel}
              onExportCsvMaterias={handleExportCsvMaterias}
              onExportCsvAgenda={handleExportCsvAgenda}
              onExportPdf={handleExportPdf}
              onExportIcs={handleExportIcs}
              onPrint={() => window.print()}
              isExportingPng={isExporting}
            />
          )}
        </div>
      </header>

      {/* Main Container */}
      <div className="flex flex-1 overflow-hidden relative print-main-wrapper">
        {/* Mobile Backdrop Overlay */}
        {isMobileSidebarOpen && (
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs z-[90] lg:hidden"
            onClick={() => setIsMobileSidebarOpen(false)}
            aria-hidden="true"
          />
        )}

        {/* Left Sidebar (Static in Desktop, Sliding Drawer in Mobile) */}
        <aside className={`
          fixed inset-y-0 left-0 z-[100] w-80 max-w-[85vw] bg-[var(--bg-surface)] border-r border-[var(--border-subtle)] p-5 flex flex-col space-y-6 overflow-y-auto shrink-0 shadow-2xl transition-transform duration-300 ease-in-out
          ${isMobileSidebarOpen ? 'translate-x-0' : '-translate-x-full'}
          lg:translate-x-0 lg:static lg:w-72 lg:max-w-none lg:shadow-none lg:z-10
        `}>
          {/* Header Mobile Drawer Close Button */}
          <div className="flex items-center justify-between lg:hidden pb-2 border-b border-[var(--border-subtle)]">
            <span className="text-xs font-semibold text-[var(--text-main)]">Opciones y Resumen</span>
            <button
              onClick={() => setIsMobileSidebarOpen(false)}
              className="p-1 text-[var(--text-muted)] hover:text-[var(--text-main)] rounded-md"
              aria-label="Cerrar panel"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Mobile Pill Toggles inside Drawer */}
          <div className="lg:hidden pb-3 border-b border-[var(--border-subtle)] space-y-2">
            <button
              data-tour="prereq-toggle"
              onClick={() => setShowAntecedentes(prev => !prev)}
              className={`w-full flex items-center space-x-2 text-xs font-medium cursor-pointer p-2.5 rounded-lg border transition-all select-none ${
                showAntecedentes
                  ? 'border-[var(--color-primary)] bg-[var(--color-primary-light)] text-[var(--color-primary)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-muted)] hover:text-[var(--text-main)] hover:border-[var(--border-strong)]'
              }`}
              aria-pressed={showAntecedentes}
            >
              <span>Validar Prerrequisitos</span>
            </button>
            <button
              onClick={() => setUseColorfulMode(prev => !prev)}
              className={`w-full flex items-center space-x-2 text-xs font-medium cursor-pointer p-2.5 rounded-lg border transition-all select-none ${
                useColorfulMode
                  ? 'border-[var(--color-primary)] bg-[var(--color-primary-light)] text-[var(--color-primary)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-muted)] hover:text-[var(--text-main)] hover:border-[var(--border-strong)]'
              }`}
              aria-pressed={useColorfulMode}
            >
              <Palette className="w-3.5 h-3.5" />
              <span>Modo Colorido</span>
            </button>
            {/* Ver tutorial button (mobile drawer) */}
            <button
              onClick={() => {
                setIsMobileSidebarOpen(false);
                setManualTriggerSignal(prev => prev + 1);
              }}
              className="w-full text-left text-xs font-medium text-[var(--color-primary)] p-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] hover:border-[var(--border-strong)] transition-all"
            >
              Ver tutorial de nuevo
            </button>
            <button
              onClick={() => {
                setIsMobileSidebarOpen(false);
                setIsSettingsModalOpen(true);
              }}
              className="w-full text-left text-xs font-medium text-[var(--text-main)] p-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] hover:border-[var(--border-strong)] transition-all"
            >
              Configuración
            </button>
          </div>

          {/* Summary Cards */}
          <section>
            <h3 className="text-[11px] font-medium text-[var(--text-muted)] uppercase tracking-wider mb-3">
              Resumen del Horario
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div className="bg-[var(--bg-app)] p-3 rounded-lg border border-[var(--border-subtle)]">
                <p className="text-xl font-semibold text-[var(--text-main)]">{totalCreditos}</p>
                <p className="text-[11px] text-[var(--text-muted)] uppercase tracking-wider font-medium">Créditos</p>
              </div>
              <div className="bg-[var(--bg-app)] p-3 rounded-lg border border-[var(--border-subtle)]">
                <p className="text-xl font-semibold text-[var(--text-main)]">{selectedActivities.length}</p>
                <p className="text-[11px] text-[var(--text-muted)] uppercase tracking-wider font-medium">Materias</p>
              </div>
            </div>
          </section>

          {/* Files List */}
          <section className="flex-1 space-y-4">
            <div>
              <div className="flex items-center justify-between mb-2.5">
                <h3 className="text-[11px] font-medium text-[var(--text-muted)] uppercase tracking-wider">
                  Archivos cargados ({loadedFiles.length})
                </h3>
                {loadedFiles.length > 0 && (
                  <button
                    onClick={handleClearData}
                    className="text-[11px] text-[var(--color-danger-text)] font-medium hover:underline"
                  >
                    Borrar todos
                  </button>
                )}
              </div>

              {loadedFiles.length > 0 ? (
                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {loadedFiles.map(file => (
                    <div
                      key={file.id}
                      className="bg-[var(--bg-app)] border border-[var(--border-subtle)] p-2.5 rounded-lg flex items-center justify-between group transition-colors"
                    >
                      <div className="flex items-center space-x-2 overflow-hidden">
                        <FileSpreadsheet className="w-4 h-4 text-[var(--color-primary)] shrink-0" />
                        <div className="overflow-hidden">
                          <p className="text-xs font-medium text-[var(--text-main)] truncate" title={file.name}>
                            {file.name}
                          </p>
                          <p className="text-[11px] text-[var(--text-muted)]">
                            {file.count} opciones
                          </p>
                        </div>
                      </div>
                      <button
                        onClick={() => handleRemoveFile(file.name)}
                        className="text-[var(--text-muted)] hover:text-[var(--color-danger-text)] p-1 rounded transition-colors shrink-0"
                        title={`Eliminar ${file.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-[var(--text-muted)] bg-[var(--bg-app)] border border-[var(--border-subtle)] p-3 rounded-lg flex items-center space-x-2">
                  <FileSpreadsheet className="w-4 h-4 shrink-0" />
                  <span>Sin archivos cargados</span>
                </div>
              )}

              {csvUploadError && (
                <div className="mt-2.5 flex items-start justify-between gap-2 bg-red-500/10 border border-red-500/20 rounded-lg p-2.5 text-xs text-[var(--color-danger-text)]">
                  <p className="leading-snug">{csvUploadError}</p>
                  <button
                    onClick={() => setCsvUploadError(null)}
                    className="shrink-0 font-semibold"
                  >
                    ×
                  </button>
                </div>
              )}

              {/* Prerequisite History Card Button */}
              {showAntecedentes && (
                <div className="mt-4">
                  <button
                    onClick={() => setIsPrerequisiteModalOpen(true)}
                    className="w-full p-3 bg-[var(--bg-app)] text-[var(--text-main)] rounded-lg text-xs font-medium hover:border-[var(--border-strong)] transition-all border border-[var(--border-subtle)] flex items-center justify-between group"
                  >
                    <div className="flex items-center space-x-2.5">
                      <GraduationCap className="w-4 h-4 text-[var(--color-primary)] shrink-0" />
                      <div className="text-left">
                        <span className="block font-medium">Prerrequisitos</span>
                        <span className="block text-[11px] text-[var(--text-muted)] mt-0.5">
                          {materiasCompletadasSet.size} materias aprobadas
                        </span>
                      </div>
                    </div>
                    <span className="text-[11px] text-[var(--color-primary)] font-medium group-hover:underline">
                      Gestionar →
                    </span>
                  </button>
                </div>
              )}

              {/* Generar horarios Button */}
              <div className="mt-3">
                <button
                  onClick={() => {
                    setIsMobileSidebarOpen(false);
                    setIsGeneratorOpen(true);
                  }}
                  disabled={allAvailableActivities.length === 0}
                  className="w-full p-3 bg-[var(--color-primary-light)] text-[var(--color-primary)] rounded-lg text-xs font-semibold border border-[var(--color-primary)]/30 hover:border-[var(--color-primary)] transition-all flex items-center justify-between group disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:border-[var(--color-primary)]/30"
                >
                  <div className="flex items-center space-x-2.5 min-w-0">
                    <Sparkles className="w-4 h-4 shrink-0" />
                    <span className="truncate">Generar horarios</span>
                  </div>
                  <span className="text-[11px] font-medium group-hover:underline shrink-0">
                    Abrir →
                  </span>
                </button>
              </div>
            </div>

            {/* Actividades Personalizadas */}
            <div>
              <div className="flex items-center justify-between mb-2.5">
                <h3 className="text-[11px] font-medium text-[var(--text-muted)] uppercase tracking-wider flex items-center space-x-1.5">
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Actividades Personalizadas ({manualActivities.length})</span>
                </h3>
                <button
                  onClick={handleOpenCreateManualActivity}
                  className="text-[11px] text-[var(--color-primary)] font-medium hover:underline flex items-center space-x-1"
                >
                  <Plus className="w-3 h-3" />
                  <span>Agregar</span>
                </button>
              </div>

              {manualActivityConflictWarning && (
                <div className="mb-2.5 flex items-start justify-between gap-2 bg-red-500/10 border border-red-500/20 rounded-lg p-2.5 text-xs text-[var(--color-danger-text)]">
                  <p className="leading-snug">{manualActivityConflictWarning}</p>
                  <button
                    onClick={() => setManualActivityConflictWarning(null)}
                    className="shrink-0 font-semibold"
                  >
                    ×
                  </button>
                </div>
              )}

              {manualActivities.length > 0 ? (
                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {manualActivities.map(activity => (
                    <div
                      key={activity.id}
                      className="bg-[var(--bg-app)] border border-[var(--border-subtle)] p-2.5 rounded-lg flex items-center justify-between group transition-colors"
                    >
                      <div className="flex flex-col overflow-hidden mr-2">
                        <p className="text-xs font-medium text-[var(--text-main)] truncate" title={activity.asignatura}>
                          {activity.asignatura}
                        </p>
                        <p className="text-[11px] text-[var(--text-muted)] truncate">
                          {activity.grupo} • {activity.horarioTexto || 'Sin horario'}
                        </p>
                      </div>
                      <div className="flex items-center space-x-1 shrink-0">
                        <button
                          onClick={() => handleOpenEditManualActivity(activity)}
                          className="text-[var(--text-muted)] hover:text-[var(--text-main)] p-1 rounded transition-colors"
                          title="Editar actividad"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleDeleteManualActivity(activity)}
                          className="text-[var(--text-muted)] hover:text-[var(--color-danger-text)] p-1 rounded transition-colors"
                          title="Eliminar actividad"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-[var(--text-muted)] bg-[var(--bg-app)] border border-[var(--border-subtle)] p-3 rounded-lg flex items-center space-x-2">
                  <BookOpen className="w-4 h-4 shrink-0 opacity-50" />
                  <span>Sin actividades personalizadas</span>
                </div>
              )}
            </div>
          </section>

          {/* Reset Action */}
          {selectedActivities.length > 0 && (
            <section className="pt-4 border-t border-[var(--border-subtle)] mt-auto">
              <button
                onClick={handleReset}
                className="w-full py-2 border border-red-500/30 text-[var(--color-danger-text)] rounded-lg text-xs font-medium hover:bg-red-500/10 transition-colors flex items-center justify-center space-x-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reiniciar Calendario</span>
              </button>
            </section>
          )}
        </aside>

        {/* Main Content Area */}
        <main className="flex-1 min-w-0 bg-[var(--bg-app)] p-2.5 sm:p-4 overflow-hidden flex flex-col">
          {offerNoticeLines.length > 0 && (
            <div
              role="status"
              className="print:hidden mb-2.5 shrink-0 max-h-40 short:max-h-24 overflow-y-auto flex items-start gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 pl-3 pr-1 py-1 text-xs text-[var(--color-warning-text)]"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-2" />
              <div className="min-w-0 flex-1 py-1.5 space-y-0.5 leading-snug break-words">
                <p className="font-semibold">Revisa la oferta que cargaste</p>
                {offerNoticeLines.map(line => <p key={line}>{line}</p>)}
              </div>
              <button
                type="button"
                onClick={() => setOfferNotice(null)}
                className="w-8 h-8 max-sm:w-11 max-sm:h-11 pointer-coarse:w-11 pointer-coarse:h-11 shrink-0 inline-flex items-center justify-center rounded-lg hover:bg-amber-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]"
                aria-label="Cerrar aviso"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
          {allAvailableActivities.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center p-6 sm:p-8 border border-dashed border-[var(--border-strong)] rounded-xl bg-[var(--bg-surface)]">
              <div className="w-12 h-12 rounded-full bg-[var(--color-primary-light)] flex items-center justify-center text-[var(--color-primary)] mb-4">
                <CalendarIcon className="w-6 h-6" />
              </div>
              <h3 className="text-base font-semibold text-[var(--text-main)] mb-1">
                Comienza cargando tu oferta académica
              </h3>
              <p className="text-xs text-[var(--text-muted)] max-w-md sm:max-w-lg mb-5">
                Sube uno o varios archivos (<span className="font-medium text-[var(--text-main)]">.csv</span> o <span className="font-medium text-[var(--text-main)]">.xlsx</span>) con las asignaturas disponibles para armar tu horario.
              </p>
              <div className="bg-[var(--bg-app)] border border-[var(--border-subtle)] rounded-lg p-3 max-w-md sm:max-w-lg text-left flex items-start space-x-2.5 text-xs text-[var(--text-muted)] shadow-sm">
                <Info className="w-4 h-4 text-[var(--color-primary)] shrink-0 mt-0.5" />
                <p className="leading-normal">
                  <strong className="font-semibold text-[var(--text-main)]">Nota sobre archivos CSV:</strong> Si subes un archivo CSV en español, asegúrate de guardarlo con codificación <span className="font-semibold text-[var(--text-main)]">UTF-8</span> para evitar problemas de lectura en nombres de materias y profesores con acentos.
                </p>
              </div>
            </div>
          ) : (
            <Calendar
              availableActivities={allAvailableActivities}
              selectedActivities={selectedActivities}
              onSelectActivity={handleSelectActivity}
              onRemoveActivity={handleRemoveActivity}
              materiasCompletadas={materiasCompletadasSet}
              showAntecedentes={showAntecedentes}
              colorOverrides={colorOverrides}
              onColorChange={handleColorChange}
              useColorfulMode={useColorfulMode}
              markAsyncEnabled={markAsyncEnabled}
              onToggleAsync={handleToggleAsync}
            />
          )}
        </main>
      </div>

      {/* Footer: estado y acceso a la lista rápida */}
      <footer className="bg-[var(--bg-surface)] border-t border-[var(--border-subtle)] px-3 sm:px-6 py-1.5 min-h-9 flex justify-between items-center gap-3 text-xs text-[var(--text-muted)] shrink-0 z-20">
        <div className="flex flex-wrap gap-x-2 min-w-0">
          <span className="whitespace-nowrap">
            {allAvailableActivities.length} <span className="max-sm:hidden">actividades </span>disponibles
          </span>
          <span aria-hidden="true">•</span>
          <span className="whitespace-nowrap">{selectedActivities.length} {selectedActivities.length === 1 ? 'seleccionada' : 'seleccionadas'}</span>
        </div>
        {allAvailableActivities.length > 0 && (
          <button
            type="button"
            data-tour="fab-quick-select"
            onClick={() => setIsSubjectModalOpen(true)}
            className="h-8 max-sm:h-11 pointer-coarse:h-11 inline-flex items-center gap-2 px-3.5 rounded-lg bg-[var(--color-primary-solid)] text-white text-xs font-medium whitespace-nowrap hover:bg-[var(--color-primary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-surface)] transition-colors shrink-0 cursor-pointer"
          >
            <ListPlus className="w-4 h-4 shrink-0" />
            <span>Lista Rápida</span>
          </button>
        )}
      </footer>

      <AnimatePresence>
        {pendingMapping && (
          <Suspense key={pendingMapping.file.name} fallback={
            <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-[200] p-4 select-none">
              <Loader2 className="w-10 h-10 text-[var(--color-primary)] animate-spin" />
            </div>
          }>
            <ColumnMappingDialog
              headers={pendingMapping.preview.headers}
              sampleRows={pendingMapping.preview.sampleRows}
              initialMapping={pendingMapping.initialMapping}
              fileName={pendingMapping.file.name}
              sheetName={pendingMapping.sheetName}
              onConfirm={handleMappingConfirm}
              onCancel={handleMappingCancel}
            />
          </Suspense>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {pendingExcel && (
          <ExcelSheetDialog
            fileName={pendingExcel.file.name}
            sheets={pendingExcel.sheets}
            onConfirm={handleExcelConfirm}
            onCancel={handleExcelCancel}
          />
        )}
      </AnimatePresence>

      {/* Prerequisite Checklist Popup Modal */}
      <PrerequisiteChecklist
        isOpen={isPrerequisiteModalOpen}
        onClose={() => setIsPrerequisiteModalOpen(false)}
        completadas={materiasCompletadasSet}
        onToggle={toggleMateriaCompletada}
        onImportProgress={(ids) => setMateriasCompletadas(ids)}
      />

      {/* Global Action Confirmation Dialog */}
      {confirmState && (
        <ConfirmDialog
          isOpen={confirmState.isOpen}
          title={confirmState.title}
          message={confirmState.message}
          variant={confirmState.variant}
          onConfirm={confirmState.onConfirm}
          onCancel={() => setConfirmState(null)}
        />
      )}

      {/* Guided Tour Orchestrator */}
      <TourOrchestrator
        hasAvailableActivities={allAvailableActivities.length > 0}
        hasSelectedActivities={selectedActivities.length > 0}
        anyModalOpen={anyModalOpen}
        manualTriggerSignal={manualTriggerSignal}
        isMobileSidebarOpen={isMobileSidebarOpen}
        setIsMobileSidebarOpen={setIsMobileSidebarOpen}
      />

      <SubjectSelectionModal
        isOpen={isSubjectModalOpen}
        onClose={() => setIsSubjectModalOpen(false)}
        availableActivities={allAvailableActivities}
        selectedActivities={selectedActivities}
        materiasCompletadas={materiasCompletadasSet}
        showAntecedentes={showAntecedentes}
        onSelectActivity={handleSelectActivity}
        onRemoveActivity={handleRemoveActivity}
      />

      {/* Tabla de materias — exclusiva para window.print() */}
      {selectedActivities.length > 0 && (
        <div className="print-only-subjects" style={{ display: 'none' }} aria-hidden="true">
          <div style={{ backgroundColor: '#ffffff', width: '100%', maxWidth: '100%', boxSizing: 'border-box' }}>
            <div style={{ marginBottom: '24px' }}>
              <h2 style={{ fontSize: '20px', fontWeight: 'bold', color: '#0f172a', borderBottom: '2px solid #cbd5e1', paddingBottom: '8px' }}>
                Resumen del Horario y Asignaturas Inscritas
              </h2>
              <div style={{ display: 'flex', gap: '24px', marginTop: '12px', fontSize: '14px', fontWeight: '500', color: '#334155' }}>
                <p><span style={{ fontWeight: 'bold', color: '#0f172a' }}>
                  {selectedActivities.reduce((acc, curr) => acc + (parseInt(curr.creditos, 10) || 0), 0)}
                </span> Créditos Totales</p>
                <p><span style={{ fontWeight: 'bold', color: '#0f172a' }}>{selectedActivities.length}</span> Materias</p>
              </div>
            </div>
            <table style={{ width: '100%', textAlign: 'left', borderCollapse: 'collapse', fontSize: '13px', color: '#334155' }}>
              <thead>
                <tr style={{ borderBottom: '2px solid #94a3b8' }}>
                  <th style={{ padding: '8px 12px', fontWeight: '600' }}>Asignatura</th>
                  <th style={{ padding: '8px 12px', fontWeight: '600' }}>Grupo</th>
                  <th style={{ padding: '8px 12px', fontWeight: '600' }}>Créditos</th>
                  <th style={{ padding: '8px 12px', fontWeight: '600' }}>Profesor</th>
                  <th style={{ padding: '8px 12px', fontWeight: '600' }}>Horario</th>
                  <th style={{ padding: '8px 12px', fontWeight: '600' }}>Sala</th>
                </tr>
              </thead>
              <tbody>
                {selectedActivities.map((act) => (
                  <tr key={act.id} style={{ borderBottom: '1px solid #e2e8f0' }}>
                    <td style={{ padding: '8px 12px', fontWeight: '500' }}>{act.asignatura}</td>
                    <td style={{ padding: '8px 12px' }}>{act.grupo}</td>
                    <td style={{ padding: '8px 12px' }}>{act.creditos || '-'}</td>
                    <td style={{ padding: '8px 12px' }}>{act.profesor || '-'}</td>
                    <td style={{ padding: '8px 12px' }}>{formatWeeklySchedulesWithAsync(act.schedules) || '-'}</td>
                    <td style={{ padding: '8px 12px' }}>{act.sala || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ManualActivityFormModal
        isOpen={manualActivityModalState !== null}
        mode={manualActivityModalState?.mode ?? 'create'}
        initialActivity={manualActivityModalState?.activity}
        colorIndex={manualActivities.length}
        onSave={handleSaveManualActivity}
        onCancel={() => setManualActivityModalState(null)}
      />

      <SettingsModal
        isOpen={isSettingsModalOpen}
        onClose={() => setIsSettingsModalOpen(false)}
        markAsyncEnabled={markAsyncEnabled}
        onToggleMarkAsync={() => setMarkAsyncEnabled(prev => !prev)}
      />

      {isGeneratorOpen && (
        <Suspense
          fallback={
            <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-[200] p-4 select-none">
              <Loader2 className="w-10 h-10 text-[var(--color-primary)] animate-spin" />
            </div>
          }
        >
          <GeneratorScreen
            offer={allAvailableActivities}
            selected={selectedActivities}
            completadas={materiasCompletadasSet}
            showAntecedentes={showAntecedentes}
            savedResults={savedGeneratorResults}
            onSaveResults={setSavedGeneratorResults}
            onApply={(activities) => {
              const prevById = new Map<string, Activity>(
                selectedActivities.map((a) => [a.id, a])
              );
              const nextSelected = activities.map((act) => {
                const prev = prevById.get(act.id);
                const prevAsyncKeys = new Set<string>();
                if (prev) {
                  for (const ps of prev.schedules) {
                    if (ps.isAsync) {
                      prevAsyncKeys.add(
                        `${ps.day}::${ps.timeRange.start}::${ps.timeRange.end}`
                      );
                    }
                  }
                }
                return {
                  ...act,
                  schedules: act.schedules.map((s) => {
                    const key = `${s.day}::${s.timeRange.start}::${s.timeRange.end}`;
                    const isAsync =
                      s.isAsync !== undefined
                        ? s.isAsync
                        : prevAsyncKeys.has(key)
                          ? true
                          : undefined;
                    return {
                      ...s,
                      timeRange: { ...s.timeRange },
                      ...(isAsync !== undefined ? { isAsync } : {}),
                    };
                  }),
                };
              });
              setSelectedActivities(nextSelected);
              setManualActivityConflictWarning(null);
              setIsGeneratorOpen(false);
            }}
            onClose={() => setIsGeneratorOpen(false)}
          />
        </Suspense>
      )}
    </div>

  );
}




