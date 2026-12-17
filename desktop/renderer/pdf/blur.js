const FACTOR = 14;

function blurredCopy(source) {
  const small = document.createElement('canvas');
  small.width = Math.max(1, Math.round(source.width / FACTOR));
  small.height = Math.max(1, Math.round(source.height / FACTOR));
  const sctx = small.getContext('2d');
  sctx.imageSmoothingQuality = 'high';
  sctx.drawImage(source, 0, 0, small.width, small.height);
  return small;
}

function drawSmooth(ctx, img, w, h) {
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, w, h);
}

export function drawBlurred(target, source, privacyMode, regions = []) {
  target.width = source.width;
  target.height = source.height;
  const ctx = target.getContext('2d');
  const small = blurredCopy(source);
  if (privacyMode === 'full_blind') {
    drawSmooth(ctx, small, target.width, target.height);
  } else {
    ctx.drawImage(source, 0, 0);
    regions.forEach(([x, y, w, h]) => {
      const pad = 6;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x * target.width - pad, y * target.height - pad, w * target.width + 2 * pad, h * target.height + 2 * pad);
      ctx.clip();
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, target.width, target.height);
      drawSmooth(ctx, small, target.width, target.height);
      ctx.restore();
    });
  }
  small.width = 0;
  small.height = 0;
}
