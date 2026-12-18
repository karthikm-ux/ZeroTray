const PAD_PX = 6;

// Copies the page onto `target` and paints each box solid black. The pixels under a box are
// overwritten, not hidden, so unlike a blur there is nothing left to recover from the screen.
export function drawBlackedOut(target, source, regions = []) {
  target.width = source.width;
  target.height = source.height;
  const ctx = target.getContext('2d');
  ctx.drawImage(source, 0, 0);
  ctx.fillStyle = '#000';
  for (const [x, y, w, h] of regions) {
    ctx.fillRect(x * target.width - PAD_PX, y * target.height - PAD_PX, w * target.width + 2 * PAD_PX, h * target.height + 2 * PAD_PX);
  }
}
