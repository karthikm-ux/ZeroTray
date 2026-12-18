import { describe, expect, it } from 'vitest';
import { drawBlackedOut } from './blackout.js';

// A minimal stand-in for a 2D canvas: records the fills so the test can check what was painted.
function fakeCanvas(width = 0, height = 0) {
  const ops = [];
  const ctx = {
    fillStyle: '',
    drawImage: (img) => ops.push(['image', img]),
    fillRect: (x, y, w, h) => ops.push(['fill', ctx.fillStyle, x, y, w, h]),
  };
  return { width, height, ops, getContext: () => ctx };
}

describe('drawBlackedOut', () => {
  it('draws the page, then paints every box solid black with a small margin', () => {
    const source = fakeCanvas(1000, 2000);
    const target = fakeCanvas();
    drawBlackedOut(target, source, [
      [0.1, 0.1, 0.2, 0.05],
      [0.5, 0.5, 0.1, 0.1],
    ]);
    expect([target.width, target.height]).toEqual([1000, 2000]);
    expect(target.ops[0]).toEqual(['image', source]);
    expect(target.ops.slice(1)).toEqual([
      ['fill', '#000', 94, 194, 212, 112],
      ['fill', '#000', 494, 994, 112, 212],
    ]);
  });

  it('leaves the page as is when no boxes were marked', () => {
    const target = fakeCanvas();
    drawBlackedOut(target, fakeCanvas(10, 10));
    expect(target.ops).toHaveLength(1);
  });
});
