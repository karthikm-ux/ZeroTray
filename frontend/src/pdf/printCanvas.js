import { destroyCanvas, renderPageToCanvas } from './render.js';
import { stampWatermark, toGrayscale, watermarkText } from './watermark.js';

const PRINT_WIDTH_PX = 1654;
export const PRINT_BATCH = 10;

export const printState = { active: false };

function pageStyle(landscape) {
  const style = document.createElement('style');
  style.textContent = `@page { size: A4 ${landscape ? 'landscape' : 'portrait'}; margin: 0; }`;
  document.head.append(style);
  return style;
}

export async function printJob({ doc, pages, meta, counterTag, shopId }) {
  const root = document.getElementById('print-root');
  const canvases = [];
  const text = meta.watermark === null ? null : watermarkText(meta.watermark, counterTag, shopId);
  let style;
  try {
    for (const p of pages) {
      const canvas = await renderPageToCanvas(doc, p, PRINT_WIDTH_PX);
      if (meta.color_mode === 'bw') toGrayscale(canvas);
      if (text) stampWatermark(canvas, text);
      canvas.className = 'print-page';
      canvases.push(canvas);
    }
    style = pageStyle(canvases[0].width > canvases[0].height);
    root.classList.add('armed');
    canvases.forEach((c) => root.append(c));
    printState.active = true;
    await new Promise((resolve) => {
      const done = () => {
        window.removeEventListener('afterprint', done);
        window.removeEventListener('focus', done);
        resolve();
      };
      window.addEventListener('afterprint', done);
      window.print();
      window.addEventListener('focus', done);
    });
  } finally {
    canvases.forEach(destroyCanvas);
    root.classList.remove('armed');
    style?.remove();
    printState.active = false;
  }
}
