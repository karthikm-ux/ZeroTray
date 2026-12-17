const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

export function watermarkText(purpose, counterTag, shopId, when = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = `${pad(when.getDate())}-${MONTHS[when.getMonth()]}-${when.getFullYear()} ${pad(when.getHours())}:${pad(when.getMinutes())}`;
  return `${purpose} • #${counterTag} • ${shopId} • ${stamp}`;
}

export function stampWatermark(canvas, text) {
  const ctx = canvas.getContext('2d');
  const { width, height } = canvas;
  const size = Math.max(14, Math.round(width / 38));
  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.rotate(-Math.atan2(height, width));
  ctx.font = `700 ${size}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(200, 0, 0, 0.28)';
  const diag = Math.hypot(width, height);
  for (let y = -diag / 2; y <= diag / 2; y += size * 6) ctx.fillText(text, 0, y, diag * 0.95);
  ctx.restore();
  ctx.save();
  ctx.font = `600 ${Math.round(size * 0.6)}px ui-monospace, monospace`;
  ctx.fillStyle = 'rgba(0,0,0,0.75)';
  ctx.fillText(text, size * 0.6, height - size * 0.6);
  ctx.restore();
}

export function toGrayscale(canvas) {
  const ctx = canvas.getContext('2d');
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const y = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    d[i] = d[i + 1] = d[i + 2] = y;
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}
