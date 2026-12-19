import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  AlignCenter,
  AlignLeft,
  AlignRight,
  Ban,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Eye,
  FileDown,
  Grid3X3,
  GripVertical,
  Hash,
  Info,
  Layers,
  Loader2,
  Maximize2,
  Minus,
  Plus,
  Printer,
  RotateCcw,
  Rows3,
  Search,
  Sparkles,
  Trash2,
  Type,
  UserPlus,
  Users,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { AcademicYear, SchoolClass, Section, Student } from '../../types';
import { executePrint, exportToPdf } from '../../services/printService';
import { getStudentsForAcademicYear } from '../../utils/examSlipsUtils';
import { compareStudentsWithinSection } from '../../utils/adminSequenceUtils';
import {
  DEFAULT_SEATING_NUMBERING,
  DEFAULT_SEATING_TEXT_STYLE,
  EXAM_SLIP_NUMBERING_LABELS,
  ExamSlipNumberingMode,
  SEATING_FONT_OPTIONS,
  SEATING_PAPER_SIZE_OPTIONS,
  SeatingFontFamily,
  SeatingMapState,
  SeatingOrientation,
  SeatingPaperSize,
  SeatingSeqPosition,
  SeatingTextAlign,
  SeatingTextBox,
  SeatingVerticalAlign,
  assignStudentToSeat,
  autoFillAllColumnsFromSources,
  autoFillColumnFromSource,
  calculateSeatingMapMetrics,
  clearAllStudents,
  clearStudentFromSeat,
  computeSeatingSequences,
  createDefaultSeatingMapState,
  createSeatingTextBox,
  deriveSeatingColumns,
  findStudentSeatKey,
  getAssignedStudentIds,
  getClassesForSeatingYear,
  getSeatKey,
  getStudentsForColumnSource,
  groupColumnsByDesk,
  loadSeatingMapState,
  moveOrSwapSeat,
  parseSeatKey,
  resolveSeatingFontCss,
  saveSeatingMapState,
  setDeskCount,
  setDeskSeatsCount,
  toggleSeatBlocked,
} from '../../utils/seatingMapUtils';
import { formatNumeralString } from '../../utils/numberFormat';
import { SeatingMapDocument } from './SeatingMapDocument';

export interface SeatingMapSectionProps {
  academicYears: AcademicYear[];
  classes: SchoolClass[];
  sections: Section[];
  students: Student[];
}

const MM_TO_PX_96DPI = 3.7795275591;

/** Calm accent classes matching each desk index in both Light & Dark modes */
const DESK_UI_THEMES = [
  {
    border: 'border-emerald-200 dark:border-emerald-500/35',
    headerBg: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200',
    subBg: 'bg-emerald-50/40 dark:bg-emerald-500/5',
    chip: 'text-emerald-700 dark:text-emerald-300',
    cellAccent: 'border-t-2 border-t-emerald-400 dark:border-t-emerald-500/70',
  },
  {
    border: 'border-blue-200 dark:border-blue-500/35',
    headerBg: 'bg-blue-50 text-blue-800 dark:bg-blue-500/15 dark:text-blue-200',
    subBg: 'bg-blue-50/40 dark:bg-blue-500/5',
    chip: 'text-blue-700 dark:text-blue-300',
    cellAccent: 'border-t-2 border-t-blue-400 dark:border-t-blue-500/70',
  },
  {
    border: 'border-amber-200 dark:border-amber-500/35',
    headerBg: 'bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200',
    subBg: 'bg-amber-50/40 dark:bg-amber-500/5',
    chip: 'text-amber-700 dark:text-amber-300',
    cellAccent: 'border-t-2 border-t-amber-400 dark:border-t-amber-500/70',
  },
  {
    border: 'border-sky-200 dark:border-sky-500/35',
    headerBg: 'bg-sky-50 text-sky-800 dark:bg-sky-500/15 dark:text-sky-200',
    subBg: 'bg-sky-50/40 dark:bg-sky-500/5',
    chip: 'text-sky-700 dark:text-sky-300',
    cellAccent: 'border-t-2 border-t-sky-400 dark:border-t-sky-500/70',
  },
  {
    border: 'border-violet-200 dark:border-violet-500/35',
    headerBg: 'bg-violet-50 text-violet-800 dark:bg-violet-500/15 dark:text-violet-200',
    subBg: 'bg-violet-50/40 dark:bg-violet-500/5',
    chip: 'text-violet-700 dark:text-violet-300',
    cellAccent: 'border-t-2 border-t-violet-400 dark:border-t-violet-500/70',
  },
  {
    border: 'border-slate-300 dark:border-slate-600',
    headerBg: 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200',
    subBg: 'bg-slate-50/70 dark:bg-slate-800/40',
    chip: 'text-slate-700 dark:text-slate-300',
    cellAccent: 'border-t-2 border-t-slate-400 dark:border-t-slate-500',
  },
];

type DragPayload =
  | { source: 'pool'; studentId: string; label: string }
  | { source: 'seat'; fromKey: string; studentId: string; label: string };

type ActiveDrag = DragPayload & {
  clientX: number;
  clientY: number;
  hoverSeatKey: string | null;
  hoverBlocked: boolean;
};

export const SeatingMapSection: React.FC<SeatingMapSectionProps> = ({
  academicYears,
  classes,
  sections,
  students,
}) => {
  const defaultYearId = useMemo(() => {
    const active = academicYears.find((y) => y.isCurrent) || academicYears[0];
    return active?.id || '';
  }, [academicYears]);

  const [selectedYearId, setSelectedYearId] = useState<string>(defaultYearId);

  useEffect(() => {
    if (!selectedYearId && defaultYearId) {
      setSelectedYearId(defaultYearId);
    }
  }, [selectedYearId, defaultYearId]);

  // Independent persisted seating map state per academic year
  const [mapState, setMapState] = useState<SeatingMapState>(() =>
    defaultYearId ? loadSeatingMapState(defaultYearId) : createDefaultSeatingMapState()
  );
  const loadedYearRef = useRef<string>(defaultYearId);

  useEffect(() => {
    if (selectedYearId && selectedYearId !== loadedYearRef.current) {
      loadedYearRef.current = selectedYearId;
      setMapState(loadSeatingMapState(selectedYearId));
      setSelectedPoolStudentId(null);
      setStatusMessage(null);
    }
  }, [selectedYearId]);

  const updateMapState = (updater: (prev: SeatingMapState) => SeatingMapState) => {
    setMapState((prev) => {
      const next = updater(prev);
      if (selectedYearId) {
        saveSeatingMapState(selectedYearId, next);
      }
      return next;
    });
  };

  // Student pool search & filters
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [poolClassFilter, setPoolClassFilter] = useState<string>('');
  const [poolSectionFilter, setPoolSectionFilter] = useState<string>('');
  const [showUnassignedOnly, setShowUnassignedOnly] = useState<boolean>(false);
  const [selectedPoolStudentId, setSelectedPoolStudentId] = useState<string | null>(null);

  // Free text boxes selection & drag/resize state
  const [selectedTextBoxId, setSelectedTextBoxId] = useState<string | null>(null);
  const textBoxGestureRef = useRef<{
    kind: 'move' | 'resize';
    boxId: string;
    startX: number;
    startY: number;
    origXMm: number;
    origYMm: number;
    origWMm: number;
    origHMm: number;
  } | null>(null);

  // Preview, modals, & feedback
  const [workspaceView, setWorkspaceView] = useState<'arrange' | 'paper'>('arrange');
  const [isPrintPreviewOpen, setIsPrintPreviewOpen] = useState<boolean>(false);
  const [previewScale, setPreviewScale] = useState<number>(0.72);
  const [previewPageFilter, setPreviewPageFilter] = useState<'all' | number>('all');
  const [confirmClearOpen, setConfirmClearOpen] = useState<boolean>(false);
  const [isPrinting, setIsPrinting] = useState<boolean>(false);
  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  // Unified Pointer Drag & Drop state (Desktop, Electron, Tablet & Mobile)
  const [activeDrag, setActiveDrag] = useState<ActiveDrag | null>(null);
  const activeDragRef = useRef<ActiveDrag | null>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingLongPressRef = useRef<{
    startX: number;
    startY: number;
    payload: DragPayload;
  } | null>(null);
  const suppressClickRef = useRef<boolean>(false);

  // Offscreen unscaled 1:1 mm printable document ref
  const printDocumentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    activeDragRef.current = activeDrag;
  }, [activeDrag]);

  const fmt = (n: number | string) => formatNumeralString(String(n));

  // Derived read-only data for selected year
  const yearClasses = useMemo(
    () => getClassesForSeatingYear(classes, selectedYearId, defaultYearId),
    [classes, selectedYearId, defaultYearId]
  );

  const yearStudents = useMemo(
    () => getStudentsForAcademicYear(students, selectedYearId, defaultYearId),
    [students, selectedYearId, defaultYearId]
  );

  const studentsById = useMemo(() => {
    const map = new Map<string, Student>();
    yearStudents.forEach((s) => map.set(s.id, s));
    return map;
  }, [yearStudents]);

  const classNameById = useMemo(() => {
    const map = new Map<string, string>();
    classes.forEach((c) => map.set(c.id, c.name));
    return map;
  }, [classes]);

  const sectionNameById = useMemo(() => {
    const map = new Map<string, string>();
    sections.forEach((s) => map.set(s.id, s.name));
    return map;
  }, [sections]);

  const sectionsByClassId = useMemo(() => {
    const map = new Map<string, Section[]>();
    sections.forEach((s) => {
      const list = map.get(s.classId);
      if (list) list.push(s);
      else map.set(s.classId, [s]);
    });
    map.forEach((list) =>
      list.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ar'))
    );
    return map;
  }, [sections]);

  const columns = useMemo(
    () => deriveSeatingColumns(mapState.desks, mapState.columnSources, classes, sections),
    [mapState.desks, mapState.columnSources, classes, sections]
  );

  const deskGroups = useMemo(
    () => groupColumnsByDesk(mapState.desks, columns),
    [mapState.desks, columns]
  );

  const metrics = useMemo(
    () => calculateSeatingMapMetrics(mapState.layout, mapState.desks, mapState.rowCount),
    [mapState.layout, mapState.desks, mapState.rowCount]
  );

  const sequenceMap = useMemo(
    () =>
      computeSeatingSequences(
        mapState.desks,
        mapState.rowCount,
        mapState.cells,
        studentsById,
        mapState.numbering
      ),
    [mapState.desks, mapState.rowCount, mapState.cells, studentsById, mapState.numbering]
  );

  const previewScaleRef = useRef<number>(previewScale);
  const paperDimsRef = useRef({ widthMm: metrics.paperWidthMm, heightMm: metrics.paperHeightMm });
  useEffect(() => {
    previewScaleRef.current = previewScale;
  }, [previewScale]);
  useEffect(() => {
    paperDimsRef.current = { widthMm: metrics.paperWidthMm, heightMm: metrics.paperHeightMm };
  }, [metrics.paperWidthMm, metrics.paperHeightMm]);

  // Keep preview page filter valid when pages shrink
  useEffect(() => {
    if (previewPageFilter !== 'all' && previewPageFilter > metrics.totalPages) {
      setPreviewPageFilter('all');
    }
  }, [metrics.totalPages, previewPageFilter]);

  const assignedStudentIds = useMemo(
    () => getAssignedStudentIds(mapState.cells),
    [mapState.cells]
  );

  // Summary counts scoped to current grid dimensions
  const gridStats = useMemo(() => {
    const totalSeats = metrics.rowCount * metrics.columnCount;
    let placedCount = 0;
    let blockedCount = 0;
    for (let r = 0; r < metrics.rowCount; r++) {
      for (let c = 0; c < metrics.columnCount; c++) {
        const val = mapState.cells[getSeatKey(r, c)];
        if (val?.kind === 'blocked') blockedCount++;
        else if (val?.kind === 'student' && studentsById.has(val.studentId)) placedCount++;
      }
    }
    const emptyCount = Math.max(0, totalSeats - placedCount - blockedCount);
    return { totalSeats, placedCount, blockedCount, emptyCount };
  }, [mapState.cells, metrics.rowCount, metrics.columnCount, studentsById]);

  // Filtered student pool for manual assignment & Drag & Drop
  const filteredPoolStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return yearStudents
      .filter((stu) => {
        if (poolClassFilter && stu.classId !== poolClassFilter) return false;
        if (poolSectionFilter && (stu.sectionId || '') !== poolSectionFilter) return false;
        if (showUnassignedOnly && assignedStudentIds.has(stu.id)) return false;
        if (q && !(stu.name || '').toLowerCase().includes(q)) return false;
        return true;
      })
      .slice()
      .sort((a, b) => {
        const clsA = classNameById.get(a.classId) || '';
        const clsB = classNameById.get(b.classId) || '';
        const clsDiff = clsA.localeCompare(clsB, 'ar');
        if (clsDiff !== 0) return clsDiff;
        const secA = sectionNameById.get(a.sectionId || '') || '';
        const secB = sectionNameById.get(b.sectionId || '') || '';
        const secDiff = secA.localeCompare(secB, 'ar');
        if (secDiff !== 0) return secDiff;
        return compareStudentsWithinSection(a, b);
      });
  }, [
    yearStudents,
    poolClassFilter,
    poolSectionFilter,
    showUnassignedOnly,
    assignedStudentIds,
    searchQuery,
    classNameById,
    sectionNameById,
  ]);

  const formatSeatBadge = (seatKey: string): string => {
    const parsed = parseSeatKey(seatKey);
    if (!parsed) return '';
    const colMeta = columns[parsed.columnIndex];
    if (!colMeta) return `صف ${fmt(parsed.rowIndex + 1)} · عمود ${fmt(parsed.columnIndex + 1)}`;
    return `ر${fmt(colMeta.deskNumber)} ع${fmt(colMeta.columnNumber)} ص${fmt(parsed.rowIndex + 1)}`;
  };

  // Drag & Drop pointer handlers
  const mapCellsRef = useRef(mapState.cells);
  useEffect(() => {
    mapCellsRef.current = mapState.cells;
  }, [mapState.cells]);

  const clearLongPress = () => {
    if (longPressTimerRef.current !== null) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    pendingLongPressRef.current = null;
  };

  const detectSeatUnderPointer = (
    clientX: number,
    clientY: number
  ): { seatKey: string | null; isBlocked: boolean } => {
    if (typeof document === 'undefined' || typeof document.elementFromPoint !== 'function') {
      return { seatKey: null, isBlocked: false };
    }
    const hit = document.elementFromPoint(clientX, clientY) as HTMLElement | null;
    if (!hit) return { seatKey: null, isBlocked: false };
    const cellEl = hit.closest('[data-interactive-seat-key]') as HTMLElement | null;
    if (!cellEl) return { seatKey: null, isBlocked: false };
    const seatKey = cellEl.getAttribute('data-interactive-seat-key');
    if (!seatKey) return { seatKey: null, isBlocked: false };
    const isBlocked = mapCellsRef.current[seatKey]?.kind === 'blocked';
    return { seatKey, isBlocked };
  };

  const startDrag = (payload: DragPayload, clientX: number, clientY: number) => {
    clearLongPress();
    const { seatKey, isBlocked } = detectSeatUnderPointer(clientX, clientY);
    const next: ActiveDrag = {
      ...payload,
      clientX,
      clientY,
      hoverSeatKey: seatKey,
      hoverBlocked: isBlocked,
    };
    activeDragRef.current = next;
    setActiveDrag(next);
    if (typeof document !== 'undefined') {
      document.body.style.userSelect = 'none';
    }
  };

  const handleGripPointerDown = (e: React.PointerEvent, payload: DragPayload) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    startDrag(payload, e.clientX, e.clientY);
  };

  const handleItemPointerDown = (e: React.PointerEvent, payload: DragPayload) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    // Ignore pointer down originating on interactive buttons inside the cell
    if ((e.target as HTMLElement)?.closest?.('button')) return;
    clearLongPress();
    const startX = e.clientX;
    const startY = e.clientY;
    pendingLongPressRef.current = { startX, startY, payload };
    longPressTimerRef.current = setTimeout(() => {
      const pending = pendingLongPressRef.current;
      if (!pending) return;
      suppressClickRef.current = true;
      startDrag(pending.payload, pending.startX, pending.startY);
    }, 200);
  };

  const commitDrop = (drag: ActiveDrag) => {
    if (!drag.hoverSeatKey || drag.hoverBlocked) return;
    const parsed = parseSeatKey(drag.hoverSeatKey);
    if (!parsed) return;

    if (drag.source === 'pool') {
      updateMapState((prev) => ({
        ...prev,
        cells: assignStudentToSeat(prev.cells, parsed.rowIndex, parsed.columnIndex, drag.studentId),
      }));
      setSelectedPoolStudentId(null);
      setStatusMessage(null);
    } else if (drag.source === 'seat' && drag.fromKey !== drag.hoverSeatKey) {
      updateMapState((prev) => ({
        ...prev,
        cells: moveOrSwapSeat(prev.cells, drag.fromKey, drag.hoverSeatKey!),
      }));
      setStatusMessage(null);
    }
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleMove = (e: PointerEvent) => {
      const pending = pendingLongPressRef.current;
      if (pending && !activeDragRef.current) {
        const dx = Math.abs(e.clientX - pending.startX);
        const dy = Math.abs(e.clientY - pending.startY);
        if (dx > 8 || dy > 8) {
          clearLongPress();
        }
        return;
      }

      const drag = activeDragRef.current;
      if (!drag) return;
      const { seatKey, isBlocked } = detectSeatUnderPointer(e.clientX, e.clientY);
      const updated: ActiveDrag = {
        ...drag,
        clientX: e.clientX,
        clientY: e.clientY,
        hoverSeatKey: seatKey,
        hoverBlocked: isBlocked,
      };
      activeDragRef.current = updated;
      setActiveDrag(updated);
    };

    const handleUp = () => {
      clearLongPress();
      const drag = activeDragRef.current;
      if (drag) {
        commitDrop(drag);
        activeDragRef.current = null;
        setActiveDrag(null);
      }
      if (typeof document !== 'undefined') {
        document.body.style.userSelect = '';
      }
      if (suppressClickRef.current) {
        setTimeout(() => {
          suppressClickRef.current = false;
        }, 120);
      }
    };

    window.addEventListener('pointermove', handleMove, { passive: true });
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      clearLongPress();
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
      if (typeof document !== 'undefined') {
        document.body.style.userSelect = '';
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedYearId]);

  // Text box move & resize window listeners (exact mm conversion honoring zoom scale)
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleGestureMove = (e: PointerEvent) => {
      const g = textBoxGestureRef.current;
      if (!g) return;
      const pxPerMm = MM_TO_PX_96DPI * (previewScaleRef.current || 1);
      if (pxPerMm <= 0) return;
      const dxMm = (e.clientX - g.startX) / pxPerMm;
      const dyMm = (e.clientY - g.startY) / pxPerMm;
      const { widthMm: paperW, heightMm: paperH } = paperDimsRef.current;

      setMapState((prev) => {
        const nextBoxes = prev.textBoxes.map((tb) => {
          if (tb.id !== g.boxId) return tb;
          if (g.kind === 'move') {
            const xMm = Math.round(Math.max(0, Math.min(paperW - tb.widthMm, g.origXMm + dxMm)) * 10) / 10;
            const yMm = Math.round(Math.max(0, Math.min(paperH - tb.heightMm, g.origYMm + dyMm)) * 10) / 10;
            return { ...tb, xMm, yMm };
          }
          // Bottom-left resize handle in RTL: dragging left increases width, dragging down increases height
          const widthMm = Math.round(Math.max(16, Math.min(paperW - tb.xMm, g.origWMm - dxMm)) * 10) / 10;
          const heightMm = Math.round(Math.max(6, Math.min(paperH - tb.yMm, g.origHMm + dyMm)) * 10) / 10;
          return { ...tb, widthMm, heightMm };
        });
        const next = { ...prev, textBoxes: nextBoxes };
        if (selectedYearId) saveSeatingMapState(selectedYearId, next);
        return next;
      });
    };

    const handleGestureUp = () => {
      if (textBoxGestureRef.current) {
        textBoxGestureRef.current = null;
        if (typeof document !== 'undefined') document.body.style.userSelect = '';
      }
    };

    window.addEventListener('pointermove', handleGestureMove, { passive: true });
    window.addEventListener('pointerup', handleGestureUp);
    window.addEventListener('pointercancel', handleGestureUp);
    return () => {
      window.removeEventListener('pointermove', handleGestureMove);
      window.removeEventListener('pointerup', handleGestureUp);
      window.removeEventListener('pointercancel', handleGestureUp);
    };
  }, [selectedYearId]);

  const handleTextBoxPointerDown = (e: React.PointerEvent, box: SeatingTextBox) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.stopPropagation();
    setSelectedTextBoxId(box.id);
    textBoxGestureRef.current = {
      kind: 'move',
      boxId: box.id,
      startX: e.clientX,
      startY: e.clientY,
      origXMm: box.xMm,
      origYMm: box.yMm,
      origWMm: box.widthMm,
      origHMm: box.heightMm,
    };
    if (typeof document !== 'undefined') document.body.style.userSelect = 'none';
  };

  const handleTextBoxResizePointerDown = (e: React.PointerEvent, box: SeatingTextBox) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.stopPropagation();
    setSelectedTextBoxId(box.id);
    textBoxGestureRef.current = {
      kind: 'resize',
      boxId: box.id,
      startX: e.clientX,
      startY: e.clientY,
      origXMm: box.xMm,
      origYMm: box.yMm,
      origWMm: box.widthMm,
      origHMm: box.heightMm,
    };
    if (typeof document !== 'undefined') document.body.style.userSelect = 'none';
  };

  const handleNumberingChange = <K extends keyof SeatingMapState['numbering']>(
    key: K,
    value: SeatingMapState['numbering'][K]
  ) => {
    updateMapState((prev) => ({
      ...prev,
      numbering: { ...prev.numbering, [key]: value },
    }));
  };

  const handleTextStyleChange = <K extends keyof SeatingMapState['textStyle']>(
    key: K,
    value: SeatingMapState['textStyle'][K]
  ) => {
    updateMapState((prev) => ({
      ...prev,
      textStyle: { ...prev.textStyle, [key]: value },
    }));
  };

  const handleAddTextBox = (presetText: string = 'نص جديد') => {
    const newBox = createSeatingTextBox(presetText, metrics.paperWidthMm, mapState.textBoxes.length);
    updateMapState((prev) => ({
      ...prev,
      textBoxes: [...prev.textBoxes, newBox],
    }));
    setSelectedTextBoxId(newBox.id);
    setWorkspaceView('paper');
  };

  const handleUpdateTextBox = <K extends keyof SeatingTextBox>(
    id: string,
    key: K,
    value: SeatingTextBox[K]
  ) => {
    updateMapState((prev) => ({
      ...prev,
      textBoxes: prev.textBoxes.map((tb) => (tb.id === id ? { ...tb, [key]: value } : tb)),
    }));
  };

  const handleDeleteTextBox = (id: string) => {
    updateMapState((prev) => ({
      ...prev,
      textBoxes: prev.textBoxes.filter((tb) => tb.id !== id),
    }));
    if (selectedTextBoxId === id) setSelectedTextBoxId(null);
  };

  // Action handlers
  const handleLayoutChange = <K extends keyof SeatingMapState['layout']>(
    key: K,
    value: SeatingMapState['layout'][K]
  ) => {
    updateMapState((prev) => ({
      ...prev,
      layout: { ...prev.layout, [key]: value },
    }));
  };

  const handleDeskCountChange = (nextCount: number) => {
    updateMapState((prev) => ({
      ...prev,
      desks: setDeskCount(prev.desks, nextCount),
    }));
  };

  const handleDeskSeatsChange = (deskIndex: number, seatsCount: 1 | 2) => {
    updateMapState((prev) => ({
      ...prev,
      desks: setDeskSeatsCount(prev.desks, deskIndex, seatsCount),
    }));
  };

  const handleRowCountChange = (nextRows: number) => {
    const safeRows = Math.max(1, Math.min(30, Math.round(nextRows || 1)));
    updateMapState((prev) => ({
      ...prev,
      rowCount: safeRows,
    }));
  };

  const handleColumnSourceChange = (
    columnIndex: number,
    classId: string,
    sectionId: string
  ) => {
    updateMapState((prev) => {
      const nextSources = { ...prev.columnSources };
      if (!classId) {
        delete nextSources[String(columnIndex)];
      } else {
        nextSources[String(columnIndex)] = { classId, sectionId };
      }
      return { ...prev, columnSources: nextSources };
    });
  };

  const handleAutoFillColumn = (columnIndex: number) => {
    const source = mapState.columnSources[String(columnIndex)] || null;
    if (!source || !source.classId) {
      setStatusMessage({ type: 'info', text: 'اختر الصف والشعبة للعمود أولاً قبل التعبئة التلقائية.' });
      return;
    }
    const sourceStudents = getStudentsForColumnSource(source, yearStudents);
    updateMapState((prev) => ({
      ...prev,
      cells: autoFillColumnFromSource(prev.cells, columnIndex, prev.rowCount, sourceStudents, false),
    }));
    setStatusMessage({
      type: 'success',
      text: `تمت تعبئة العمود ${fmt(columnIndex + 1)} من مصدره دون المساس بالمواقع المشغولة أو علامات X.`,
    });
  };

  const handleAutoFillAllColumns = () => {
    const hasAnySource = columns.some((c) => Boolean(c.source?.classId));
    if (!hasAnySource) {
      setStatusMessage({ type: 'info', text: 'حدد مصدر الصف/الشعبة لعمود واحد على الأقل أولاً.' });
      return;
    }
    updateMapState((prev) => ({
      ...prev,
      cells: autoFillAllColumnsFromSources(prev, yearStudents),
    }));
    setStatusMessage({
      type: 'success',
      text: 'تمت تعبئة الأعمدة المحددة مصادرها تلقائياً مع منع التكرار واحترام علامات X.',
    });
  };

  const handleSeatClick = (rowIndex: number, colIndex: number) => {
    if (suppressClickRef.current) return;
    if (!selectedPoolStudentId) return;
    const seatKey = getSeatKey(rowIndex, colIndex);
    if (mapState.cells[seatKey]?.kind === 'blocked') {
      setStatusMessage({ type: 'info', text: 'هذا الموقع محظور بعلامة X ولا يقبل إضافة طالب.' });
      return;
    }
    updateMapState((prev) => ({
      ...prev,
      cells: assignStudentToSeat(prev.cells, rowIndex, colIndex, selectedPoolStudentId),
    }));
    setSelectedPoolStudentId(null);
    setStatusMessage(null);
  };

  const handleToggleBlocked = (rowIndex: number, colIndex: number) => {
    updateMapState((prev) => ({
      ...prev,
      cells: toggleSeatBlocked(prev.cells, rowIndex, colIndex),
    }));
  };

  const handleClearSeat = (rowIndex: number, colIndex: number) => {
    updateMapState((prev) => ({
      ...prev,
      cells: clearStudentFromSeat(prev.cells, rowIndex, colIndex),
    }));
  };

  const handleClearAllStudents = () => {
    updateMapState((prev) => ({
      ...prev,
      cells: clearAllStudents(prev.cells, true),
    }));
    setConfirmClearOpen(false);
    setSelectedPoolStudentId(null);
    setStatusMessage({ type: 'info', text: 'تم تفريغ مواقع الطلاب مع الإبقاء على علامات X.' });
  };

  const handleResetLayout = () => {
    const defaults = createDefaultSeatingMapState();
    updateMapState((prev) => ({
      ...prev,
      layout: defaults.layout,
    }));
    setStatusMessage(null);
  };

  const canOutput = metrics.valid && metrics.totalPages > 0;
  const selectedYearName =
    academicYears.find((y) => y.id === selectedYearId)?.name || '';

  const handlePrint = async () => {
    if (!canOutput || !printDocumentRef.current) return;
    setIsPrinting(true);
    setStatusMessage(null);
    try {
      const res = await executePrint({
        element: printDocumentRef.current,
        pageSize: metrics.paperSize,
        landscape: metrics.orientation === 'landscape',
      });
      if (res.success) {
        setStatusMessage({ type: 'success', text: 'تم إرسال خريطة الشعب للطباعة بنجاح.' });
      } else {
        setStatusMessage({ type: 'error', text: res.error || 'تعذر تنفيذ أمر الطباعة.' });
      }
    } catch (err: any) {
      setStatusMessage({
        type: 'error',
        text: err?.message || 'حدث خطأ أثناء الطباعة.',
      });
    } finally {
      setIsPrinting(false);
    }
  };

  const handleExportPdf = async () => {
    if (!canOutput || !printDocumentRef.current) return;
    setIsExportingPdf(true);
    setStatusMessage(null);
    try {
      const suffix = selectedYearName ? `_${selectedYearName}` : '';
      const res = await exportToPdf({
        title: `خريطة_توزيع_الشعب${suffix}`,
        element: printDocumentRef.current,
        pageSize: metrics.paperSize,
        landscape: metrics.orientation === 'landscape',
      });
      if (res.canceled) return;
      if (res.success) {
        setStatusMessage({
          type: res.error ? 'info' : 'success',
          text: res.error || 'تم تصدير خريطة الشعب إلى ملف PDF بنجاح.',
        });
      } else {
        setStatusMessage({ type: 'error', text: res.error || 'تعذر تصدير ملف PDF.' });
      }
    } catch (err: any) {
      setStatusMessage({
        type: 'error',
        text: err?.message || 'حدث خطأ أثناء التصدير إلى PDF.',
      });
    } finally {
      setIsExportingPdf(false);
    }
  };

  // Preview scaled measurements
  const rawPageWidthPx = metrics.paperWidthMm * MM_TO_PX_96DPI;
  const rawPageHeightPx = metrics.paperHeightMm * MM_TO_PX_96DPI;
  const scaledPageWidthPx = Math.round(rawPageWidthPx * previewScale);
  const scaledPageHeightPx = Math.round(rawPageHeightPx * previewScale);

  const selectedPoolStudent = selectedPoolStudentId
    ? studentsById.get(selectedPoolStudentId) || null
    : null;

  return (
    <div className="space-y-4 sm:space-y-5" dir="rtl" data-testid="seating-map-section">
      {/* Header Action Bar */}
      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-slate-900 shadow-sm p-4 sm:p-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-500/15 border border-blue-200/80 dark:border-blue-500/30 flex items-center justify-center shrink-0 text-blue-700 dark:text-blue-300">
              <Grid3X3 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 truncate">
                ترتيب خرائط الشعب
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                توزيع المقاعد والرحلات الامتحانية بإعدادات مستقلة
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {academicYears.length > 1 && (
              <div className="inline-flex items-center gap-1.5 h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs">
                <Calendar className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                <select
                  value={selectedYearId}
                  onChange={(e) => setSelectedYearId(e.target.value)}
                  aria-label="العام الدراسي لخريطة الشعب"
                  className="bg-transparent font-semibold text-slate-800 dark:text-slate-100 outline-none"
                >
                  {academicYears.map((y) => (
                    <option key={y.id} value={y.id} className="text-slate-900">
                      {y.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                setPreviewPageFilter('all');
                setIsPrintPreviewOpen(true);
              }}
              disabled={!canOutput}
              data-testid="seating-map-preview-btn"
              className="inline-flex items-center justify-center gap-1.5 h-10 px-3.5 rounded-xl text-sm font-semibold border border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100 disabled:opacity-50 disabled:cursor-not-allowed dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 transition-colors"
            >
              <Eye className="w-4 h-4" />
              <span>معاينة الطباعة</span>
            </button>

            <button
              type="button"
              onClick={handleExportPdf}
              disabled={!canOutput || isExportingPdf || isPrinting}
              data-testid="seating-map-export-pdf"
              className="inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-xl text-sm font-semibold border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 disabled:opacity-50 disabled:cursor-not-allowed dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200 dark:hover:bg-emerald-500/25 transition-colors"
            >
              {isExportingPdf ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileDown className="w-4 h-4" />}
              <span>تصدير الخريطة إلى PDF</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              disabled={!canOutput || isPrinting || isExportingPdf}
              data-testid="seating-map-print"
              className="inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-xl text-sm font-semibold bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed shadow-sm transition-colors"
            >
              {isPrinting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Printer className="w-4 h-4" />}
              <span>طباعة الخريطة</span>
            </button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
          {[
            { label: 'الرحلات', value: fmt(metrics.deskCount), tone: 'text-emerald-700 dark:text-emerald-300' },
            { label: 'الأعمدة', value: fmt(metrics.columnCount), tone: 'text-blue-700 dark:text-blue-300' },
            { label: 'الصفوف', value: fmt(metrics.rowCount), tone: 'text-indigo-700 dark:text-indigo-300' },
            { label: 'المقاعد', value: fmt(gridStats.totalSeats), tone: 'text-slate-800 dark:text-slate-100' },
            { label: 'الموزعون', value: fmt(gridStats.placedCount), tone: 'text-teal-700 dark:text-teal-300' },
            { label: 'علامة X', value: fmt(gridStats.blockedCount), tone: 'text-rose-700 dark:text-rose-300' },
            { label: 'الصفحات', value: fmt(metrics.totalPages), tone: 'text-amber-700 dark:text-amber-300' },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-xl border border-slate-200/80 dark:border-slate-700/70 bg-slate-50/80 dark:bg-slate-800/60 px-3 py-2 flex items-center justify-between gap-2"
            >
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{stat.label}</span>
              <span className={`text-base font-extrabold tabular-nums ${stat.tone}`}>{stat.value}</span>
            </div>
          ))}
        </div>

        {/* Validation Errors & Readability Warnings */}
        {metrics.errors.length > 0 && (
          <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 dark:border-rose-500/30 dark:bg-rose-500/10 px-3.5 py-2.5 text-xs sm:text-sm text-rose-800 dark:text-rose-200 space-y-1">
            {metrics.errors.map((err, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{err}</span>
              </div>
            ))}
          </div>
        )}

        {metrics.warnings.length > 0 && (
          <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 dark:border-amber-500/30 dark:bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200 space-y-1">
            {metrics.warnings.map((warn, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <Info className="w-4 h-4 shrink-0" />
                <span>{warn}</span>
              </div>
            ))}
          </div>
        )}

        {statusMessage && (
          <div
            role="status"
            className={`mt-3 rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm flex items-center justify-between gap-2 ${
              statusMessage.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-500/10 dark:border-emerald-500/30 dark:text-emerald-200'
                : statusMessage.type === 'error'
                ? 'bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-500/10 dark:border-rose-500/30 dark:text-rose-200'
                : 'bg-sky-50 border-sky-200 text-sky-800 dark:bg-sky-500/10 dark:border-sky-500/30 dark:text-sky-200'
            }`}
          >
            <div className="flex items-center gap-2">
              {statusMessage.type === 'error' ? (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              ) : (
                <Info className="w-4 h-4 shrink-0" />
              )}
              <span>{statusMessage.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setStatusMessage(null)}
              aria-label="إغلاق التنبيه"
              className="p-0.5 rounded hover:bg-black/5 dark:hover:bg-white/10"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Top Configuration Grid: Paper Settings + Desks/Rows Settings */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Paper & Margins Settings */}
        <section className="xl:col-span-5 rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-slate-900 shadow-sm p-4 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
              <Maximize2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>إعدادات الورقة والهوامش</span>
            </div>
            <button
              type="button"
              onClick={handleResetLayout}
              className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>افتراضي</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Paper Size */}
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                حجم الورقة
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {SEATING_PAPER_SIZE_OPTIONS.map((opt) => {
                  const active = mapState.layout.paperSize === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleLayoutChange('paperSize', opt.id as SeatingPaperSize)}
                      data-testid={`seating-paper-${opt.id}`}
                      className={`h-9 rounded-lg text-xs font-bold border transition-colors ${
                        active
                          ? 'bg-emerald-600 border-emerald-600 text-white shadow-sm'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Orientation */}
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                اتجاه الورقة
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'portrait', label: 'عمودي' },
                    { id: 'landscape', label: 'أفقي' },
                  ] as Array<{ id: SeatingOrientation; label: string }>
                ).map((o) => {
                  const active = mapState.layout.orientation === o.id;
                  return (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => handleLayoutChange('orientation', o.id)}
                      data-testid={`seating-orientation-${o.id}`}
                      className={`h-9 rounded-lg text-xs font-bold border transition-colors ${
                        active
                          ? 'bg-emerald-600 border-emerald-600 text-white shadow-sm'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      {o.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Margins */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {(
              [
                { key: 'marginTopMm', label: 'الهامش العلوي (مم)', highlight: true },
                { key: 'marginRightMm', label: 'الأيمن (مم)', highlight: false },
                { key: 'marginBottomMm', label: 'السفلي (مم)', highlight: false },
                { key: 'marginLeftMm', label: 'الأيسر (مم)', highlight: false },
              ] as const
            ).map((field) => (
              <div key={field.key}>
                <label
                  className={`block text-[11px] font-semibold mb-1 ${
                    field.highlight
                      ? 'text-emerald-700 dark:text-emerald-300'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {field.label}
                </label>
                <input
                  type="number"
                  min={0}
                  max={120}
                  step={1}
                  value={mapState.layout[field.key]}
                  onChange={(e) => handleLayoutChange(field.key, Math.max(0, Number(e.target.value) || 0))}
                  data-testid={`seating-${field.key}`}
                  className={`w-full h-9 px-2.5 rounded-lg border text-xs font-bold tabular-nums outline-none transition-colors ${
                    field.highlight
                      ? 'bg-emerald-50/60 border-emerald-300 text-emerald-950 focus:border-emerald-500 dark:bg-emerald-500/10 dark:border-emerald-500/40 dark:text-emerald-100'
                      : 'bg-slate-50 border-slate-200 text-slate-900 focus:border-emerald-500 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100'
                  }`}
                />
              </div>
            ))}
          </div>

          {/* Gaps & Optional Title */}
          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                فاصل الرحلات (مم)
              </label>
              <input
                type="number"
                min={0}
                max={20}
                step={0.5}
                value={mapState.layout.deskGapMm}
                onChange={(e) => handleLayoutChange('deskGapMm', Math.max(0, Number(e.target.value) || 0))}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold tabular-nums text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                فاصل الطالبين (مم)
              </label>
              <input
                type="number"
                min={0}
                max={10}
                step={0.5}
                value={mapState.layout.seatGapMm}
                onChange={(e) => handleLayoutChange('seatGapMm', Math.max(0, Number(e.target.value) || 0))}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold tabular-nums text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                فاصل الصفوف (مم)
              </label>
              <input
                type="number"
                min={0}
                max={15}
                step={0.5}
                value={mapState.layout.rowGapMm}
                onChange={(e) => handleLayoutChange('rowGapMm', Math.max(0, Number(e.target.value) || 0))}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold tabular-nums text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
              عنوان الخريطة (اختياري)
            </label>
            <input
              type="text"
              value={mapState.layout.title}
              onChange={(e) => handleLayoutChange('title', e.target.value)}
              placeholder="اتركه فارغاً لإبقاء أعلى الورقة خالياً"
              className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-500"
            />
          </div>

          {/* Calculated Paper Geometry Summary */}
          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/60 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
            <span>
              المساحة المتاحة: <strong className="text-slate-900 dark:text-slate-100">{fmt(metrics.usableWidthMm)} × {fmt(metrics.usableHeightMm)} مم</strong>
            </span>
            <span>
              عرض العمود: <strong className="text-slate-900 dark:text-slate-100">{fmt(metrics.columnWidthMm)} مم</strong>
            </span>
            <span>
              ارتفاع الصف: <strong className="text-slate-900 dark:text-slate-100">{fmt(metrics.rowHeightMm)} مم</strong>
            </span>
          </div>
        </section>

        {/* Desks, Columns & Rows Configuration */}
        <section className="xl:col-span-7 rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-slate-900 shadow-sm p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-2.5 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
              <Columns3 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>إعدادات الرحلات والأعمدة والصفوف</span>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {/* Desk Count Stepper */}
              <div className="inline-flex items-center gap-2">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">الرحلات</span>
                <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => handleDeskCountChange(mapState.desks.length - 1)}
                    disabled={mapState.desks.length <= 1}
                    aria-label="تقليل عدد الرحلات"
                    className="w-8 h-8 flex items-center justify-center hover:bg-slate-200/70 dark:hover:bg-slate-700 disabled:opacity-40"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span
                    data-testid="seating-desk-count"
                    className="w-8 text-center text-xs font-extrabold tabular-nums text-slate-900 dark:text-slate-100"
                  >
                    {fmt(mapState.desks.length)}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDeskCountChange(mapState.desks.length + 1)}
                    disabled={mapState.desks.length >= 12}
                    aria-label="زيادة عدد الرحلات"
                    className="w-8 h-8 flex items-center justify-center hover:bg-slate-200/70 dark:hover:bg-slate-700 disabled:opacity-40"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Row Count Stepper */}
              <div className="inline-flex items-center gap-2">
                <Rows3 className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">الصفوف</span>
                <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => handleRowCountChange(mapState.rowCount - 1)}
                    disabled={mapState.rowCount <= 1}
                    aria-label="تقليل عدد الصفوف"
                    className="w-8 h-8 flex items-center justify-center hover:bg-slate-200/70 dark:hover:bg-slate-700 disabled:opacity-40"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span
                    data-testid="seating-row-count"
                    className="w-8 text-center text-xs font-extrabold tabular-nums text-slate-900 dark:text-slate-100"
                  >
                    {fmt(mapState.rowCount)}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRowCountChange(mapState.rowCount + 1)}
                    disabled={mapState.rowCount >= 30}
                    aria-label="زيادة عدد الصفوف"
                    className="w-8 h-8 flex items-center justify-center hover:bg-slate-200/70 dark:hover:bg-slate-700 disabled:opacity-40"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Per-Desk Seat Count & Column Independent Sources */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[290px] overflow-y-auto pl-1">
            {deskGroups.map((group) => {
              const theme = DESK_UI_THEMES[group.deskIndex % DESK_UI_THEMES.length];
              return (
                <div
                  key={group.deskId}
                  data-testid={`desk-config-${group.deskNumber}`}
                  className={`rounded-xl border ${theme.border} overflow-hidden bg-white dark:bg-slate-900`}
                >
                  <div className={`px-3 py-2 flex items-center justify-between gap-2 ${theme.headerBg}`}>
                    <span className="text-xs font-extrabold">
                      الرحلة {fmt(group.deskNumber)}
                    </span>
                    <div className="inline-flex rounded-lg bg-white/80 dark:bg-slate-900/70 p-0.5 border border-black/5 dark:border-white/10">
                      <button
                        type="button"
                        onClick={() => handleDeskSeatsChange(group.deskIndex, 1)}
                        data-testid={`desk-${group.deskNumber}-seats-1`}
                        className={`px-2 py-0.5 rounded-md text-[11px] font-bold transition-colors ${
                          group.seatsCount === 1
                            ? 'bg-emerald-600 text-white'
                            : 'text-slate-600 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/10'
                        }`}
                      >
                        طالب 1
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeskSeatsChange(group.deskIndex, 2)}
                        data-testid={`desk-${group.deskNumber}-seats-2`}
                        className={`px-2 py-0.5 rounded-md text-[11px] font-bold transition-colors ${
                          group.seatsCount === 2
                            ? 'bg-emerald-600 text-white'
                            : 'text-slate-600 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/10'
                        }`}
                      >
                        طالبان
                      </button>
                    </div>
                  </div>

                  <div className="p-2.5 space-y-2">
                    {group.columns.map((col) => {
                      const availableSections = col.source?.classId
                        ? sectionsByClassId.get(col.source.classId) || []
                        : [];
                      return (
                        <div
                          key={col.columnIndex}
                          className={`rounded-lg border border-slate-200/80 dark:border-slate-700/70 p-2 ${theme.subBg} space-y-1.5`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold text-slate-800 dark:text-slate-100">
                              العمود {fmt(col.columnNumber)} · طالب {fmt(col.seatInDesk)}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleAutoFillColumn(col.columnIndex)}
                              disabled={!col.source?.classId}
                              title="تعبئة هذا العمود تلقائياً من مصدره"
                              className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-500/15 disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              <Sparkles className="w-3 h-3" />
                              <span>تعبئة</span>
                            </button>
                          </div>

                          <div className="grid grid-cols-2 gap-1.5">
                            <select
                              value={col.source?.classId || ''}
                              onChange={(e) =>
                                handleColumnSourceChange(col.columnIndex, e.target.value, '')
                              }
                              aria-label={`صف العمود ${col.columnNumber}`}
                              data-testid={`col-${col.columnNumber}-class-select`}
                              className="h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-slate-800 dark:text-slate-100 outline-none focus:border-emerald-500"
                            >
                              <option value="">اختر الصف</option>
                              {yearClasses.map((cls) => (
                                <option key={cls.id} value={cls.id}>
                                  {cls.name}
                                </option>
                              ))}
                            </select>

                            <select
                              value={col.source?.sectionId || ''}
                              onChange={(e) =>
                                handleColumnSourceChange(
                                  col.columnIndex,
                                  col.source?.classId || '',
                                  e.target.value
                                )
                              }
                              disabled={!col.source?.classId}
                              aria-label={`شعبة العمود ${col.columnNumber}`}
                              data-testid={`col-${col.columnNumber}-section-select`}
                              className="h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-slate-800 dark:text-slate-100 outline-none focus:border-emerald-500 disabled:opacity-50"
                            >
                              <option value="">كل الشعب</option>
                              {availableSections.map((sec) => (
                                <option key={sec.id} value={sec.id}>
                                  {sec.name}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={handleAutoFillAllColumns}
              data-testid="seating-autofill-all"
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-xs font-bold bg-blue-50 text-blue-800 border border-blue-200 hover:bg-blue-100 dark:bg-blue-500/15 dark:text-blue-200 dark:border-blue-500/30 dark:hover:bg-blue-500/25 transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>تعبئة جميع الأعمدة من مصادرها</span>
            </button>

            {confirmClearOpen ? (
              <div className="inline-flex items-center gap-2 text-xs">
                <span className="font-semibold text-rose-700 dark:text-rose-300">تفريغ مواقع الطلاب؟</span>
                <button
                  type="button"
                  onClick={handleClearAllStudents}
                  className="h-8 px-2.5 rounded-lg bg-rose-600 text-white font-bold hover:bg-rose-700"
                >
                  تأكيد
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearOpen(false)}
                  className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold text-slate-700 dark:text-slate-200"
                >
                  إلغاء
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClearOpen(true)}
                disabled={gridStats.placedCount === 0}
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 disabled:opacity-40 disabled:cursor-not-allowed dark:bg-rose-500/10 dark:text-rose-300 dark:border-rose-500/30"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>تفريغ المواقع</span>
              </button>
            )}
          </div>
        </section>
      </div>

      {/* Independent Controls: Optional Numbering + Text Formatting + Free Text Boxes */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* 1. Optional Student Numbering (OFF by default) */}
        <section className="xl:col-span-4 rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-slate-900 shadow-sm p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
              <Hash className="w-4 h-4 text-teal-600 dark:text-teal-400" />
              <span>ترقيم الطلبة</span>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer select-none">
              <input
                type="checkbox"
                checked={mapState.numbering.enabled}
                onChange={(e) => handleNumberingChange('enabled', e.target.checked)}
                data-testid="seating-numbering-toggle"
                className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              <span className={mapState.numbering.enabled ? 'text-emerald-700 dark:text-emerald-300' : 'text-slate-500 dark:text-slate-400'}>
                {mapState.numbering.enabled ? 'مفعّل' : 'متوقف'}
              </span>
            </label>
          </div>

          <div className={`space-y-2.5 ${mapState.numbering.enabled ? '' : 'opacity-50 pointer-events-none'}`}>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  نمط الترقيم
                </label>
                <select
                  value={mapState.numbering.mode}
                  onChange={(e) => handleNumberingChange('mode', e.target.value as ExamSlipNumberingMode)}
                  data-testid="seating-numbering-mode"
                  className="w-full h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-semibold text-slate-800 dark:text-slate-100 outline-none focus:border-emerald-500"
                >
                  {(Object.keys(EXAM_SLIP_NUMBERING_LABELS) as ExamSlipNumberingMode[]).map((mode) => (
                    <option key={mode} value={mode}>
                      {EXAM_SLIP_NUMBERING_LABELS[mode]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  بداية التسلسل
                </label>
                <input
                  type="number"
                  min={1}
                  max={99999}
                  value={mapState.numbering.startNumber}
                  onChange={(e) => handleNumberingChange('startNumber', Math.max(1, Number(e.target.value) || 1))}
                  data-testid="seating-numbering-start"
                  className="w-full h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold tabular-nums text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  خط الرقم
                </label>
                <select
                  value={mapState.numbering.fontFamily}
                  onChange={(e) => handleNumberingChange('fontFamily', e.target.value as SeatingFontFamily)}
                  className="w-full h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-semibold text-slate-800 dark:text-slate-100 outline-none focus:border-emerald-500"
                >
                  {SEATING_FONT_OPTIONS.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  موضع الرقم
                </label>
                <select
                  value={mapState.numbering.position}
                  onChange={(e) => handleNumberingChange('position', e.target.value as SeatingSeqPosition)}
                  className="w-full h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-semibold text-slate-800 dark:text-slate-100 outline-none focus:border-emerald-500"
                >
                  <option value="top-right">أعلى اليمين</option>
                  <option value="top-left">أعلى اليسار</option>
                  <option value="bottom-right">أسفل اليمين</option>
                  <option value="bottom-left">أسفل اليسار</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 items-end">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  حجم (مم)
                </label>
                <input
                  type="number"
                  min={1.5}
                  max={10}
                  step={0.2}
                  value={mapState.numbering.fontSizeMm}
                  onChange={(e) => handleNumberingChange('fontSizeMm', Math.max(1.5, Math.min(10, Number(e.target.value) || 2.8)))}
                  className="w-full h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold tabular-nums outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  السمك
                </label>
                <button
                  type="button"
                  onClick={() => handleNumberingChange('fontWeight', mapState.numbering.fontWeight === 'bold' ? 'normal' : 'bold')}
                  className={`w-full h-8 rounded-lg border text-xs font-bold transition-colors ${
                    mapState.numbering.fontWeight === 'bold'
                      ? 'bg-emerald-600 border-emerald-600 text-white'
                      : 'bg-slate-50 border-slate-200 text-slate-700 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200'
                  }`}
                >
                  {mapState.numbering.fontWeight === 'bold' ? 'عريض' : 'عادي'}
                </button>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  لون الرقم
                </label>
                <input
                  type="color"
                  value={mapState.numbering.color}
                  onChange={(e) => handleNumberingChange('color', e.target.value)}
                  className="w-full h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 cursor-pointer p-0.5"
                />
              </div>
            </div>
          </div>
        </section>

        {/* 2. Text Formatting Inside Student Boxes */}
        <section className="xl:col-span-4 rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-slate-900 shadow-sm p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
              <Type className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>تنسيق خط المربعات</span>
            </div>
            <button
              type="button"
              onClick={() => updateMapState((prev) => ({ ...prev, textStyle: { ...DEFAULT_SEATING_TEXT_STYLE } }))}
              className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
            >
              افتراضي
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                نوع الخط
              </label>
              <select
                value={mapState.textStyle.fontFamily}
                onChange={(e) => handleTextStyleChange('fontFamily', e.target.value as SeatingFontFamily)}
                data-testid="seating-text-font"
                className="w-full h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-semibold text-slate-800 dark:text-slate-100 outline-none focus:border-emerald-500"
              >
                {SEATING_FONT_OPTIONS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                حجم الاسم (مم)
              </label>
              <input
                type="number"
                min={1.8}
                max={10}
                step={0.2}
                value={mapState.textStyle.nameFontSizeMm}
                onChange={(e) => handleTextStyleChange('nameFontSizeMm', Math.max(1.8, Math.min(10, Number(e.target.value) || 3.4)))}
                data-testid="seating-text-name-size"
                className="w-full h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold tabular-nums outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                نسبة الصف والشعبة (%)
              </label>
              <input
                type="number"
                min={45}
                max={115}
                step={5}
                value={Math.round(mapState.textStyle.metaScaleRatio * 100)}
                onChange={(e) => handleTextStyleChange('metaScaleRatio', Math.max(0.45, Math.min(1.15, (Number(e.target.value) || 72) / 100)))}
                data-testid="seating-text-meta-ratio"
                className="w-full h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold tabular-nums outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 items-end">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                السمك
              </label>
              <button
                type="button"
                onClick={() => handleTextStyleChange('fontWeight', mapState.textStyle.fontWeight === 'bold' ? 'normal' : 'bold')}
                data-testid="seating-text-weight"
                className={`w-full h-8 rounded-lg border text-xs font-bold transition-colors ${
                  mapState.textStyle.fontWeight === 'bold'
                    ? 'bg-emerald-600 border-emerald-600 text-white'
                    : 'bg-slate-50 border-slate-200 text-slate-700 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200'
                }`}
              >
                {mapState.textStyle.fontWeight === 'bold' ? 'عريض' : 'عادي'}
              </button>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                المحاذاة
              </label>
              <div className="grid grid-cols-3 gap-0.5 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg h-8">
                {(
                  [
                    { id: 'right', icon: AlignRight },
                    { id: 'center', icon: AlignCenter },
                    { id: 'left', icon: AlignLeft },
                  ] as Array<{ id: SeatingTextAlign; icon: React.ComponentType<{ className?: string }> }>
                ).map((item) => {
                  const Icon = item.icon;
                  const active = mapState.textStyle.textAlign === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleTextStyleChange('textAlign', item.id)}
                      className={`rounded-md flex items-center justify-center ${
                        active ? 'bg-white dark:bg-slate-900 shadow-sm text-emerald-700 dark:text-emerald-300' : 'text-slate-500'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                عمودي
              </label>
              <select
                value={mapState.textStyle.verticalAlign}
                onChange={(e) => handleTextStyleChange('verticalAlign', e.target.value as SeatingVerticalAlign)}
                className="w-full h-8 px-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-semibold outline-none focus:border-emerald-500"
              >
                <option value="flex-start">أعلى</option>
                <option value="center">وسط</option>
                <option value="flex-end">أسفل</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                لون الاسم
              </label>
              <input
                type="color"
                value={mapState.textStyle.nameColor}
                onChange={(e) => handleTextStyleChange('nameColor', e.target.value)}
                className="w-full h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 cursor-pointer p-0.5"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                لون الصف والشعبة
              </label>
              <input
                type="color"
                value={mapState.textStyle.metaColor}
                onChange={(e) => handleTextStyleChange('metaColor', e.target.value)}
                className="w-full h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 cursor-pointer p-0.5"
              />
            </div>
          </div>
        </section>

        {/* 3. Free Optional Text Boxes on Sheet */}
        <section className="xl:col-span-4 rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-slate-900 shadow-sm p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
              <Plus className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <span>مربعات النص ({fmt(mapState.textBoxes.length)})</span>
            </div>
            <button
              type="button"
              onClick={() => handleAddTextBox('نص جديد')}
              data-testid="seating-add-textbox"
              className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>إضافة مربع نص</span>
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {['اسم المدرسة', 'اسم المادة', 'اسم الامتحان', 'تاريخ الامتحان'].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => handleAddTextBox(preset)}
                className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-500/15"
              >
                + {preset}
              </button>
            ))}
          </div>

          {mapState.textBoxes.length === 0 ? (
            <div className="py-5 text-center text-xs text-slate-400 dark:text-slate-500">
              لا توجد مربعات نص مضافة
            </div>
          ) : (
            <div className="space-y-2 max-h-[195px] overflow-y-auto pl-1">
              {mapState.textBoxes.map((tb) => {
                const active = selectedTextBoxId === tb.id;
                return (
                  <div
                    key={tb.id}
                    onClick={() => {
                      setSelectedTextBoxId(tb.id);
                      setWorkspaceView('paper');
                    }}
                    className={`rounded-xl border p-2.5 space-y-2 transition-colors ${
                      active
                        ? 'border-emerald-500 bg-emerald-50/40 dark:bg-emerald-500/10'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40'
                    }`}
                  >
                    <div className="flex items-start gap-1.5">
                      <textarea
                        rows={1}
                        value={tb.text}
                        onChange={(e) => handleUpdateTextBox(tb.id, 'text', e.target.value)}
                        onClick={(e) => e.stopPropagation()}
                        data-testid={`textbox-input-${tb.id}`}
                        className="flex-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-500 resize-y"
                      />
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteTextBox(tb.id);
                        }}
                        aria-label="حذف مربع النص"
                        className="w-7 h-7 rounded-lg flex items-center justify-center text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/20 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5" onClick={(e) => e.stopPropagation()}>
                      <select
                        value={tb.fontFamily}
                        onChange={(e) => handleUpdateTextBox(tb.id, 'fontFamily', e.target.value as SeatingFontFamily)}
                        className="h-7 px-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[10px] font-semibold"
                      >
                        {SEATING_FONT_OPTIONS.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.id}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min={2}
                        max={16}
                        step={0.3}
                        value={tb.fontSizeMm}
                        title="حجم الخط (مم)"
                        onChange={(e) => handleUpdateTextBox(tb.id, 'fontSizeMm', Math.max(2, Math.min(16, Number(e.target.value) || 4.2)))}
                        className="h-7 px-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[10px] font-bold tabular-nums"
                      />
                      <input
                        type="color"
                        value={tb.color}
                        title="لون النص"
                        onChange={(e) => handleUpdateTextBox(tb.id, 'color', e.target.value)}
                        className="h-7 w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 cursor-pointer p-0.5"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => handleUpdateTextBox(tb.id, 'fontWeight', tb.fontWeight === 'bold' ? 'normal' : 'bold')}
                        className={`h-6 px-2 rounded text-[10px] font-bold border ${
                          tb.fontWeight === 'bold'
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {tb.fontWeight === 'bold' ? 'عريض' : 'عادي'}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleUpdateTextBox(tb.id, 'showBorder', !tb.showBorder)}
                        className={`h-6 px-2 rounded text-[10px] font-bold border ${
                          tb.showBorder
                            ? 'bg-blue-600 border-blue-600 text-white'
                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        إطار
                      </button>

                      <div className="inline-flex rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden">
                        {(['right', 'center', 'left'] as SeatingTextAlign[]).map((a) => {
                          const Icon = a === 'right' ? AlignRight : a === 'left' ? AlignLeft : AlignCenter;
                          return (
                            <button
                              key={a}
                              type="button"
                              onClick={() => handleUpdateTextBox(tb.id, 'textAlign', a)}
                              className={`w-6 h-6 flex items-center justify-center ${
                                tb.textAlign === a ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300' : 'text-slate-500'
                              }`}
                            >
                              <Icon className="w-3 h-3" />
                            </button>
                          );
                        })}
                      </div>

                      <span className="text-[10px] text-slate-400 tabular-nums mr-auto">
                        {fmt(Math.round(tb.widthMm))}×{fmt(Math.round(tb.heightMm))} مم
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Main Split Workspace: Student Pool + Interactive Board / Paper Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Student Pool Panel (Manual Search, Filter, Selection & Drag Source) */}
        <aside className="lg:col-span-3 rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-slate-900 shadow-sm p-4 space-y-3 lg:sticky lg:top-4">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
              <Users className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>قائمة الطلاب</span>
            </div>
            <span className="text-xs font-bold tabular-nums text-slate-500 dark:text-slate-400">
              {fmt(filteredPoolStudents.length)}
            </span>
          </div>

          {/* Search */}
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث عن طالب بالاسم..."
              data-testid="seating-student-search"
              className="w-full h-9 pr-9 pl-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-500"
            />
          </div>

          {/* Filters: Class & Section */}
          <div className="grid grid-cols-2 gap-2">
            <select
              value={poolClassFilter}
              onChange={(e) => {
                setPoolClassFilter(e.target.value);
                setPoolSectionFilter('');
              }}
              aria-label="تصفية الطلاب حسب الصف"
              data-testid="seating-pool-class-filter"
              className="h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-semibold text-slate-800 dark:text-slate-100 outline-none focus:border-emerald-500"
            >
              <option value="">كل الصفوف</option>
              {yearClasses.map((cls) => (
                <option key={cls.id} value={cls.id}>
                  {cls.name}
                </option>
              ))}
            </select>

            <select
              value={poolSectionFilter}
              onChange={(e) => setPoolSectionFilter(e.target.value)}
              disabled={!poolClassFilter}
              aria-label="تصفية الطلاب حسب الشعبة"
              data-testid="seating-pool-section-filter"
              className="h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-semibold text-slate-800 dark:text-slate-100 outline-none focus:border-emerald-500 disabled:opacity-50"
            >
              <option value="">كل الشعب</option>
              {(poolClassFilter ? sectionsByClassId.get(poolClassFilter) || [] : []).map((sec) => (
                <option key={sec.id} value={sec.id}>
                  {sec.name}
                </option>
              ))}
            </select>
          </div>

          <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={showUnassignedOnly}
              onChange={(e) => setShowUnassignedOnly(e.target.checked)}
              className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
            />
            <span>إظهار غير الموزعين فقط</span>
          </label>

          {selectedPoolStudent && (
            <div className="rounded-xl border border-emerald-300 bg-emerald-50 dark:border-emerald-500/40 dark:bg-emerald-500/15 px-3 py-2 flex items-center justify-between gap-2 text-xs text-emerald-900 dark:text-emerald-100">
              <div className="flex items-center gap-1.5 min-w-0">
                <UserPlus className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate font-bold">{selectedPoolStudent.name}</span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPoolStudentId(null)}
                className="p-0.5 rounded hover:bg-emerald-200/60 dark:hover:bg-emerald-500/30"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Students List */}
          <div className="space-y-1.5 max-h-[540px] overflow-y-auto pl-1">
            {filteredPoolStudents.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400 dark:text-slate-500">
                لا يوجد طلاب مطابقون للبحث
              </div>
            ) : (
              filteredPoolStudents.map((stu) => {
                const seatKey = findStudentSeatKey(mapState.cells, stu.id);
                const isSelected = selectedPoolStudentId === stu.id;
                const stuClass = classNameById.get(stu.classId) || '';
                const stuSec = stu.sectionId ? sectionNameById.get(stu.sectionId) || '' : '';
                const payload: DragPayload = {
                  source: 'pool',
                  studentId: stu.id,
                  label: stu.name,
                };
                return (
                  <div
                    key={stu.id}
                    data-testid={`pool-student-${stu.id}`}
                    onPointerDown={(e) => handleItemPointerDown(e, payload)}
                    onClick={() => {
                      if (suppressClickRef.current) return;
                      setSelectedPoolStudentId((prev) => (prev === stu.id ? null : stu.id));
                    }}
                    className={`group rounded-xl border px-2.5 py-2 flex items-center gap-2 cursor-pointer select-none transition-colors ${
                      isSelected
                        ? 'border-emerald-500 bg-emerald-50 text-emerald-900 dark:border-emerald-400 dark:bg-emerald-500/20 dark:text-emerald-100'
                        : seatKey
                        ? 'border-slate-200/70 bg-slate-50/70 text-slate-600 hover:border-emerald-300 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-300'
                        : 'border-slate-200 bg-white text-slate-800 hover:border-emerald-400 hover:bg-emerald-50/30 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-emerald-500/60'
                    }`}
                  >
                    <span
                      role="button"
                      tabIndex={-1}
                      aria-label={`سحب ${stu.name}`}
                      onPointerDown={(e) => handleGripPointerDown(e, payload)}
                      className="touch-none cursor-grab active:cursor-grabbing text-slate-400 hover:text-emerald-600 dark:text-slate-500 dark:hover:text-emerald-300 shrink-0"
                    >
                      <GripVertical className="w-3.5 h-3.5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold truncate">{stu.name}</div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5 truncate">
                        <span className="truncate">
                          {stuSec ? `${stuClass} / ${stuSec}` : stuClass}
                        </span>
                        {seatKey && (
                          <span className="font-bold text-emerald-700 dark:text-emerald-300 tabular-nums shrink-0">
                            · {formatSeatBadge(seatKey)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* Interactive Board / Live Paper Preview Panel */}
        <section className="lg:col-span-9 rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-slate-900 shadow-sm p-4 space-y-3 min-w-0">
          {/* View Mode Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
            <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-800 gap-1">
              <button
                type="button"
                onClick={() => setWorkspaceView('arrange')}
                data-testid="seating-mode-arrange"
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                  workspaceView === 'arrange'
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                التوزيع التفاعلي
              </button>
              <button
                type="button"
                onClick={() => setWorkspaceView('paper')}
                data-testid="seating-mode-paper"
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                  workspaceView === 'paper'
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                معاينة الورقة الحقيقية
              </button>
            </div>

            {workspaceView === 'paper' && (
              <div className="flex flex-wrap items-center gap-2">
                {metrics.totalPages > 1 && (
                  <div className="inline-flex items-center gap-1 text-xs">
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewPageFilter((p) =>
                          p === 'all' ? 1 : Math.max(1, p - 1)
                        )
                      }
                      className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                    <select
                      value={previewPageFilter}
                      onChange={(e) =>
                        setPreviewPageFilter(
                          e.target.value === 'all' ? 'all' : Number(e.target.value)
                        )
                      }
                      className="h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
                    >
                      <option value="all">كل الصفحات ({fmt(metrics.totalPages)})</option>
                      {metrics.pages.map((p) => (
                        <option key={p.pageNumber} value={p.pageNumber}>
                          صفحة {fmt(p.pageNumber)}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewPageFilter((p) =>
                          p === 'all' ? 1 : Math.min(metrics.totalPages, p + 1)
                        )
                      }
                      className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                  </div>
                )}

                <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-1.5 h-8">
                  <button
                    type="button"
                    onClick={() => setPreviewScale((s) => Math.max(0.35, Number((s - 0.1).toFixed(2))))}
                    aria-label="تصغير المعاينة"
                    className="p-1 hover:bg-slate-200/70 dark:hover:bg-slate-700 rounded"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-[11px] font-bold tabular-nums w-10 text-center">
                    {fmt(Math.round(previewScale * 100))}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setPreviewScale((s) => Math.min(1.4, Number((s + 0.1).toFixed(2))))}
                    aria-label="تكبير المعاينة"
                    className="p-1 hover:bg-slate-200/70 dark:hover:bg-slate-700 rounded"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>

          {workspaceView === 'arrange' ? (
            <div className="overflow-x-auto pb-2" dir="rtl">
              <div className="min-w-max space-y-2">
                {/* Desk Header Strip + Column Headers */}
                <div className="flex items-stretch gap-2">
                  <div className="w-10 shrink-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-[11px] font-extrabold text-slate-600 dark:text-slate-300">
                    الصف
                  </div>

                  <div className="flex items-stretch gap-3 flex-1">
                    {deskGroups.map((group) => {
                      const theme = DESK_UI_THEMES[group.deskIndex % DESK_UI_THEMES.length];
                      const deskMinWidth = group.columns.length * 144 + (group.columns.length === 2 ? 6 : 0);
                      return (
                        <div
                          key={`board-head-${group.deskId}`}
                          style={{ minWidth: `${deskMinWidth}px` }}
                          className={`flex-1 rounded-xl border ${theme.border} overflow-hidden flex flex-col`}
                        >
                          <div className={`px-2 py-1.5 text-center text-xs font-extrabold ${theme.headerBg}`}>
                            الرحلة {fmt(group.deskNumber)} ({group.seatsCount === 1 ? 'طالب' : 'طالبان'})
                          </div>
                          <div className="grid gap-1.5 p-1.5 bg-white dark:bg-slate-900" style={{ gridTemplateColumns: `repeat(${group.columns.length}, minmax(136px, 1fr))` }}>
                            {group.columns.map((col) => {
                              const sourceLabel = col.source
                                ? col.sourceSectionName
                                  ? `${col.sourceClassName} / ${col.sourceSectionName}`
                                  : col.sourceClassName
                                : 'حر / بدون مصدر';
                              return (
                                <div
                                  key={`board-col-${col.columnIndex}`}
                                  className={`rounded-lg px-2 py-1 text-center ${theme.subBg} border border-slate-200/70 dark:border-slate-700/60`}
                                >
                                  <div className="text-[11px] font-extrabold text-slate-800 dark:text-slate-100 truncate">
                                    عمود {fmt(col.columnNumber)} · طالب {fmt(col.seatInDesk)}
                                  </div>
                                  <div className={`text-[10px] font-semibold truncate ${theme.chip}`}>
                                    {sourceLabel}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Seat Rows */}
                {Array.from({ length: metrics.rowCount }, (_, rowIndex) => (
                  <div key={`board-row-${rowIndex}`} className="flex items-stretch gap-2">
                    {/* Row index */}
                    <div className="w-10 shrink-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 flex items-center justify-center text-xs font-extrabold tabular-nums text-slate-700 dark:text-slate-200">
                      {fmt(rowIndex + 1)}
                    </div>

                    <div className="flex items-stretch gap-3 flex-1">
                      {deskGroups.map((group) => {
                        const theme = DESK_UI_THEMES[group.deskIndex % DESK_UI_THEMES.length];
                        const deskMinWidth = group.columns.length * 144 + (group.columns.length === 2 ? 6 : 0);
                        return (
                          <div
                            key={`board-row-${rowIndex}-${group.deskId}`}
                            style={{
                              minWidth: `${deskMinWidth}px`,
                              gridTemplateColumns: `repeat(${group.columns.length}, minmax(136px, 1fr))`,
                            }}
                            className="flex-1 grid gap-1.5"
                          >
                            {group.columns.map((col) => {
                              const seatKey = getSeatKey(rowIndex, col.columnIndex);
                              const cellVal = mapState.cells[seatKey];
                              const isBlocked = cellVal?.kind === 'blocked';
                              const student =
                                cellVal?.kind === 'student'
                                  ? studentsById.get(cellVal.studentId)
                                  : undefined;
                              const isHovered = activeDrag?.hoverSeatKey === seatKey;
                              const isDragSource =
                                activeDrag?.source === 'seat' && activeDrag.fromKey === seatKey;
                              const stuClass = student ? classNameById.get(student.classId) || '' : '';
                              const stuSec =
                                student && student.sectionId
                                  ? sectionNameById.get(student.sectionId) || ''
                                  : '';

                              const dragPayload: DragPayload | null = student
                                ? {
                                    source: 'seat',
                                    fromKey: seatKey,
                                    studentId: student.id,
                                    label: student.name,
                                  }
                                : null;

                              return (
                                <div
                                  key={`seat-${seatKey}`}
                                  data-interactive-seat-key={seatKey}
                                  data-testid={`seat-cell-${seatKey}`}
                                  data-seat-state={isBlocked ? 'blocked' : student ? 'student' : 'empty'}
                                  onClick={() => handleSeatClick(rowIndex, col.columnIndex)}
                                  onPointerDown={
                                    dragPayload
                                      ? (e) => handleItemPointerDown(e, dragPayload)
                                      : undefined
                                  }
                                  className={`relative min-h-[76px] rounded-xl border p-2 flex flex-col justify-between transition-all select-none ${
                                    isBlocked
                                      ? 'border-slate-400 dark:border-slate-500 bg-[repeating-linear-gradient(135deg,#f1f5f9_0,#f1f5f9_6px,#e2e8f0_6px,#e2e8f0_12px)] dark:bg-[repeating-linear-gradient(135deg,#1e293b_0,#1e293b_6px,#0f172a_6px,#0f172a_12px)]'
                                      : student
                                      ? `border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/90 ${theme.cellAccent} ${
                                          isDragSource ? 'opacity-45 scale-[0.97]' : ''
                                        }`
                                      : selectedPoolStudentId
                                      ? 'border-dashed border-emerald-400 bg-emerald-50/40 dark:border-emerald-500/50 dark:bg-emerald-500/10 cursor-pointer hover:bg-emerald-50 dark:hover:bg-emerald-500/20'
                                      : 'border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-900/50'
                                  } ${
                                    isHovered && !isBlocked
                                      ? 'ring-2 ring-emerald-500 bg-emerald-50/70 dark:bg-emerald-500/20 border-emerald-500'
                                      : isHovered && isBlocked
                                      ? 'ring-2 ring-rose-500'
                                      : ''
                                  }`}
                                >
                                  {/* Top micro action row */}
                                  <div className="flex items-center justify-between gap-1">
                                    {student && dragPayload ? (
                                      <span
                                        role="button"
                                        tabIndex={-1}
                                        aria-label={`سحب ${student.name}`}
                                        onPointerDown={(e) => handleGripPointerDown(e, dragPayload)}
                                        className="touch-none cursor-grab active:cursor-grabbing text-slate-400 hover:text-emerald-600 dark:text-slate-500 dark:hover:text-emerald-300"
                                      >
                                        <GripVertical className="w-3.5 h-3.5" />
                                      </span>
                                    ) : (
                                      <span className="text-[10px] text-slate-400 dark:text-slate-500 tabular-nums">
                                        {fmt(rowIndex + 1)}-{fmt(col.columnNumber)}
                                      </span>
                                    )}

                                    <div className="flex items-center gap-0.5">
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleToggleBlocked(rowIndex, col.columnIndex);
                                        }}
                                        data-testid={`seat-toggle-x-${seatKey}`}
                                        title={isBlocked ? 'إلغاء علامة X' : 'وضع علامة X (حظر الموقع)'}
                                        className={`w-5 h-5 rounded-md flex items-center justify-center transition-colors ${
                                          isBlocked
                                            ? 'bg-rose-600 text-white hover:bg-rose-700'
                                            : 'text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:text-slate-500 dark:hover:bg-rose-500/20 dark:hover:text-rose-300'
                                        }`}
                                      >
                                        <Ban className="w-3 h-3" />
                                      </button>

                                      {student && (
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            handleClearSeat(rowIndex, col.columnIndex);
                                          }}
                                          data-testid={`seat-clear-${seatKey}`}
                                          title="إزالة الطالب"
                                          className="w-5 h-5 rounded-md flex items-center justify-center text-slate-400 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-500 dark:hover:bg-slate-700 dark:hover:text-slate-100"
                                        >
                                          <X className="w-3 h-3" />
                                        </button>
                                      )}
                                    </div>
                                  </div>

                                  {/* Cell Body */}
                                  {isBlocked ? (
                                    <div className="flex-1 flex items-center justify-center text-slate-600 dark:text-slate-300 font-black text-xl leading-none">
                                      ✕
                                    </div>
                                  ) : student ? (
                                    <div
                                      className="pt-0.5 space-y-0.5 min-w-0 relative"
                                      style={{
                                        fontFamily: resolveSeatingFontCss(mapState.textStyle.fontFamily),
                                        textAlign: mapState.textStyle.textAlign,
                                      }}
                                    >
                                      {mapState.numbering.enabled && sequenceMap.has(seatKey) && (
                                        <span
                                          data-testid={`board-seq-${seatKey}`}
                                          style={{
                                            fontFamily: resolveSeatingFontCss(mapState.numbering.fontFamily),
                                            color: mapState.numbering.color,
                                            fontWeight: mapState.numbering.fontWeight === 'bold' ? 800 : 400,
                                          }}
                                          className="inline-block text-[10px] tabular-nums ml-1"
                                        >
                                          #{fmt(sequenceMap.get(seatKey)!)}
                                        </span>
                                      )}
                                      <div
                                        style={{
                                          color: mapState.textStyle.nameColor,
                                          fontWeight: mapState.textStyle.fontWeight === 'bold' ? 800 : 400,
                                        }}
                                        className="text-[11px] leading-snug line-clamp-2 break-words"
                                      >
                                        {student.name}
                                      </div>
                                      <div
                                        style={{ color: mapState.textStyle.metaColor }}
                                        className="text-[10px] font-bold truncate"
                                      >
                                        {stuSec ? `${stuClass} / ${stuSec}` : stuClass}
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="flex-1 flex items-center justify-center text-[10px] font-semibold text-slate-400 dark:text-slate-500">
                                      {selectedPoolStudentId ? 'اضغط للإضافة هنا' : 'فارغ'}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="rounded-xl bg-slate-100/90 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-4 overflow-auto max-h-[680px]">
              {!canOutput ? (
                <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                  عدّل أبعاد الورقة أو الهوامش لعرض المعاينة
                </div>
              ) : (
                <div className="flex flex-col items-center gap-5 min-w-max mx-auto">
                  {(previewPageFilter === 'all'
                    ? metrics.pages
                    : metrics.pages.filter((p) => p.pageNumber === previewPageFilter)
                  ).map((p) => (
                    <div
                      key={`live-paper-${p.pageNumber}`}
                      style={{
                        width: `${scaledPageWidthPx}px`,
                        height: `${scaledPageHeightPx}px`,
                        overflow: 'hidden',
                      }}
                    >
                      <SeatingMapDocument
                        deskGroups={deskGroups}
                        cells={mapState.cells}
                        studentsById={studentsById}
                        classNameById={classNameById}
                        sectionNameById={sectionNameById}
                        metrics={metrics}
                        title={mapState.layout.title}
                        numbering={mapState.numbering}
                        textStyle={mapState.textStyle}
                        textBoxes={mapState.textBoxes}
                        selectedTextBoxId={selectedTextBoxId}
                        onSelectTextBox={setSelectedTextBoxId}
                        onTextBoxPointerDown={handleTextBoxPointerDown}
                        onTextBoxResizePointerDown={handleTextBoxResizePointerDown}
                        previewScale={previewScale}
                        previewPageGapPx={0}
                        isPreview
                        visiblePageNumber={p.pageNumber}
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Print Preview Modal */}
      {isPrintPreviewOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5"
          dir="rtl"
          role="dialog"
          aria-modal="true"
          aria-label="معاينة طباعة خريطة الشعب"
        >
          <div className="w-full max-w-6xl max-h-[92vh] rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl flex flex-col overflow-hidden">
            <div className="px-4 sm:px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Eye className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                  معاينة طباعة خريطة الشعب ({metrics.paperSize} · {metrics.orientation === 'landscape' ? 'أفقي' : 'عمودي'})
                </h3>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-1.5 h-9">
                  <button
                    type="button"
                    onClick={() => setPreviewScale((s) => Math.max(0.35, Number((s - 0.1).toFixed(2))))}
                    aria-label="تصغير"
                    className="p-1 hover:bg-slate-200/70 dark:hover:bg-slate-700 rounded"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-xs font-bold tabular-nums w-11 text-center">
                    {fmt(Math.round(previewScale * 100))}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setPreviewScale((s) => Math.min(1.4, Number((s + 0.1).toFixed(2))))}
                    aria-label="تكبير"
                    className="p-1 hover:bg-slate-200/70 dark:hover:bg-slate-700 rounded"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleExportPdf}
                  disabled={!canOutput || isExportingPdf || isPrinting}
                  className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-xs font-bold border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  <span>PDF</span>
                </button>
                <button
                  type="button"
                  onClick={handlePrint}
                  disabled={!canOutput || isPrinting || isExportingPdf}
                  className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>طباعة</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsPrintPreviewOpen(false)}
                  aria-label="إغلاق المعاينة"
                  className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto bg-slate-100 dark:bg-slate-950/70 p-4 sm:p-6">
              <div className="flex flex-col items-center gap-5 min-w-max mx-auto">
                {metrics.pages.map((p) => (
                  <div
                    key={`modal-paper-${p.pageNumber}`}
                    style={{
                      width: `${scaledPageWidthPx}px`,
                      height: `${scaledPageHeightPx}px`,
                      overflow: 'hidden',
                    }}
                  >
                    <SeatingMapDocument
                      deskGroups={deskGroups}
                      cells={mapState.cells}
                      studentsById={studentsById}
                      classNameById={classNameById}
                      sectionNameById={sectionNameById}
                      metrics={metrics}
                      title={mapState.layout.title}
                      numbering={mapState.numbering}
                      textStyle={mapState.textStyle}
                      textBoxes={mapState.textBoxes}
                      previewScale={previewScale}
                      previewPageGapPx={0}
                      isPreview
                      visiblePageNumber={p.pageNumber}
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Floating Drag Ghost Preview */}
      {activeDrag && (
        <div
          aria-hidden="true"
          style={{
            position: 'fixed',
            left: `${activeDrag.clientX + 12}px`,
            top: `${activeDrag.clientY + 12}px`,
            pointerEvents: 'none',
            zIndex: 9999,
          }}
          className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white shadow-xl text-xs font-bold flex items-center gap-1.5 border border-white/20"
        >
          <Layers className="w-3.5 h-3.5" />
          <span>{activeDrag.label}</span>
        </div>
      )}

      {/* Offscreen unscaled 1:1 mm document used identically by Print & PDF export */}
      {canOutput && (
        <div
          aria-hidden="true"
          style={{
            position: 'fixed',
            left: '-99999px',
            top: 0,
            pointerEvents: 'none',
            opacity: 0,
            zIndex: -1,
          }}
        >
          <SeatingMapDocument
            ref={printDocumentRef}
            deskGroups={deskGroups}
            cells={mapState.cells}
            studentsById={studentsById}
            classNameById={classNameById}
            sectionNameById={sectionNameById}
            metrics={metrics}
            title={mapState.layout.title}
            numbering={mapState.numbering}
            textStyle={mapState.textStyle}
            textBoxes={mapState.textBoxes}
            isPreview={false}
          />
        </div>
      )}
    </div>
  );
};
