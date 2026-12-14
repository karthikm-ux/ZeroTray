import { getDocument, PDFWorker } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

export async function openPdf(bytes) {
  const worker = new Worker(workerUrl, { type: 'module' });
  const pdfWorker = new PDFWorker({ port: worker });
  const task = getDocument({ data: bytes.slice(), worker: pdfWorker, isEvalSupported: false, enableXfa: false, enableScripting: false });
  try {
    const doc = await task.promise;
    return {
      doc,
      async close() {
        await task.destroy();
        pdfWorker.destroy();
        worker.terminate();
      },
    };
  } catch (e) {
    await task.destroy();
    pdfWorker.destroy();
    worker.terminate();
    throw e;
  }
}

export const MAX_CANVAS_DIM = 4096;
export const PAGE_TIMEOUT_MS = 10_000;

export class RenderLimitError extends Error {}

export async function renderPageToCanvas(doc, pageNum, targetWidth) {
  const page = await doc.getPage(pageNum);
  const base = page.getViewport({ scale: 1 });
  const scale = Math.min(targetWidth / base.width, MAX_CANVAS_DIM / base.width, MAX_CANVAS_DIM / base.height);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  const task = page.render({ canvas, viewport });
  let timer;
  try {
    await Promise.race([
      task.promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          task.cancel();
          reject(new RenderLimitError(`page ${pageNum} took longer than ${PAGE_TIMEOUT_MS / 1000}s to render`));
        }, PAGE_TIMEOUT_MS);
      }),
    ]);
  } catch (e) {
    destroyCanvas(canvas);
    throw e;
  } finally {
    clearTimeout(timer);
    page.cleanup();
  }
  return canvas;
}

export function destroyCanvas(canvas) {
  if (!canvas) return;
  canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
  canvas.width = 0;
  canvas.height = 0;
  canvas.remove();
}

export function parsePageRange(range) {
  const pages = new Set();
  range.split(',').forEach((part) => {
    const [a, b = a] = part.split('-').map(Number);
    for (let p = a; p <= b; p++) pages.add(p);
  });
  return [...pages].sort((x, y) => x - y);
}
