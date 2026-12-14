import { findPII } from './regexPII.js';

export async function detectRegions(doc, pageNum) {
  const page = await doc.getPage(pageNum);
  const viewport = page.getViewport({ scale: 1 });
  const { items } = await page.getTextContent();
  const lines = new Map();
  items.forEach((item) => {
    if (!item.str) return;
    const y = Math.round(item.transform[5]);
    if (!lines.has(y)) lines.set(y, []);
    lines.get(y).push(item);
  });
  const regions = [];
  lines.forEach((lineItems) => {
    lineItems.sort((a, b) => a.transform[4] - b.transform[4]);
    let text = '';
    const spans = lineItems.map((item) => {
      const start = text.length;
      text += item.str;
      const span = { item, start, end: text.length };
      text += item.hasEOL ? '\n' : ' ';
      return span;
    });
    findPII(text).forEach((hit) => {
      const covered = spans.filter((s) => s.start < hit.end && s.end > hit.start);
      if (!covered.length) return;
      const rects = covered.map(({ item, start, end }) => {
        const charW = item.width / Math.max(1, item.str.length);
        const x0 = item.transform[4] + charW * (Math.max(0, hit.start - start) - 0.6);
        const x1 = item.transform[4] + charW * (Math.min(item.str.length, hit.end - start) + 0.6);
        const h = item.height || Math.abs(item.transform[3]);
        const [ax, ay] = viewport.convertToViewportPoint(x0, item.transform[5]);
        const [bx, by] = viewport.convertToViewportPoint(x1, item.transform[5] + h);
        return [Math.min(ax, bx), Math.min(ay, by), Math.max(ax, bx), Math.max(ay, by)];
      });
      const x0 = Math.min(...rects.map((r) => r[0]));
      const y0 = Math.min(...rects.map((r) => r[1]));
      const x1 = Math.max(...rects.map((r) => r[2]));
      const y1 = Math.max(...rects.map((r) => r[3]));
      regions.push({
        kind: hit.kind,
        box: [x0 / viewport.width, y0 / viewport.height, (x1 - x0) / viewport.width, (y1 - y0) / viewport.height],
      });
    });
  });
  page.cleanup();
  return dedupe(regions);
}

function dedupe(regions) {
  const contains = (a, b) => a[0] <= b[0] + 1e-3 && a[1] <= b[1] + 1e-3 && a[0] + a[2] >= b[0] + b[2] - 1e-3 && a[1] + a[3] >= b[1] + b[3] - 1e-3;
  return regions.filter((r, i) => !regions.some((o, j) => j !== i && contains(o.box, r.box) && (j < i || !contains(r.box, o.box))));
}
