"use client";

import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";

const A4_RATIO = 842.88 / 595.92;
const MAX_FIT_WIDTH = 880;
const ZOOMS = [0.75, 1, 1.25, 1.5, 2, 2.5] as const;

type State = "loading" | "ready" | "error";

/**
 * In-browser PDF reader for one chapter (pdf.js, rendered to canvas so it
 * works the same on phones, where browsers will not show a PDF inline).
 * Pages fit the column width; zoom scrolls sideways inside the reader.
 * The PDF comes from the authenticated notes route with the session cookie.
 */
export function PdfViewer({
  src,
  title,
  pageCount,
  downloadHref,
}: {
  src: string;
  title: string;
  /** From the manifest, so the placeholders have the right height before load. */
  pageCount: number;
  downloadHref: string;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const canvases = useRef<(HTMLCanvasElement | null)[]>([]);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [failed, setFailed] = useState(false);
  /** The width the canvases were last fully drawn at. */
  const [renderedWidth, setRenderedWidth] = useState(0);
  const [width, setWidth] = useState(0);
  const [zoomIndex, setZoomIndex] = useState(1);
  const zoom = ZOOMS[zoomIndex] ?? 1;
  const pages = doc?.numPages ?? pageCount;

  // Load the document (pdf.js only ever runs in the browser). The parent keys
  // this component by `src`, so a new chapter starts from fresh state.
  useEffect(() => {
    let cancelled = false;
    let task: PDFDocumentLoadingTask | null = null;
    (async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = new URL(
          "pdfjs-dist/build/pdf.worker.min.mjs",
          import.meta.url,
        ).toString();
        task = pdfjs.getDocument({ url: src, enableXfa: false });
        const loaded = await task.promise;
        if (!cancelled) setDoc(loaded);
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
      if (task) void task.destroy();
    };
  }, [src]);

  // Track the column width.
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(Math.floor(entry.contentRect.width));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const pageWidth = Math.floor(Math.min(width, MAX_FIT_WIDTH) * zoom);
  // Ready only once every page is drawn at the current width (a resize or
  // zoom redraws, and the reader is "loading" until that pass finishes).
  const state: State = failed
    ? "error"
    : doc && pageWidth > 0 && renderedWidth === pageWidth
      ? "ready"
      : "loading";

  // Render every page at the current width (chapters are a few pages long).
  useEffect(() => {
    if (!doc || pageWidth <= 0) return;
    let cancelled = false;
    const tasks: RenderTask[] = [];
    (async () => {
      try {
        for (let n = 1; n <= doc.numPages; n++) {
          const page = await doc.getPage(n);
          if (cancelled) return;
          const base = page.getViewport({ scale: 1 });
          const ratio = window.devicePixelRatio || 1;
          const viewport = page.getViewport({ scale: (pageWidth / base.width) * ratio });
          const canvas = canvases.current[n - 1];
          if (!canvas) continue;
          canvas.width = Math.floor(viewport.width);
          canvas.height = Math.floor(viewport.height);
          const task = page.render({ canvas, viewport });
          tasks.push(task);
          await task.promise;
        }
        if (!cancelled) setRenderedWidth(pageWidth);
      } catch (e) {
        if (!cancelled && (e as { name?: string }).name !== "RenderingCancelledException")
          setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
      tasks.forEach((t) => t.cancel());
    };
  }, [doc, pageWidth]);

  const setCanvas = useCallback(
    (i: number) => (el: HTMLCanvasElement | null) => {
      canvases.current[i] = el;
    },
    [],
  );

  return (
    <section aria-label={`${title}: notes`} className="flex flex-col gap-3">
      <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface/95 px-3 py-2 backdrop-blur">
        <p className="tabular text-sm text-ink-muted" aria-live="polite">
          {state === "loading"
            ? "Loading notes…"
            : state === "error"
              ? "The reader could not open these notes"
              : `${pages} ${pages === 1 ? "page" : "pages"}`}
        </p>
        <div className="flex items-center gap-1" role="group" aria-label="Zoom">
          <button
            type="button"
            onClick={() => setZoomIndex((z) => Math.max(0, z - 1))}
            disabled={zoomIndex === 0}
            aria-label="Zoom out"
            className="flex h-11 w-11 items-center justify-center rounded-lg text-ink hover:bg-surface-muted disabled:opacity-40"
          >
            <Icon name="minus" />
          </button>
          <button
            type="button"
            onClick={() => setZoomIndex(1)}
            aria-label="Fit to width"
            className="tabular min-h-11 min-w-16 rounded-lg px-2 text-sm font-medium text-ink hover:bg-surface-muted"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            onClick={() => setZoomIndex((z) => Math.min(ZOOMS.length - 1, z + 1))}
            disabled={zoomIndex === ZOOMS.length - 1}
            aria-label="Zoom in"
            className="flex h-11 w-11 items-center justify-center rounded-lg text-ink hover:bg-surface-muted disabled:opacity-40"
          >
            <Icon name="plus" />
          </button>
        </div>
      </div>

      {state === "error" ? (
        <div
          role="alert"
          className="flex flex-col items-start gap-3 rounded-2xl border border-line bg-surface p-5 text-sm text-ink-muted"
        >
          <p>
            The in-page reader could not display this PDF. You can still open it in your
            browser&apos;s PDF viewer or download it.
          </p>
          <div className="flex flex-wrap gap-2">
            <a
              href={src}
              target="_blank"
              rel="noopener"
              className="inline-flex min-h-11 items-center rounded-lg border border-line-strong px-4 text-sm font-semibold text-ink hover:bg-surface-muted"
            >
              Open PDF
            </a>
            <a
              href={downloadHref}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-brand px-4 text-sm font-semibold text-on-strong hover:bg-brand-strong"
            >
              <Icon name="download" className="h-4 w-4" /> Download PDF
            </a>
          </div>
        </div>
      ) : null}

      <div
        ref={frame}
        tabIndex={0}
        aria-label="Notes pages. Scroll to read; zoomed pages scroll sideways."
        aria-busy={state === "loading"}
        data-state={state}
        className="overflow-x-auto rounded-2xl bg-surface-muted p-2 focus-visible:outline-2 focus-visible:outline-brand sm:p-4"
      >
        <ol className="mx-auto flex w-max min-w-full flex-col items-center gap-3 sm:gap-4">
          {Array.from({ length: pages }, (_, i) => (
            <li key={i} className="relative">
              <canvas
                ref={setCanvas(i)}
                role="img"
                aria-label={`Page ${i + 1} of ${pages}`}
                data-page={i + 1}
                className="block bg-white shadow-sm ring-1 ring-line"
                // The notes are A4 throughout; the bitmap is drawn at the device pixel ratio.
                style={
                  pageWidth > 0
                    ? { width: `${pageWidth}px`, height: `${Math.floor(pageWidth * A4_RATIO)}px` }
                    : { width: "100%", aspectRatio: `1 / ${A4_RATIO}` }
                }
              />
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
