import React, { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import { BookOpen, FileUp, Upload } from 'lucide-react';
import type { ActiveDocMeta, RecentDocEntry, TextSelectionPayload } from '../types.ts';
import {
  SAMPLE_DOC_ID,
  SAMPLE_DOC_TITLE,
  SAMPLE_FILE_NAME,
  SAMPLE_FULL_TEXT,
  SAMPLE_PAGES,
} from '../data/sampleDocument.ts';
import { MathText } from './MathText.tsx';
import { computeBufferFingerprint, computeDocId } from '../utils/memory.ts';
import {
  computeScrollAnchor,
  computeScrollDelta,
  type ScrollAnchor,
} from '../utils/zoomAnchor.ts';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString();

export interface PdfWorkspaceHandle {
  openFilePicker: () => void;
  loadSampleDocument: () => void;
  goToPage: (pageNum: number) => void;
  setZoom: (scale: number) => void;
  fitToWidth: () => void;
  getCurrentSelectionText: () => string;
}

interface PdfWorkspaceProps {
  recentFiles: RecentDocEntry[];
  onDocumentLoaded: (meta: ActiveDocMeta) => void;
  onPageChanged: (page: number, total: number) => void;
  onZoomChanged: (scale: number) => void;
  onSelection: (sel: TextSelectionPayload) => void;
  onContextMenu: (sel: TextSelectionPayload, x: number, y: number) => void;
  onToast: (msg: string) => void;
  onOpenRecent: (entry: RecentDocEntry) => void;
}

function cleanPdfText(raw: string): string {
  return raw
    .replace(/([a-zA-Z])-\s*[\r\n]+\s*([a-zA-Z])/g, '$1$2')
    .replace(/\s+/g, ' ')
    .trim();
}

export const PdfWorkspace = React.forwardRef<PdfWorkspaceHandle, PdfWorkspaceProps>(
  (
    {
      recentFiles,
      onDocumentLoaded,
      onPageChanged,
      onZoomChanged,
      onSelection,
      onContextMenu,
      onToast,
      onOpenRecent,
    },
    ref,
  ) => {
    const fileInputRef = useRef<HTMLInputElement | null>(null);
    const scrollContainerRef = useRef<HTMLDivElement | null>(null);
    const pagesHostRef = useRef<HTMLDivElement | null>(null);

    const pdfDocRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);
    const loadingTaskRef = useRef<pdfjsLib.PDFDocumentLoadingTask | null>(null);
    const observerRef = useRef<IntersectionObserver | null>(null);
    const pageSlotsRef = useRef<HTMLDivElement[]>([]);
    const renderedPagesRef = useRef<Map<number, { rendering: boolean; cancelled: boolean }>>(
      new Map(),
    );
    const pageTextCacheRef = useRef<Map<number, string>>(new Map());
    const renderGenRef = useRef(0);
    const loadGenRef = useRef(0);
    const selectionCleanupFnsRef = useRef<Array<() => void>>([]);
    const lastSelectionRef = useRef<TextSelectionPayload | null>(null);
    const pendingSampleAnchorRef = useRef<ScrollAnchor | null>(null);
    const zoomLockUntilRef = useRef(0);

    const [mode, setMode] = useState<'empty' | 'sample' | 'pdf'>('empty');
    const [pdfVersion, setPdfVersion] = useState(0);
    const [scale, setScaleState] = useState(1.15);
    const [totalPages, setTotalPages] = useState(0);
    const [currentPage, setCurrentPage] = useState(1);
    const [dragOver, setDragOver] = useState(false);

    const scaleRef = useRef(scale);
    const currentPageRef = useRef(currentPage);
    const totalPagesRef = useRef(totalPages);
    scaleRef.current = scale;
    currentPageRef.current = currentPage;
    totalPagesRef.current = totalPages;

    const clearSelectionListeners = () => {
      for (const fn of selectionCleanupFnsRef.current) fn();
      selectionCleanupFnsRef.current = [];
    };

    const cleanupPdf = async (bumpLoadGen = false) => {
      if (bumpLoadGen) loadGenRef.current += 1;
      renderGenRef.current += 1;
      clearSelectionListeners();
      if (observerRef.current) {
        observerRef.current.disconnect();
        observerRef.current = null;
      }
      renderedPagesRef.current.clear();
      pageTextCacheRef.current.clear();
      pageSlotsRef.current = [];
      if (pagesHostRef.current) pagesHostRef.current.innerHTML = '';
      if (loadingTaskRef.current) {
        try {
          await loadingTaskRef.current.destroy();
        } catch {
          // ignore
        }
        loadingTaskRef.current = null;
      }
      pdfDocRef.current = null;
    };

    const cachePageText = (
      pageNum: number,
      items: Array<{ str?: string; hasEOL?: boolean; transform?: number[] }>,
    ) => {
      if (pageTextCacheRef.current.has(pageNum)) return pageTextCacheRef.current.get(pageNum)!;
      const parts: string[] = [];
      let lastY: number | null = null;
      for (const it of items) {
        if (typeof it.str !== 'string') continue;
        const y = Array.isArray(it.transform) ? it.transform[5] : undefined;
        if (lastY !== null && typeof y === 'number' && Math.abs(y - lastY) > 4) {
          parts.push('\n');
        }
        parts.push(it.str);
        parts.push(it.hasEOL ? '\n' : ' ');
        if (typeof y === 'number') lastY = y;
      }
      const cleaned = cleanPdfText(parts.join(''));
      pageTextCacheRef.current.set(pageNum, cleaned);
      return cleaned;
    };

    const buildContextWindow = (pageNum: number, selectedText: string) => {
      if (mode === 'sample') {
        const sp = SAMPLE_PAGES.find((p) => p.pageNum === pageNum);
        const full = sp
          ? sp.blocks.map((b) => (b.label ? `${b.label}: ${b.text}` : b.text)).join(' ')
          : selectedText;
        const idx = full.toLowerCase().indexOf(selectedText.slice(0, 42).toLowerCase());
        if (idx === -1) return full.slice(0, 520);
        return full.slice(Math.max(0, idx - 220), Math.min(full.length, idx + selectedText.length + 220));
      }
      const pageText = pageTextCacheRef.current.get(pageNum) || '';
      if (!pageText) return selectedText;
      const idx = pageText.toLowerCase().indexOf(selectedText.slice(0, 48).toLowerCase());
      if (idx === -1) return pageText.slice(0, 520);
      return pageText.slice(
        Math.max(0, idx - 220),
        Math.min(pageText.length, idx + selectedText.length + 220),
      );
    };

    const inspectSelection = (quiet = false): TextSelectionPayload | null => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null;

      const range = sel.getRangeAt(0);
      const anchor =
        range.commonAncestorContainer.nodeType === Node.TEXT_NODE
          ? range.commonAncestorContainer.parentElement
          : (range.commonAncestorContainer as HTMLElement);

      const container = anchor?.closest?.('.textLayer, .sample-page');
      const slot = anchor?.closest?.('[data-page]') as HTMLElement | null;
      if (!container || !slot) return null;

      const cleaned = cleanPdfText(sel.toString());
      if (!cleaned || cleaned.length < 2) return null;

      const pageNum = Number(slot.dataset.page) || currentPageRef.current || 1;
      const rect = range.getBoundingClientRect();
      const payload: TextSelectionPayload = {
        text: cleaned.slice(0, 2200),
        contextSnippet: buildContextWindow(pageNum, cleaned),
        pageNum,
        rect: {
          left: rect.left,
          right: rect.right,
          top: rect.top,
          bottom: rect.bottom,
          width: rect.width,
          height: rect.height,
        },
      };
      lastSelectionRef.current = payload;
      if (!quiet) onSelection(payload);
      return payload;
    };

    const renderPdfPage = async (pageNum: number, gen: number) => {
      const doc = pdfDocRef.current;
      if (!doc || gen !== renderGenRef.current) return;
      if (renderedPagesRef.current.has(pageNum)) return;

      const slot = pageSlotsRef.current[pageNum - 1];
      if (!slot) return;

      const state = { rendering: true, cancelled: false };
      renderedPagesRef.current.set(pageNum, state);

      try {
        const page = await doc.getPage(pageNum);
        if (gen !== renderGenRef.current || state.cancelled) return;

        const viewport = page.getViewport({ scale: scaleRef.current });
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const cssW = Math.floor(viewport.width);
        const cssH = Math.floor(viewport.height);

        // Set exact CSS variables required by pdfjs-dist v6 TextLayer & setLayerDimensions
        slot.style.width = `${cssW}px`;
        slot.style.height = `${cssH}px`;
        slot.style.setProperty('--user-unit', String(viewport.userUnit || 1));
        slot.style.setProperty('--scale-factor', String(viewport.scale));
        slot.style.setProperty(
          '--total-scale-factor',
          'calc(var(--scale-factor) * var(--user-unit))',
        );
        slot.style.setProperty('--scale-round-x', '1px');
        slot.style.setProperty('--scale-round-y', '1px');

        const canvasWrapper = document.createElement('div');
        canvasWrapper.className = 'canvasWrapper';

        const canvas = document.createElement('canvas');
        canvas.className = 'pdf-filter-surface';
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = '100%';
        canvas.style.height = '100%';
        canvasWrapper.appendChild(canvas);

        const ctx = canvas.getContext('2d', { alpha: false });
        if (!ctx) return;

        Array.from(slot.children).forEach((child) => {
          if (!child.classList.contains('page-number-pill')) child.remove();
        });
        slot.prepend(canvasWrapper);

        const renderTask = page.render({
          canvas,
          canvasContext: ctx,
          viewport,
          transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
        });
        await renderTask.promise;
        if (gen !== renderGenRef.current || state.cancelled) return;

        const textDiv = document.createElement('div');
        textDiv.className = 'textLayer';
        slot.appendChild(textDiv);

        const textContent = await page.getTextContent();
        if (gen !== renderGenRef.current || state.cancelled) return;

        cachePageText(
          pageNum,
          textContent.items as Array<{ str?: string; hasEOL?: boolean; transform?: number[] }>,
        );

        const tl = new pdfjsLib.TextLayer({
          textContentSource: textContent,
          container: textDiv,
          viewport,
        });
        await tl.render();
        if (gen !== renderGenRef.current || state.cancelled) return;

        // Anti-jump selection anchor used by pdfjs-dist viewer
        const endOfContent = document.createElement('div');
        endOfContent.className = 'endOfContent';
        textDiv.appendChild(endOfContent);

        const onMouseDown = (ev: MouseEvent) => {
          if (ev.button !== 0) return;
          textDiv.classList.add('selecting');
        };
        const onMouseUp = () => {
          textDiv.classList.remove('selecting');
        };
        textDiv.addEventListener('mousedown', onMouseDown);
        window.addEventListener('mouseup', onMouseUp);
        selectionCleanupFnsRef.current.push(() => {
          textDiv.removeEventListener('mousedown', onMouseDown);
          window.removeEventListener('mouseup', onMouseUp);
        });

        state.rendering = false;
      } catch (err) {
        if ((err as { name?: string })?.name !== 'RenderingCancelledException') {
          renderedPagesRef.current.delete(pageNum);
        }
      }
    };

    const captureCurrentAnchor = (): ScrollAnchor | null => {
      const scrollEl = scrollContainerRef.current;
      if (!scrollEl) return null;
      const scrollRect = scrollEl.getBoundingClientRect();
      const els = Array.from(scrollEl.querySelectorAll('[data-page]')) as HTMLElement[];
      if (!els.length) return null;
      const boxes = els.map((el) => {
        const r = el.getBoundingClientRect();
        return {
          pageNum: Number(el.dataset.page) || 1,
          top: r.top,
          height: r.height,
        };
      });
      return computeScrollAnchor(boxes, scrollRect.top, scrollEl.clientHeight, 0.3);
    };

    const restoreAnchorImmediate = (anchor: ScrollAnchor | null) => {
      if (!anchor) return;
      const scrollEl = scrollContainerRef.current;
      if (!scrollEl) return;
      const targetEl = scrollEl.querySelector(
        `[data-page="${anchor.pageNum}"]`,
      ) as HTMLElement | null;
      if (!targetEl) return;
      const scrollRect = scrollEl.getBoundingClientRect();
      const tr = targetEl.getBoundingClientRect();
      const delta = computeScrollDelta(
        { pageNum: anchor.pageNum, top: tr.top, height: tr.height },
        anchor.fraction,
        scrollRect.top,
        scrollEl.clientHeight,
        0.3,
      );
      scrollEl.scrollTop += delta;
    };

    const buildPdfSlots = async (targetScale: number, anchor?: ScrollAnchor | null) => {
      const doc = pdfDocRef.current;
      const host = pagesHostRef.current;
      const scrollEl = scrollContainerRef.current;
      if (!doc || !host || !scrollEl) return;

      renderGenRef.current += 1;
      const gen = renderGenRef.current;
      clearSelectionListeners();
      if (observerRef.current) observerRef.current.disconnect();
      renderedPagesRef.current.clear();

      const firstPage = await doc.getPage(1);
      if (gen !== renderGenRef.current) return;
      const vp = firstPage.getViewport({ scale: targetScale });
      const defaultW = Math.floor(vp.width);
      const defaultH = Math.floor(vp.height);

      const slots: HTMLDivElement[] = [];
      const frag = document.createDocumentFragment();
      for (let p = 1; p <= doc.numPages; p++) {
        const slot = document.createElement('div');
        slot.className = 'pdf-page-slot relative rounded overflow-hidden shrink-0';
        slot.dataset.page = String(p);
        slot.style.width = `${defaultW}px`;
        slot.style.height = `${defaultH}px`;
        slot.style.setProperty('--user-unit', String(vp.userUnit || 1));
        slot.style.setProperty('--scale-factor', String(vp.scale));
        slot.style.setProperty(
          '--total-scale-factor',
          'calc(var(--scale-factor) * var(--user-unit))',
        );
        slot.style.setProperty('--scale-round-x', '1px');
        slot.style.setProperty('--scale-round-y', '1px');

        const pill = document.createElement('div');
        pill.className =
          'page-number-pill absolute bottom-2 right-2.5 z-[3] px-2 py-0.5 rounded bg-[var(--bg-surface)]/90 border border-[var(--border-subtle)] text-[var(--text-secondary)] text-[11px] font-sans pointer-events-none tabular-nums';
        pill.textContent = `${p} / ${doc.numPages}`;
        slot.appendChild(pill);

        slots.push(slot);
        frag.appendChild(slot);
      }

      // Lock scroll tracker while swapping slots so browser clamping never flashes Page 1
      zoomLockUntilRef.current = Date.now() + 260;
      host.innerHTML = '';
      pageSlotsRef.current = slots;
      host.appendChild(frag);
      onZoomChanged(targetScale);

      // Restore exact page & reading line BEFORE registering IntersectionObserver
      if (anchor) {
        restoreAnchorImmediate(anchor);
        setCurrentPage(anchor.pageNum);
        currentPageRef.current = anchor.pageNum;
        onPageChanged(anchor.pageNum, doc.numPages);
      }

      observerRef.current = new IntersectionObserver(
        (entries) => {
          if (gen !== renderGenRef.current) return;
          for (const entry of entries) {
            if (entry.isIntersecting) {
              const pNum = Number((entry.target as HTMLElement).dataset.page);
              renderPdfPage(pNum, gen);
            }
          }
        },
        { root: scrollEl, rootMargin: '850px 0px' },
      );

      for (const s of slots) observerRef.current.observe(s);

      // Eagerly render anchored page immediately so it appears sharp right away
      if (anchor && anchor.pageNum >= 1 && anchor.pageNum <= doc.numPages) {
        renderPdfPage(anchor.pageNum, gen);
      }
    };

    const loadPdfFile = async (file: File) => {
      if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
        onToast('يرجى اختيار ملف بصيغة PDF صالحة.');
        return;
      }

      const myGen = ++loadGenRef.current;

      try {
        await cleanupPdf(false);
        if (myGen !== loadGenRef.current) return;

        const buffer = await file.arrayBuffer();
        if (myGen !== loadGenRef.current) return;

        // Compute content fingerprint BEFORE transferring buffer to pdf.js worker
        const bytes = new Uint8Array(buffer);
        const fingerprint = computeBufferFingerprint(bytes);

        const pdfjsBase = import.meta.env.VITE_APP_TARGET === 'extension' ? './pdfjs' : '/pdfjs';
        const loadingTask = pdfjsLib.getDocument({
          data: bytes,
          cMapUrl: `${pdfjsBase}/cmaps/`,
          cMapPacked: true,
          standardFontDataUrl: `${pdfjsBase}/standard_fonts/`,
          iccUrl: `${pdfjsBase}/iccs/`,
          wasmUrl: `${pdfjsBase}/wasm/`,
          enableXfa: true,
        });
        loadingTaskRef.current = loadingTask;
        const doc = await loadingTask.promise;
        if (myGen !== loadGenRef.current) {
          try {
            await loadingTask.destroy();
          } catch {
            // ignore
          }
          return;
        }
        pdfDocRef.current = doc;

        let docTitle = file.name;
        try {
          const meta = await doc.getMetadata();
          const title = (meta?.info as { Title?: string })?.Title;
          if (title && title.trim().length > 2) {
            docTitle = `${title.trim()} (${file.name})`;
          }
        } catch {
          // ignore
        }
        if (myGen !== loadGenRef.current) return;

        // Extract opening pages sample text for context profiling
        const sampleParts: string[] = [];
        let len = 0;
        for (let p = 1; p <= Math.min(doc.numPages, 8); p++) {
          const pg = await doc.getPage(p);
          if (myGen !== loadGenRef.current) return;
          const tc = await pg.getTextContent();
          if (myGen !== loadGenRef.current) return;
          const txt = cachePageText(
            p,
            tc.items as Array<{ str?: string; hasEOL?: boolean; transform?: number[] }>,
          );
          if (txt) {
            sampleParts.push(`[Page ${p}] ${txt}`);
            len += txt.length;
            if (len >= 5400) break;
          }
        }

        setMode('pdf');
        setTotalPages(doc.numPages);
        setCurrentPage(1);
        onPageChanged(1, doc.numPages);
        setPdfVersion((v) => v + 1);

        onDocumentLoaded({
          docId: computeDocId(file.name, fingerprint),
          fileName: file.name,
          docTitle,
          totalPages: doc.numPages,
          sampleText: sampleParts.join('\n\n').slice(0, 5600),
          isSample: false,
        });
      } catch (err) {
        if (myGen !== loadGenRef.current) return;
        onToast(
          err instanceof Error
            ? `تعذر فتح ملف PDF: ${err.message}`
            : 'تعذر قراءة ملف PDF.',
        );
      }
    };

    const loadSampleDocument = async () => {
      await cleanupPdf(true);
      setMode('sample');
      setTotalPages(SAMPLE_PAGES.length);
      setCurrentPage(1);
      onPageChanged(1, SAMPLE_PAGES.length);
      onZoomChanged(scaleRef.current);
      onDocumentLoaded({
        docId: SAMPLE_DOC_ID,
        fileName: SAMPLE_FILE_NAME,
        docTitle: SAMPLE_DOC_TITLE,
        totalPages: SAMPLE_PAGES.length,
        sampleText: SAMPLE_FULL_TEXT,
        isSample: true,
      });
    };

    const goToPage = (pageNum: number) => {
      const total = totalPagesRef.current;
      if (total <= 0) return;
      const clamped = Math.min(Math.max(1, Math.floor(pageNum)), total);
      const scrollEl = scrollContainerRef.current;
      const targetEl = scrollEl?.querySelector(`[data-page="${clamped}"]`) as HTMLElement | null;
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        setCurrentPage(clamped);
        onPageChanged(clamped, total);
      }
    };

    const setZoom = async (newScale: number) => {
      const clamped = Math.min(Math.max(0.65, Number(newScale.toFixed(2))), 2.2);
      const anchor = captureCurrentAnchor();
      if (mode === 'sample') {
        zoomLockUntilRef.current = Date.now() + 260;
        pendingSampleAnchorRef.current = anchor;
      }
      setScaleState(clamped);
      onZoomChanged(clamped);
      if (mode === 'pdf' && pdfDocRef.current) {
        await buildPdfSlots(clamped, anchor);
      }
    };

    const fitToWidth = async () => {
      const scrollEl = scrollContainerRef.current;
      if (!scrollEl) return;
      if (mode === 'sample') {
        const avail = Math.max(360, scrollEl.clientWidth - 64);
        await setZoom(Math.min(1.4, avail / 760));
        return;
      }
      if (mode === 'pdf' && pdfDocRef.current) {
        const page = await pdfDocRef.current.getPage(currentPageRef.current || 1);
        const vp = page.getViewport({ scale: 1 });
        const avail = Math.max(320, scrollEl.clientWidth - 64);
        await setZoom(avail / vp.width);
      }
    };

    useImperativeHandle(ref, () => ({
      openFilePicker: () => fileInputRef.current?.click(),
      loadSampleDocument,
      goToPage,
      setZoom,
      fitToWidth,
      getCurrentSelectionText: () => {
        const fresh = inspectSelection(true);
        return fresh?.text || lastSelectionRef.current?.text || '';
      },
    }));

    // Track visible page on scroll
    useEffect(() => {
      const el = scrollContainerRef.current;
      if (!el) return;
      let timer: ReturnType<typeof setTimeout> | null = null;
      const onScroll = () => {
        if (Date.now() < zoomLockUntilRef.current) return;
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => {
          if (Date.now() < zoomLockUntilRef.current) return;
          const slots = Array.from(el.querySelectorAll('[data-page]')) as HTMLElement[];
          if (!slots.length) return;
          const anchor = computeScrollAnchor(
            slots.map((slot) => {
              const r = slot.getBoundingClientRect();
              return {
                pageNum: Number(slot.dataset.page) || 1,
                top: r.top,
                height: r.height,
              };
            }),
            el.getBoundingClientRect().top,
            el.clientHeight,
            0.3,
          );
          if (anchor && anchor.pageNum !== currentPageRef.current) {
            setCurrentPage(anchor.pageNum);
            onPageChanged(anchor.pageNum, totalPagesRef.current);
          }
        }, 90);
      };
      el.addEventListener('scroll', onScroll, { passive: true });
      return () => {
        el.removeEventListener('scroll', onScroll);
        if (timer) clearTimeout(timer);
      };
    }, [mode, onPageChanged]);

    // Global drag and drop listener
    useEffect(() => {
      let depth = 0;
      const onDragEnter = (e: DragEvent) => {
        if (e.dataTransfer?.types?.includes('Files')) {
          e.preventDefault();
          depth += 1;
          setDragOver(true);
        }
      };
      const onDragOver = (e: DragEvent) => {
        if (e.dataTransfer?.types?.includes('Files')) e.preventDefault();
      };
      const onDragLeave = () => {
        depth = Math.max(0, depth - 1);
        if (depth === 0) setDragOver(false);
      };
      const onDrop = (e: DragEvent) => {
        e.preventDefault();
        depth = 0;
        setDragOver(false);
        const file = e.dataTransfer?.files?.[0];
        if (file) loadPdfFile(file);
      };
      window.addEventListener('dragenter', onDragEnter);
      window.addEventListener('dragover', onDragOver);
      window.addEventListener('dragleave', onDragLeave);
      window.addEventListener('drop', onDrop);
      return () => {
        window.removeEventListener('dragenter', onDragEnter);
        window.removeEventListener('dragover', onDragOver);
        window.removeEventListener('dragleave', onDragLeave);
        window.removeEventListener('drop', onDrop);
      };
    }, []);

    // Restore exact sample page reading position synchronously on zoom change
    useLayoutEffect(() => {
      if (mode === 'sample' && pendingSampleAnchorRef.current) {
        const anchor = pendingSampleAnchorRef.current;
        pendingSampleAnchorRef.current = null;
        restoreAnchorImmediate(anchor);
        setCurrentPage(anchor.pageNum);
        currentPageRef.current = anchor.pageNum;
        onPageChanged(anchor.pageNum, totalPagesRef.current);
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [scale, mode]);

    // Build PDF page slots only after React commits the DOM container
    useEffect(() => {
      if (mode === 'pdf' && pdfVersion > 0 && pdfDocRef.current) {
        buildPdfSlots(scaleRef.current);
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [mode, pdfVersion]);

    useEffect(() => {
      return () => {
        cleanupPdf(true);
      };
    }, []);

    const handlePassageQuickTranslate = (text: string, pageNum: number, e: React.MouseEvent) => {
      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
      const payload: TextSelectionPayload = {
        text,
        contextSnippet: buildContextWindow(pageNum, text),
        pageNum,
        rect: {
          left: rect.left,
          right: rect.right,
          top: rect.top,
          bottom: rect.bottom,
          width: rect.width,
          height: rect.height,
        },
      };
      lastSelectionRef.current = payload;
      onSelection(payload);
    };

    return (
      <main className="relative flex-1 min-w-0 h-full overflow-hidden flex flex-col">
        <input
          ref={fileInputRef}
          type="file"
          accept="application/pdf,.pdf"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) loadPdfFile(file);
            e.target.value = '';
          }}
        />

        {mode === 'empty' && (
          <div className="m-auto w-full max-w-xl px-4" dir="rtl">
            <div className="glass-panel rounded-2xl p-8 md:p-10 text-center">
              <div className="w-16 h-16 mx-auto mb-5 rounded-2xl flex items-center justify-center bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--accent-primary)]">
                <BookOpen className="w-8 h-8" aria-hidden="true" />
              </div>
              <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-[var(--text-primary)] [text-wrap:balance]">
                ContextLens <span className="text-[var(--accent-primary)]">AI Reader</span>
              </h1>
              <p className="mt-3 text-sm md:text-base text-[var(--text-secondary)] leading-relaxed max-w-md mx-auto">
                قارئ PDF أكاديمي مع ترجمة سياقية لحظية، مطابقة تفاعلية للمصطلحات، ومعادلات LaTeX معزولة الاتجاه لدراسة الرياضيات والهندسة.
              </p>

              <div className="mt-7 flex flex-col sm:flex-row items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="ui-btn-primary inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <FileUp className="w-4 h-4" aria-hidden="true" />
                  فتح ملف PDF
                </button>
                <button
                  type="button"
                  onClick={loadSampleDocument}
                  className="ui-btn inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <BookOpen className="w-4 h-4 text-[var(--accent-primary)]" aria-hidden="true" />
                  تجربة نموذج Thomas&apos; Calculus
                </button>
              </div>

              <p className="mt-4 text-xs text-[var(--text-muted)]">
                أو اسحب وأفلت أي ملف PDF في أي مكان داخل النافذة
              </p>

              {recentFiles.length > 0 && (
                <div className="mt-6 pt-5 border-t border-[var(--border-subtle)] text-right">
                  <div className="text-xs text-[var(--text-muted)] mb-2">الملفات المفتوحة مؤخراً</div>
                  <div className="flex flex-col gap-1.5">
                    {recentFiles.slice(0, 4).map((item) => (
                      <button
                        key={item.docId}
                        type="button"
                        onClick={() => onOpenRecent(item)}
                        className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg text-xs text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] border border-transparent hover:border-[var(--border-subtle)] transition-colors cursor-pointer"
                      >
                        <span className="truncate font-sans" dir="ltr">
                          {item.fileName}
                        </span>
                        <span className="text-[var(--accent-primary)] font-semibold shrink-0 tabular-nums">
                          ص {item.lastPage || 1}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        <div
          ref={scrollContainerRef}
          dir="ltr"
          className={`flex-1 overflow-auto px-4 md:px-6 pt-4 pb-20 ${
            mode === 'empty' ? 'hidden' : 'block'
          }`}
          onMouseUp={(e) => {
            if (e.button !== 0) return;
            setTimeout(() => inspectSelection(false), 14);
          }}
          onContextMenu={(e) => {
            const info = inspectSelection(true);
            if (info?.text) {
              e.preventDefault();
              onContextMenu(info, e.clientX, e.clientY);
            }
          }}
        >
          {mode === 'pdf' && (
            <div ref={pagesHostRef} className="pdfViewer flex flex-col items-center gap-5" />
          )}

          {mode === 'sample' && (
            <div className="flex flex-col items-center gap-6">
              {SAMPLE_PAGES.map((page) => (
                <article
                  key={page.pageNum}
                  data-page={page.pageNum}
                  style={{ width: `${Math.round(760 * (scale / 1.15))}px`, maxWidth: '100%' }}
                  className="sample-page pdf-filter-surface relative rounded-2xl px-8 md:px-12 py-10 font-serif select-text"
                >
                  <div className="flex items-center justify-between text-[11px] font-sans text-[#52646b] border-b border-[#cddfdd] pb-2 mb-6">
                    <span>{page.runningHeader}</span>
                    <span className="tabular-nums">Page {page.pageNum} / {SAMPLE_PAGES.length}</span>
                  </div>

                  <div className="space-y-5 leading-7 text-[15px]">
                    {page.blocks.map((block, bIdx) => {
                      if (block.type === 'chapter') {
                        return (
                          <div key={bIdx} className="mb-4">
                            <div className="text-xs font-sans font-semibold text-[#0b6e69] mb-1">
                              {block.label}
                            </div>
                            <h2 className="text-2xl font-bold font-sans text-[#14232b] leading-tight">
                              {block.text}
                            </h2>
                          </div>
                        );
                      }
                      if (block.type === 'equation') {
                        return (
                          <div key={bIdx} className="py-1">
                            <MathText text={`$$${block.text}$$`} />
                          </div>
                        );
                      }
                      if (block.type === 'theorem' || block.type === 'example') {
                        const bgCls =
                          block.type === 'theorem'
                            ? 'bg-[#eef6f5] border-[#cddfdd]'
                            : 'bg-[#dcefed]/65 border-[#cddfdd]';
                        return (
                          <div
                            key={bIdx}
                            className={`rounded-xl border px-4 py-3.5 ${bgCls}`}
                          >
                            <div className="flex items-center justify-between gap-2 mb-1.5">
                              <span className="text-xs font-sans font-bold text-[#0b6e69]">
                                {block.label}
                              </span>
                              <button
                                type="button"
                                onClick={(e) => handlePassageQuickTranslate(block.text, page.pageNum, e)}
                                className="text-[11px] font-sans font-medium text-[#0b6e69] hover:opacity-80 underline underline-offset-2 cursor-pointer whitespace-nowrap shrink-0"
                              >
                                ترجمة هذه الفقرة
                              </button>
                            </div>
                            <p className="m-0 text-[14.5px] leading-relaxed text-[#191919]">
                              <MathText text={block.text} />
                            </p>
                          </div>
                        );
                      }
                      return (
                        <p key={bIdx} className="m-0 group relative text-[15px] leading-relaxed text-[#191919]">
                          <MathText text={block.text} />
                          <button
                            type="button"
                            onClick={(e) => handlePassageQuickTranslate(block.text, page.pageNum, e)}
                            className="ms-2 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity text-[11px] font-sans text-[#0b6e69] hover:opacity-80 underline underline-offset-2 cursor-pointer whitespace-nowrap"
                          >
                            ترجمة
                          </button>
                        </p>
                      );
                    })}
                  </div>

                  <div className="mt-8 pt-3 border-t border-[#cddfdd] flex items-center justify-between text-[11px] font-sans text-[#52646b]">
                    <span>Thomas&apos; Calculus: Early Transcendentals — Study Sample</span>
                    <span className="tabular-nums">{page.pageNum}</span>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>

        {dragOver && (
          <div className="fixed inset-0 z-50 bg-[var(--overlay-backdrop)] backdrop-blur-sm flex items-center justify-center p-4" dir="rtl">
            <div className="rounded-2xl border-2 border-dashed border-[var(--accent-primary)] bg-[var(--bg-surface)] px-12 py-10 text-center shadow-xl">
              <Upload className="w-10 h-10 mx-auto mb-3 text-[var(--accent-primary)]" aria-hidden="true" />
              <h2 className="text-lg font-bold text-[var(--text-primary)]">أفلت ملف PDF هنا لفتحه فوراً</h2>
            </div>
          </div>
        )}
      </main>
    );
  },
);

PdfWorkspace.displayName = 'PdfWorkspace';
