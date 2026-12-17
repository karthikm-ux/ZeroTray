import { destroyCanvas, renderPageToCanvas } from '../../../frontend/src/pdf/render.js';
import { printPlan } from './printPlan.js';
import { stampWatermark, toGrayscale } from './watermark.js';

export const PAPERS = { A4: [210, 297], A3: [297, 420], Letter: [215.9, 279.4], Legal: [215.9, 355.6] };
const SHEET_WIDTH_PX = 1654;
export const printState = { active: false };

async function renderSheet(doc, pageNum, paper, gray, text) {
  const [mmWidth, mmHeight] = PAPERS[paper];
  const sheet = document.createElement('canvas');
  sheet.width = SHEET_WIDTH_PX;
  sheet.height = Math.round((SHEET_WIDTH_PX * mmHeight) / mmWidth);
  const view = (await doc.getPage(pageNum)).getViewport({ scale: 1 });
  const landscape = view.width > view.height;
  const page = await renderPageToCanvas(doc, pageNum, landscape ? sheet.height : sheet.width);
  const ctx = sheet.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, sheet.width, sheet.height);
  const [across, down] = landscape ? [page.height, page.width] : [page.width, page.height];
  const fit = Math.min(sheet.width / across, sheet.height / down);
  ctx.translate(sheet.width / 2, sheet.height / 2);
  if (landscape) ctx.rotate(Math.PI / 2);
  ctx.drawImage(page, (-page.width * fit) / 2, (-page.height * fit) / 2, page.width * fit, page.height * fit);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  destroyCanvas(page);
  if (gray) toGrayscale(sheet);
  if (text) stampWatermark(sheet, text);
  sheet.className = 'print-page';
  return sheet;
}

export async function printJob({ doc, pages, copies, printer, paper, color, duplex, text, progress }) {
  const root = document.getElementById('print-root');
  const steps = printPlan(pages, copies);
  const [mmWidth, mmHeight] = PAPERS[paper];
  const style = document.createElement('style');
  style.textContent = `@page { size: ${mmWidth}mm ${mmHeight}mm; margin: 0; } .print-page { width: ${mmWidth}mm; height: ${mmHeight - 0.2}mm; }`;
  document.head.append(style);
  document.title = progress.title;
  progress.total = steps.length;
  printState.active = true;
  try {
    while (progress.sent < steps.length) {
      const step = steps[progress.sent];
      const sheets = [];
      try {
        for (const p of step.pages) sheets.push(await renderSheet(doc, p, paper, !color, text));
        root.replaceChildren(...sheets);
        root.classList.add('armed');
        await window.zerotray.print({ title: progress.title, printer, copies: step.copies, color, duplex, paper });
      } finally {
        root.classList.remove('armed');
        sheets.forEach(destroyCanvas);
      }
      progress.sent += 1;
    }
  } finally {
    printState.active = false;
    document.title = 'ZeroTray';
    style.remove();
  }
}
