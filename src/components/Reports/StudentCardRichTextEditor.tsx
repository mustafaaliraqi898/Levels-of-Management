import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Check,
  ChevronDown,
  Italic,
  Minus,
  Plus,
  Search,
  Strikethrough,
  Underline,
  X,
} from 'lucide-react';
import type {
  StudentCardElement,
  StudentCardFontWeight,
  StudentCardRichLine,
  StudentCardTextRunStyle,
} from '../../types';
import { buildElementFontFamilyCss } from '../../services/fontService';
import {
  applyParagraphStyleToRange,
  applyStyleToRange,
  compactRichLines,
  composeTextDecoration,
  diffAndSyncPlainText,
  ensureRichLines,
  extractRichSlice,
  getStyleAtSelection,
  mergeAvailableRichTextFonts,
  mergeRunStyles,
  normalizeHexColor,
  parseTextDecoration,
  replaceRangeWithRichSlice,
  replaceTextRange,
  resolveNumericWeight,
  RICH_TEXT_COLOR_PALETTE,
  RICH_TEXT_MAX_FONT_SIZE,
  RICH_TEXT_MIN_FONT_SIZE,
  richLinesToPlainText,
  sanitizeFontSize,
  sanitizeRichTextLines,
} from '../../utils/studentCardRichText';

const INTERNAL_RICH_MIME = 'application/x-schoolgrades-richtext';

// In-memory clipboard fallback for reliable internal copy/paste across environments
let memoryRichClipboard: { plain: string; lines: StudentCardRichLine[] } | null = null;

function resolveRunInlineStyle(
  style: StudentCardTextRunStyle | undefined,
  baseElement: StudentCardElement
): React.CSSProperties | undefined {
  if (!style || Object.keys(style).length === 0) return undefined;
  const css: React.CSSProperties = {};
  if (style.fontFamily) {
    css.fontFamily = buildElementFontFamilyCss(style.fontFamily);
  }
  if (style.fontSize !== undefined) {
    css.fontSize = `${style.fontSize}pt`;
  }
  if (style.fontWeight !== undefined) {
    css.fontWeight = resolveNumericWeight(style.fontWeight);
  }
  if (style.fontStyle) {
    css.fontStyle = style.fontStyle;
  }
  if (style.textDecoration) {
    css.textDecoration = style.textDecoration;
  }
  if (style.fontColor) {
    const safeColor = normalizeHexColor(style.fontColor);
    if (safeColor) css.color = safeColor;
  }
  if (style.fontSize !== undefined && baseElement.lineHeight) {
    css.lineHeight = 'inherit';
  }
  return Object.keys(css).length > 0 ? css : undefined;
}

/**
 * Pure, DOMPurify-safe renderer for structured rich-text lines.
 * Renders strictly <div>, <span>, and <br /> with validated inline styles (zero raw HTML).
 */
export const StudentCardRichTextDisplay: React.FC<{
  lines: StudentCardRichLine[];
  element: StudentCardElement;
  emptyPlaceholder?: string;
}> = ({ lines, element, emptyPlaceholder = '' }) => {
  const plain = richLinesToPlainText(lines);
  if (!plain && emptyPlaceholder) {
    return (
      <span style={{ display: 'block', width: '100%' }}>{emptyPlaceholder}</span>
    );
  }

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        width: '100%',
      }}
    >
      {lines.map((line, lineIdx) => {
        const lineAlign = line.align || element.textAlign || 'right';
        const lineDir = line.direction || element.direction || 'rtl';
        const lineHasText = line.runs.some((r) => r.text.length > 0);

        return (
          <div
            key={lineIdx}
            dir={lineDir}
            style={{
              textAlign: lineAlign,
              direction: lineDir,
              width: '100%',
              minHeight: lineHasText ? undefined : '1.2em',
              whiteSpace: 'pre-wrap',
              overflowWrap: 'break-word',
              unicodeBidi: 'plaintext',
            }}
          >
            {lineHasText ? (
              line.runs.map((run, runIdx) => {
                if (!run.text) return null;
                const runStyle = resolveRunInlineStyle(run.style, element);
                return (
                  <span key={runIdx} style={runStyle}>
                    {run.text}
                  </span>
                );
              })
            ) : (
              <br />
            )}
          </div>
        );
      })}
    </div>
  );
};

// ---------------- DOM Selection ↔ Plain-Text Offset Mapping ----------------

function getLineDivElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.children).filter(
    (node): node is HTMLElement =>
      node.nodeType === 1 && (node as HTMLElement).dataset?.rtLine !== undefined
  );
}

function getOffsetWithinLine(lineEl: HTMLElement, targetNode: Node, targetOffset: number): number {
  let count = 0;
  const walker = document.createTreeWalker(lineEl, NodeFilter.SHOW_TEXT);
  let current = walker.nextNode();
  while (current) {
    const len = current.textContent?.length ?? 0;
    if (current === targetNode) {
      return count + Math.max(0, Math.min(len, targetOffset));
    }
    count += len;
    current = walker.nextNode();
  }

  if (targetNode === lineEl || lineEl.contains(targetNode)) {
    let acc = 0;
    const childNodes = Array.from(targetNode.childNodes);
    const limit = Math.max(0, Math.min(childNodes.length, targetOffset));
    if (targetNode === lineEl) {
      for (let i = 0; i < limit; i += 1) {
        const ch = childNodes[i];
        if (ch.nodeType === 1 && (ch as HTMLElement).tagName === 'BR') continue;
        acc += ch.textContent?.length ?? 0;
      }
      return acc;
    }
  }
  return count;
}

function domPointToDocOffset(
  container: HTMLElement,
  node: Node,
  offset: number
): number {
  const lineDivs = getLineDivElements(container);
  if (lineDivs.length === 0) return 0;

  let docOffset = 0;
  for (let i = 0; i < lineDivs.length; i += 1) {
    const lineEl = lineDivs[i];
    const lineLen = lineEl.textContent?.length ?? 0;
    if (node === lineEl || lineEl.contains(node)) {
      return docOffset + Math.min(lineLen, getOffsetWithinLine(lineEl, node, offset));
    }
    docOffset += lineLen;
    if (i < lineDivs.length - 1) docOffset += 1;
  }

  if (node === container) {
    const childIdx = Math.max(0, Math.min(lineDivs.length, offset));
    if (childIdx >= lineDivs.length) return docOffset;
    let acc = 0;
    for (let i = 0; i < childIdx; i += 1) {
      acc += (lineDivs[i].textContent?.length ?? 0) + 1;
    }
    return acc;
  }

  return 0;
}

function domSelectionToDocRange(container: HTMLElement): { start: number; end: number } | null {
  if (typeof window === 'undefined') return null;
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return null;
  const range = sel.getRangeAt(0);
  if (
    !container.contains(range.startContainer) ||
    !container.contains(range.endContainer)
  ) {
    return null;
  }
  const a = domPointToDocOffset(container, range.startContainer, range.startOffset);
  const b = domPointToDocOffset(container, range.endContainer, range.endOffset);
  return a <= b ? { start: a, end: b } : { start: b, end: a };
}

function docOffsetToDomPoint(
  container: HTMLElement,
  targetDocOffset: number
): { node: Node; offset: number } | null {
  const lineDivs = getLineDivElements(container);
  if (lineDivs.length === 0) return null;

  let remaining = Math.max(0, targetDocOffset);
  for (let i = 0; i < lineDivs.length; i += 1) {
    const lineEl = lineDivs[i];
    const lineTextLen = lineEl.textContent?.length ?? 0;

    if (remaining <= lineTextLen || i === lineDivs.length - 1) {
      const targetInLine = Math.min(remaining, lineTextLen);
      const walker = document.createTreeWalker(lineEl, NodeFilter.SHOW_TEXT);
      let current = walker.nextNode();
      let acc = 0;
      while (current) {
        const len = current.textContent?.length ?? 0;
        if (targetInLine <= acc + len) {
          return { node: current, offset: Math.max(0, targetInLine - acc) };
        }
        acc += len;
        current = walker.nextNode();
      }
      return { node: lineEl, offset: 0 };
    }

    remaining -= lineTextLen + 1;
  }

  return null;
}

function restoreDocRangeToDom(
  container: HTMLElement,
  start: number,
  end: number
): void {
  if (typeof window === 'undefined') return;
  const sel = window.getSelection();
  if (!sel) return;
  const startPt = docOffsetToDomPoint(container, start);
  const endPt = docOffsetToDomPoint(container, end);
  if (!startPt || !endPt) return;

  try {
    const range = document.createRange();
    range.setStart(startPt.node, startPt.offset);
    range.setEnd(endPt.node, endPt.offset);
    sel.removeAllRanges();
    sel.addRange(range);
  } catch {
    // ignore
  }
}

function readPlainTextFromEditorDom(container: HTMLElement): string {
  const lineDivs = getLineDivElements(container);
  if (lineDivs.length === 0) {
    return (container.textContent || '').replace(/\r?\n/g, '');
  }
  return lineDivs.map((el) => (el.textContent || '').replace(/\r?\n/g, '')).join('\n');
}

function buildSafeInlineCssString(
  style: StudentCardTextRunStyle | undefined
): string {
  if (!style) return '';
  const parts: string[] = [];
  if (style.fontFamily) {
    parts.push(`font-family:${buildElementFontFamilyCss(style.fontFamily)}`);
  }
  if (style.fontSize !== undefined) {
    parts.push(`font-size:${style.fontSize}pt`);
  }
  if (style.fontWeight !== undefined) {
    parts.push(`font-weight:${resolveNumericWeight(style.fontWeight)}`);
  }
  if (style.fontStyle) {
    parts.push(`font-style:${style.fontStyle}`);
  }
  if (style.textDecoration) {
    parts.push(`text-decoration:${style.textDecoration}`);
  }
  if (style.fontColor) {
    const safeColor = normalizeHexColor(style.fontColor);
    if (safeColor) parts.push(`color:${safeColor}`);
  }
  return parts.join(';');
}

function renderRichLinesIntoDom(
  container: HTMLElement,
  lines: StudentCardRichLine[],
  element: StudentCardElement
): void {
  const fragment = document.createDocumentFragment();
  const baseAlign = element.textAlign || 'right';
  const baseDir = element.direction || 'rtl';

  lines.forEach((line, lineIdx) => {
    const lineDiv = document.createElement('div');
    lineDiv.dataset.rtLine = String(lineIdx);
    const lineAlign = line.align || baseAlign;
    const lineDir = line.direction || baseDir;
    lineDiv.dir = lineDir;
    lineDiv.style.textAlign = lineAlign;
    lineDiv.style.direction = lineDir;
    lineDiv.style.width = '100%';
    lineDiv.style.whiteSpace = 'pre-wrap';
    lineDiv.style.overflowWrap = 'break-word';
    lineDiv.style.unicodeBidi = 'plaintext';

    const hasChars = line.runs.some((r) => r.text.length > 0);
    if (!hasChars) {
      lineDiv.style.minHeight = '1.2em';
      lineDiv.appendChild(document.createElement('br'));
    } else {
      line.runs.forEach((run) => {
        if (!run.text) return;
        const span = document.createElement('span');
        const cssText = buildSafeInlineCssString(run.style);
        if (cssText) {
          span.style.cssText = cssText;
        }
        span.textContent = run.text;
        lineDiv.appendChild(span);
      });
    }

    fragment.appendChild(lineDiv);
  });

  container.textContent = '';
  container.appendChild(fragment);
}

// ---------------- Microsoft Word-Style Floating Toolbar Editor ----------------

export interface StudentCardRichTextInlineEditorProps {
  element: StudentCardElement;
  baseStyle: React.CSSProperties;
  deviceFonts?: string[];
  onCommitRichText: (
    elementId: string,
    plainText: string,
    richText: StudentCardRichLine[] | undefined
  ) => void;
  onExitEditing: () => void;
}

export const StudentCardRichTextInlineEditor: React.FC<
  StudentCardRichTextInlineEditorProps
> = ({
  element,
  baseStyle,
  deviceFonts = [],
  onCommitRichText,
  onExitEditing,
}) => {
  const editorRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const fontSearchRef = useRef<HTMLInputElement>(null);

  const initialLines = useMemo(() => ensureRichLines(element), [element.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const [lines, setLines] = useState<StudentCardRichLine[]>(initialLines);
  const linesRef = useRef<StudentCardRichLine[]>(initialLines);

  const [selectionRange, setSelectionRange] = useState<{ start: number; end: number }>(() => {
    const len = richLinesToPlainText(initialLines).length;
    return { start: len, end: len };
  });
  const selectionRangeRef = useRef(selectionRange);

  const typingStyleRef = useRef<StudentCardTextRunStyle | null | undefined>(undefined);
  const isComposingRef = useRef(false);
  const lastAppliedElementIdRef = useRef<string | null>(null);
  const pendingRestoreRangeRef = useRef<{ start: number; end: number } | null>(null);

  // Toolbar UI state
  const [toolbarPos, setToolbarPos] = useState<{ top: number; left: number; ready: boolean }>({
    top: 12,
    left: 12,
    ready: false,
  });
  const [fontMenuOpen, setFontMenuOpen] = useState(false);
  const [weightMenuOpen, setWeightMenuOpen] = useState(false);
  const [fontQuery, setFontQuery] = useState('');
  const [hexDraft, setHexDraft] = useState('');
  const [hexInvalid, setHexInvalid] = useState(false);
  const [sizeDraft, setSizeDraft] = useState('');

  const availableFonts = useMemo(
    () => mergeAvailableRichTextFonts(deviceFonts),
    [deviceFonts]
  );

  const filteredFonts = useMemo(() => {
    const q = fontQuery.trim().toLowerCase();
    if (!q) return availableFonts;
    return availableFonts.filter((f) => f.toLowerCase().includes(q));
  }, [availableFonts, fontQuery]);

  useEffect(() => {
    linesRef.current = lines;
  }, [lines]);

  useEffect(() => {
    selectionRangeRef.current = selectionRange;
  }, [selectionRange]);

  const activeStyle = useMemo(
    () => getStyleAtSelection(lines, selectionRange.start, selectionRange.end, element),
    [lines, selectionRange.start, selectionRange.end, element]
  );

  useEffect(() => {
    const typed = typingStyleRef.current;
    const effectiveColor =
      (typed && typed.fontColor) || activeStyle.fontColor || '#000000';
    const effectiveSize =
      typed && typed.fontSize !== undefined ? typed.fontSize : activeStyle.fontSize;
    setHexDraft(effectiveColor);
    setHexInvalid(false);
    setSizeDraft(String(effectiveSize));
  }, [activeStyle.fontColor, activeStyle.fontSize, selectionRange.start, selectionRange.end]);

  // Position floating toolbar near the actual text selection bounding rect (Microsoft Word style)
  const updateToolbarPosition = useCallback(() => {
    const sel = window.getSelection();
    const toolbarEl = toolbarRef.current;
    const tbWidth = toolbarEl ? toolbarEl.offsetWidth : 440;
    const tbHeight = toolbarEl ? toolbarEl.offsetHeight : 54;
    const margin = 10;

    if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
      const range = sel.getRangeAt(0);
      const rect = range.getBoundingClientRect();
      if (rect.width > 0 || rect.height > 0) {
        let left = rect.left + rect.width / 2 - tbWidth / 2;
        left = Math.max(margin, Math.min(window.innerWidth - tbWidth - margin, left));

        let top = rect.top - tbHeight - 8;
        if (top < margin) {
          top = Math.min(window.innerHeight - tbHeight - margin, rect.bottom + 8);
        }
        setToolbarPos({ top: Math.round(top), left: Math.round(left), ready: true });
        return;
      }
    }

    const ed = editorRef.current;
    if (!ed) return;
    const edRect = ed.getBoundingClientRect();
    let left = edRect.left + edRect.width / 2 - tbWidth / 2;
    left = Math.max(margin, Math.min(window.innerWidth - tbWidth - margin, left));
    let top = edRect.top - tbHeight - 10;
    if (top < margin) {
      top = Math.min(window.innerHeight - tbHeight - margin, edRect.bottom + 10);
    }
    setToolbarPos({ top: Math.round(top), left: Math.round(left), ready: true });
  }, []);

  useLayoutEffect(() => {
    const ed = editorRef.current;
    if (!ed) return;
    if (lastAppliedElementIdRef.current !== element.id) {
      lastAppliedElementIdRef.current = element.id;
      const freshLines = ensureRichLines(element);
      linesRef.current = freshLines;
      setLines(freshLines);
      renderRichLinesIntoDom(ed, freshLines, element);
      ed.focus({ preventScroll: true });
      const endPos = richLinesToPlainText(freshLines).length;
      setSelectionRange({ start: endPos, end: endPos });
      selectionRangeRef.current = { start: endPos, end: endPos };
      restoreDocRangeToDom(ed, endPos, endPos);
      updateToolbarPosition();
    }
  }, [element, updateToolbarPosition]);

  useEffect(() => {
    updateToolbarPosition();
    window.addEventListener('resize', updateToolbarPosition);
    window.addEventListener('scroll', updateToolbarPosition, true);
    const raf = requestAnimationFrame(updateToolbarPosition);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', updateToolbarPosition);
      window.removeEventListener('scroll', updateToolbarPosition, true);
    };
  }, [updateToolbarPosition, fontMenuOpen, weightMenuOpen, lines.length]);

  const commitLines = useCallback(
    (
      nextLines: StudentCardRichLine[],
      nextRange: { start: number; end: number },
      shouldRenderDom = true
    ) => {
      linesRef.current = nextLines;
      setLines(nextLines);
      selectionRangeRef.current = nextRange;
      setSelectionRange(nextRange);

      const plain = richLinesToPlainText(nextLines);
      const compacted = compactRichLines(nextLines);
      onCommitRichText(element.id, plain, compacted);

      if (shouldRenderDom && editorRef.current) {
        renderRichLinesIntoDom(editorRef.current, nextLines, element);
        pendingRestoreRangeRef.current = nextRange;
        if (document.activeElement === editorRef.current) {
          restoreDocRangeToDom(editorRef.current, nextRange.start, nextRange.end);
        }
      }
    },
    [element, onCommitRichText]
  );

  useLayoutEffect(() => {
    const pending = pendingRestoreRangeRef.current;
    if (!pending || !editorRef.current) return;
    pendingRestoreRangeRef.current = null;
    if (document.activeElement === editorRef.current) {
      restoreDocRangeToDom(editorRef.current, pending.start, pending.end);
    }
  }, [lines]);

  useEffect(() => {
    const handleSelectionChange = () => {
      if (isComposingRef.current) return;
      const ed = editorRef.current;
      if (!ed) return;
      const mapped = domSelectionToDocRange(ed);
      if (!mapped) return;
      const prev = selectionRangeRef.current;
      if (prev.start !== mapped.start || prev.end !== mapped.end) {
        selectionRangeRef.current = mapped;
        setSelectionRange(mapped);
        typingStyleRef.current = undefined;
        updateToolbarPosition();
      }
    };
    document.addEventListener('selectionchange', handleSelectionChange);
    return () => {
      document.removeEventListener('selectionchange', handleSelectionChange);
    };
  }, [updateToolbarPosition]);

  // Apply run style patch to selected range or typing style
  const handleApplyRunStyle = useCallback(
    (patch: Partial<StudentCardTextRunStyle>, refocusEditor = true) => {
      const range = selectionRangeRef.current;
      if (range.start === range.end) {
        const baseRunStyle =
          typingStyleRef.current !== undefined
            ? typingStyleRef.current || undefined
            : activeStyle.runStyle;
        typingStyleRef.current = mergeRunStyles(baseRunStyle, patch) || null;
        if (patch.fontColor !== undefined) {
          const norm = normalizeHexColor(patch.fontColor);
          if (norm) setHexDraft(norm);
        }
        if (patch.fontSize !== undefined) {
          setSizeDraft(String(patch.fontSize));
        }
        setLines((prev) => [...prev]);
        if (refocusEditor && editorRef.current) {
          editorRef.current.focus({ preventScroll: true });
          restoreDocRangeToDom(editorRef.current, range.start, range.end);
        }
        return;
      }

      typingStyleRef.current = undefined;
      const nextLines = applyStyleToRange(linesRef.current, range.start, range.end, patch);
      commitLines(nextLines, range, true);
      if (refocusEditor && editorRef.current) {
        editorRef.current.focus({ preventScroll: true });
        restoreDocRangeToDom(editorRef.current, range.start, range.end);
      }
    },
    [activeStyle.runStyle, commitLines]
  );

  const displayStyle = useMemo(() => {
    const typed = typingStyleRef.current;
    if (selectionRange.start !== selectionRange.end || typed === undefined) {
      return activeStyle;
    }
    const mergedWeight: StudentCardFontWeight =
      typed?.fontWeight ?? activeStyle.fontWeight;
    const mergedDecoration =
      typed?.textDecoration ?? activeStyle.textDecoration;
    const dec = parseTextDecoration(mergedDecoration);
    const mergedStyle = typed?.fontStyle ?? activeStyle.fontStyle;
    return {
      ...activeStyle,
      fontFamily: typed?.fontFamily ?? activeStyle.fontFamily,
      fontSize: typed?.fontSize ?? activeStyle.fontSize,
      fontWeight: mergedWeight,
      fontStyle: mergedStyle,
      textDecoration: mergedDecoration,
      fontColor: typed?.fontColor ?? activeStyle.fontColor,
      isBold: resolveNumericWeight(mergedWeight) >= 700,
      isItalic: mergedStyle === 'italic',
      isUnderline: dec.underline,
      isStrikethrough: dec.strikethrough,
    };
  }, [activeStyle, selectionRange.start, selectionRange.end, lines]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleApplyTextEdit = useCallback(
    (start: number, end: number, insertedText: string) => {
      const effectiveTypingStyle =
        typingStyleRef.current !== undefined
          ? typingStyleRef.current
          : undefined;
      const { lines: nextLines, nextCaret } = replaceTextRange(
        linesRef.current,
        start,
        end,
        insertedText,
        effectiveTypingStyle
      );
      commitLines(nextLines, { start: nextCaret, end: nextCaret }, true);
    },
    [commitLines]
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      if (fontMenuOpen) {
        setFontMenuOpen(false);
        return;
      }
      if (weightMenuOpen) {
        setWeightMenuOpen(false);
        return;
      }
      onExitEditing();
      return;
    }

    if (isComposingRef.current) return;

    const ed = editorRef.current;
    if (!ed) return;
    const currentRange = domSelectionToDocRange(ed) || selectionRangeRef.current;
    const plain = richLinesToPlainText(linesRef.current);

    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      const key = e.key.toLowerCase();
      if (key === 'b') {
        e.preventDefault();
        handleApplyRunStyle({ fontWeight: displayStyle.isBold ? '400' : '700' });
        return;
      }
      if (key === 'i') {
        e.preventDefault();
        handleApplyRunStyle({ fontStyle: displayStyle.isItalic ? 'normal' : 'italic' });
        return;
      }
      if (key === 'u') {
        e.preventDefault();
        const nextDec = composeTextDecoration(
          !displayStyle.isUnderline,
          displayStyle.isStrikethrough
        );
        handleApplyRunStyle({ textDecoration: nextDec });
        return;
      }
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      handleApplyTextEdit(currentRange.start, currentRange.end, '\n');
      return;
    }

    if (e.key === 'Backspace') {
      e.preventDefault();
      if (currentRange.start !== currentRange.end) {
        handleApplyTextEdit(currentRange.start, currentRange.end, '');
      } else if (currentRange.start > 0) {
        handleApplyTextEdit(currentRange.start - 1, currentRange.start, '');
      }
      return;
    }

    if (e.key === 'Delete') {
      e.preventDefault();
      if (currentRange.start !== currentRange.end) {
        handleApplyTextEdit(currentRange.start, currentRange.end, '');
      } else if (currentRange.start < plain.length) {
        handleApplyTextEdit(currentRange.start, currentRange.start + 1, '');
      }
      return;
    }
  };

  const handleBeforeInput = (e: React.FormEvent<HTMLDivElement>) => {
    if (isComposingRef.current) return;
    const native = e.nativeEvent as InputEvent;
    const inputType = native.inputType;
    if (!inputType) return;

    const ed = editorRef.current;
    if (!ed) return;
    const currentRange = domSelectionToDocRange(ed) || selectionRangeRef.current;

    if (
      inputType === 'insertText' &&
      typeof native.data === 'string' &&
      !native.isComposing
    ) {
      e.preventDefault();
      handleApplyTextEdit(currentRange.start, currentRange.end, native.data);
      return;
    }

    if (inputType === 'insertLineBreak' || inputType === 'insertParagraph') {
      e.preventDefault();
      handleApplyTextEdit(currentRange.start, currentRange.end, '\n');
      return;
    }

    if (inputType === 'deleteContentBackward') {
      e.preventDefault();
      if (currentRange.start !== currentRange.end) {
        handleApplyTextEdit(currentRange.start, currentRange.end, '');
      } else if (currentRange.start > 0) {
        handleApplyTextEdit(currentRange.start - 1, currentRange.start, '');
      }
      return;
    }

    if (inputType === 'deleteContentForward') {
      e.preventDefault();
      const plain = richLinesToPlainText(linesRef.current);
      if (currentRange.start !== currentRange.end) {
        handleApplyTextEdit(currentRange.start, currentRange.end, '');
      } else if (currentRange.start < plain.length) {
        handleApplyTextEdit(currentRange.start, currentRange.start + 1, '');
      }
      return;
    }

    if (inputType === 'deleteByCut') {
      e.preventDefault();
      if (currentRange.start !== currentRange.end) {
        handleApplyTextEdit(currentRange.start, currentRange.end, '');
      }
    }
  };

  const handleInputFallback = () => {
    if (isComposingRef.current) return;
    const ed = editorRef.current;
    if (!ed) return;
    const nextPlain = readPlainTextFromEditorDom(ed);
    const prevPlain = richLinesToPlainText(linesRef.current);
    if (nextPlain === prevPlain) return;
    const mapped = domSelectionToDocRange(ed) || {
      start: nextPlain.length,
      end: nextPlain.length,
    };
    const synced = diffAndSyncPlainText(linesRef.current, nextPlain);
    commitLines(synced, mapped, true);
  };

  const handleCopy = (e: React.ClipboardEvent<HTMLDivElement>) => {
    const ed = editorRef.current;
    if (!ed) return;
    const range = domSelectionToDocRange(ed) || selectionRangeRef.current;
    if (range.start === range.end) return;

    const sliced = extractRichSlice(linesRef.current, range.start, range.end);
    const plain = richLinesToPlainText(sliced);
    memoryRichClipboard = { plain, lines: sliced };

    e.preventDefault();
    e.clipboardData.setData('text/plain', plain);
    try {
      e.clipboardData.setData(INTERNAL_RICH_MIME, JSON.stringify(sliced));
    } catch {
      // ignore
    }
  };

  const handleCut = (e: React.ClipboardEvent<HTMLDivElement>) => {
    handleCopy(e);
    const ed = editorRef.current;
    if (!ed) return;
    const range = domSelectionToDocRange(ed) || selectionRangeRef.current;
    if (range.start !== range.end) {
      handleApplyTextEdit(range.start, range.end, '');
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const ed = editorRef.current;
    if (!ed) return;
    const range = domSelectionToDocRange(ed) || selectionRangeRef.current;
    const plain = e.clipboardData.getData('text/plain') || '';

    let internalSlice: StudentCardRichLine[] | undefined;
    try {
      const rawInternal = e.clipboardData.getData(INTERNAL_RICH_MIME);
      if (rawInternal) {
        const parsed = JSON.parse(rawInternal);
        internalSlice = sanitizeRichTextLines(parsed);
      }
    } catch {
      internalSlice = undefined;
    }

    if (!internalSlice && memoryRichClipboard && memoryRichClipboard.plain === plain) {
      internalSlice = sanitizeRichTextLines(memoryRichClipboard.lines);
    }

    if (internalSlice && internalSlice.length > 0) {
      const { lines: nextLines, nextCaret } = replaceRangeWithRichSlice(
        linesRef.current,
        range.start,
        range.end,
        internalSlice
      );
      commitLines(nextLines, { start: nextCaret, end: nextCaret }, true);
      return;
    }

    if (plain) {
      handleApplyTextEdit(range.start, range.end, plain);
    }
  };

  const handleEditorBlur = (e: React.FocusEvent<HTMLDivElement>) => {
    const nextTarget = e.relatedTarget as HTMLElement | null;
    if (nextTarget?.closest?.('[data-rich-text-toolbar="true"]')) {
      return;
    }
    setTimeout(() => {
      const active = document.activeElement as HTMLElement | null;
      if (
        active === editorRef.current ||
        active?.closest?.('[data-rich-text-toolbar="true"]')
      ) {
        return;
      }
      onExitEditing();
    }, 80);
  };

  const handleCommitSizeInput = (raw: string) => {
    setSizeDraft(raw);
    const num = parseFloat(raw);
    if (!Number.isFinite(num)) return;
    const valid = sanitizeFontSize(num);
    if (valid !== undefined) {
      handleApplyRunStyle({ fontSize: valid }, false);
    }
  };

  const handleCommitHexInput = (raw: string) => {
    setHexDraft(raw);
    const trimmed = raw.trim();
    if (!trimmed) {
      setHexInvalid(false);
      return;
    }
    const norm = normalizeHexColor(trimmed);
    if (norm) {
      setHexInvalid(false);
      handleApplyRunStyle({ fontColor: norm }, false);
    } else {
      setHexInvalid(true);
    }
  };

  const hasSelection = selectionRange.start !== selectionRange.end;
  const showToolbar = hasSelection || fontMenuOpen || weightMenuOpen;

  const weightOptions: Array<{ label: string; value: StudentCardFontWeight }> = [
    { label: 'عادي (Normal)', value: '400' },
    { label: 'متوسط (Medium)', value: '500' },
    { label: 'نصف عريض (SemiBold)', value: '600' },
    { label: 'عريض (Bold)', value: '700' },
    { label: 'ثقيل (ExtraBold)', value: '800' },
  ];

  const currentWeightLabel =
    weightOptions.find((w) => w.value === displayStyle.fontWeight)?.label || 'نصف عريض';

  const toolbarPortal =
    typeof document !== 'undefined' && showToolbar
      ? createPortal(
          <div
            ref={toolbarRef}
            data-rich-text-toolbar="true"
            className="no-print fixed z-[9999] bg-white dark:bg-[#111111] border border-[#CBD5E1] dark:border-[#2E2E2E] rounded-xl shadow-[0_16px_48px_rgba(15,23,42,0.26)] p-2 flex flex-wrap items-center gap-2 select-none animate-in fade-in zoom-in-95 duration-100"
            dir="rtl"
            style={{
              top: `${toolbarPos.top}px`,
              left: `${toolbarPos.left}px`,
              opacity: toolbarPos.ready ? 1 : 0,
              pointerEvents: toolbarPos.ready ? 'auto' : 'none',
              maxWidth: 'calc(100vw - 20px)',
            }}
            onMouseDown={(e) => e.preventDefault()}
          >
            {/* 1. Font Family Selector */}
            <div className="relative">
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setFontMenuOpen((prev) => {
                    const next = !prev;
                    if (next) {
                      setWeightMenuOpen(false);
                      setTimeout(() => fontSearchRef.current?.focus(), 20);
                    }
                    return next;
                  });
                }}
                className="h-7 min-w-[130px] max-w-[170px] px-2 rounded-lg bg-[#F8FAFC] dark:bg-[#1A1A1A] border border-[#DCE3ED] dark:border-[#2F2F2F] text-[11px] text-[#0F172A] dark:text-[#FFFFFF] flex items-center justify-between gap-1.5 cursor-pointer hover:border-[#3156C9]"
                title="نوع الخط للنص المحدد"
              >
                <span
                  className="truncate font-bold"
                  style={{
                    fontFamily: buildElementFontFamilyCss(displayStyle.fontFamily),
                  }}
                >
                  {activeStyle.hasMixedFontFamily ? 'خطوط متعددة' : displayStyle.fontFamily}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
              </button>

              {fontMenuOpen && (
                <div
                  data-rich-text-toolbar="true"
                  className="absolute right-0 top-full mt-1 w-64 bg-white dark:bg-[#111111] border border-[#CBD5E1] dark:border-[#2E2E2E] rounded-xl shadow-2xl p-2 z-[10000] flex flex-col gap-1.5"
                  dir="rtl"
                  onMouseDown={(e) => e.preventDefault()}
                >
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#64748B] absolute right-2 top-2" />
                    <input
                      ref={fontSearchRef}
                      type="text"
                      value={fontQuery}
                      onChange={(e) => setFontQuery(e.target.value)}
                      placeholder="ابحث عن الخط..."
                      className="w-full h-7 pr-7 pl-2 text-[11px] rounded-md bg-[#F8FAFC] dark:bg-[#1A1A1A] border border-[#DCE3ED] dark:border-[#2F2F2F] text-[#0F172A] dark:text-white focus:outline-hidden focus:border-[#3156C9]"
                    />
                  </div>
                  <div className="max-h-52 overflow-y-auto flex flex-col gap-0.5">
                    {filteredFonts.length === 0 ? (
                      <div className="py-3 text-center text-[11px] text-[#64748B]">
                        لا توجد نتائج
                      </div>
                    ) : (
                      filteredFonts.map((fontName) => {
                        const isCurrent =
                          !activeStyle.hasMixedFontFamily &&
                          displayStyle.fontFamily.toLowerCase() ===
                            fontName.toLowerCase();
                        return (
                          <button
                            key={fontName}
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => {
                              handleApplyRunStyle({ fontFamily: fontName }, true);
                              setFontMenuOpen(false);
                              setFontQuery('');
                            }}
                            className={`w-full px-2 py-1.5 rounded-md flex items-center justify-between gap-2 text-right cursor-pointer transition-colors ${
                              isCurrent
                                ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black'
                                : 'hover:bg-[#EDF1F7] dark:hover:bg-[#1D1D1D] text-[#0F172A] dark:text-white'
                            }`}
                          >
                            <span
                              className="truncate text-xs font-medium"
                              style={{ fontFamily: buildElementFontFamilyCss(fontName) }}
                            >
                              {fontName}
                            </span>
                            <span
                              className={`text-[11px] shrink-0 ${
                                isCurrent
                                  ? 'text-white/90 dark:text-black/80'
                                  : 'text-[#64748B] dark:text-[#A3A3A3]'
                              }`}
                              style={{ fontFamily: buildElementFontFamilyCss(fontName) }}
                            >
                              أبجد
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* 2. Font Size (pt) */}
            <div
              className="flex items-center h-7 rounded-lg bg-[#F8FAFC] dark:bg-[#1A1A1A] border border-[#DCE3ED] dark:border-[#2F2F2F] overflow-hidden"
              onMouseDown={(e) => e.preventDefault()}
            >
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  const next = Math.max(
                    RICH_TEXT_MIN_FONT_SIZE,
                    Math.round((displayStyle.fontSize - 1) * 10) / 10
                  );
                  handleApplyRunStyle({ fontSize: next }, true);
                }}
                className="px-1 h-full hover:bg-[#E2E8F0] dark:hover:bg-[#2A2A2A] text-[#334155] dark:text-white cursor-pointer"
                title="تصغير الحجم"
              >
                <Minus className="w-3 h-3" />
              </button>
              <input
                type="number"
                min={RICH_TEXT_MIN_FONT_SIZE}
                max={RICH_TEXT_MAX_FONT_SIZE}
                step={0.5}
                value={sizeDraft}
                onChange={(e) => handleCommitSizeInput(e.target.value)}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    const valid = sanitizeFontSize(parseFloat(sizeDraft));
                    if (valid !== undefined) {
                      handleApplyRunStyle({ fontSize: valid }, true);
                    }
                  }
                }}
                className="w-10 h-full text-center text-[11px] font-mono bg-transparent text-[#0F172A] dark:text-white focus:outline-hidden"
                title="حجم الخط بالنقاط (pt)"
                aria-label="حجم الخط بالنقاط"
              />
              <span className="text-[9px] text-[#64748B] pl-0.5">pt</span>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  const next = Math.min(
                    RICH_TEXT_MAX_FONT_SIZE,
                    Math.round((displayStyle.fontSize + 1) * 10) / 10
                  );
                  handleApplyRunStyle({ fontSize: next }, true);
                }}
                className="px-1 h-full hover:bg-[#E2E8F0] dark:hover:bg-[#2A2A2A] text-[#334155] dark:text-white cursor-pointer"
                title="تكبير الحجم"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>

            {/* 3. Font Color */}
            <div
              className="flex items-center gap-1 h-7 px-1.5 rounded-lg bg-[#F8FAFC] dark:bg-[#1A1A1A] border border-[#DCE3ED] dark:border-[#2F2F2F]"
              onMouseDown={(e) => e.preventDefault()}
            >
              <input
                type="color"
                value={normalizeHexColor(displayStyle.fontColor) || '#000000'}
                onChange={(e) => handleApplyRunStyle({ fontColor: e.target.value }, false)}
                className="w-5 h-5 rounded cursor-pointer border-0 bg-transparent p-0"
                title="اختيار لون النص"
                aria-label="لون النص"
              />
              <input
                type="text"
                dir="ltr"
                value={hexDraft}
                maxLength={7}
                onChange={(e) => handleCommitHexInput(e.target.value)}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    const norm = normalizeHexColor(hexDraft);
                    if (norm) {
                      handleApplyRunStyle({ fontColor: norm }, true);
                    }
                  }
                }}
                placeholder="#000000"
                className={`w-[56px] text-[10px] font-mono text-center bg-transparent focus:outline-hidden ${
                  hexInvalid
                    ? 'text-red-600 dark:text-red-400 font-bold'
                    : 'text-[#0F172A] dark:text-white'
                }`}
                title="رمز HEX"
                aria-label="رمز اللون HEX"
              />
            </div>

            {/* 4. Font Weight Selector */}
            <div className="relative">
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setWeightMenuOpen((prev) => {
                    const next = !prev;
                    if (next) setFontMenuOpen(false);
                    return next;
                  });
                }}
                className="h-7 px-2 rounded-lg bg-[#F8FAFC] dark:bg-[#1A1A1A] border border-[#DCE3ED] dark:border-[#2F2F2F] text-[11px] text-[#0F172A] dark:text-[#FFFFFF] flex items-center gap-1 cursor-pointer hover:border-[#3156C9]"
                title="وزن الخط (Font Weight)"
              >
                <span className="font-bold truncate max-w-[95px]">{currentWeightLabel}</span>
                <ChevronDown className="w-3 h-3 text-[#64748B] shrink-0" />
              </button>

              {weightMenuOpen && (
                <div
                  data-rich-text-toolbar="true"
                  className="absolute right-0 top-full mt-1 w-44 bg-white dark:bg-[#111111] border border-[#CBD5E1] dark:border-[#2E2E2E] rounded-xl shadow-2xl p-1.5 z-[10000] flex flex-col gap-0.5"
                  dir="rtl"
                  onMouseDown={(e) => e.preventDefault()}
                >
                  {weightOptions.map((opt) => {
                    const isSelected = displayStyle.fontWeight === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          handleApplyRunStyle({ fontWeight: opt.value }, true);
                          setWeightMenuOpen(false);
                        }}
                        className={`w-full px-2 py-1.5 rounded-md text-right text-xs cursor-pointer flex items-center justify-between transition-colors ${
                          isSelected
                            ? 'bg-[#3156C9] dark:bg-[#00D878] text-white dark:text-black font-bold'
                            : 'hover:bg-[#EDF1F7] dark:hover:bg-[#1D1D1D] text-[#0F172A] dark:text-white'
                        }`}
                      >
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 5. Additional Formatting (Italic, Underline) */}
            <div
              className="flex items-center gap-0.5 bg-[#F8FAFC] dark:bg-[#1A1A1A] border border-[#DCE3ED] dark:border-[#2F2F2F] rounded-lg p-0.5"
              onMouseDown={(e) => e.preventDefault()}
            >
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() =>
                  handleApplyRunStyle({ fontWeight: displayStyle.isBold ? '400' : '700' })
                }
                className={`h-6 px-1.5 rounded flex items-center text-[11px] font-bold cursor-pointer ${
                  displayStyle.isBold
                    ? 'bg-[#3156C9] text-white'
                    : 'text-[#334155] dark:text-[#D4D4D4] hover:bg-[#E2E8F0] dark:hover:bg-[#2A2A2A]'
                }`}
                title="عريض (Bold - Ctrl+B)"
              >
                <Bold className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() =>
                  handleApplyRunStyle({
                    fontStyle: displayStyle.isItalic ? 'normal' : 'italic',
                  })
                }
                className={`h-6 px-1.5 rounded flex items-center cursor-pointer ${
                  displayStyle.isItalic
                    ? 'bg-[#3156C9] text-white'
                    : 'text-[#334155] dark:text-[#D4D4D4] hover:bg-[#E2E8F0] dark:hover:bg-[#2A2A2A]'
                }`}
                title="مائل (Italic - Ctrl+I)"
              >
                <Italic className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() =>
                  handleApplyRunStyle({
                    textDecoration: composeTextDecoration(
                      !displayStyle.isUnderline,
                      displayStyle.isStrikethrough
                    ),
                  })
                }
                className={`h-6 px-1.5 rounded flex items-center cursor-pointer ${
                  displayStyle.isUnderline
                    ? 'bg-[#3156C9] text-white'
                    : 'text-[#334155] dark:text-[#D4D4D4] hover:bg-[#E2E8F0] dark:hover:bg-[#2A2A2A]'
                }`}
                title="تسطير (Underline - Ctrl+U)"
              >
                <Underline className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Quick Done / Exit Button */}
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onExitEditing()}
              className="h-7 px-2 rounded-lg bg-[#3156C9] hover:bg-[#2746A8] dark:bg-[#00D878] dark:text-black text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer mr-auto"
              title="إنهاء التحرير (Esc)"
            >
              <Check className="w-3.5 h-3.5" />
              <span>تم</span>
            </button>
          </div>,
          document.body
        )
      : null;

  return (
    <>
      <div
        ref={editorRef}
        contentEditable
        suppressContentEditableWarning
        spellCheck={false}
        dir={element.direction || 'rtl'}
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
        onBeforeInput={handleBeforeInput}
        onInput={handleInputFallback}
        onCopy={handleCopy}
        onCut={handleCut}
        onPaste={handlePaste}
        onBlur={handleEditorBlur}
        style={{
          ...baseStyle,
          display: 'flex',
          flexDirection: 'column',
          outline: 'none',
          backgroundColor: 'rgba(255,255,255,0.96)',
          userSelect: 'text',
          WebkitUserSelect: 'text',
          cursor: 'text',
          overflow: 'visible',
        }}
      />
      {toolbarPortal}
    </>
  );
};
