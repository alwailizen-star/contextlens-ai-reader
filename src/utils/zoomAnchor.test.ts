import assert from 'node:assert/strict';
import test from 'node:test';
import { computeScrollAnchor, computeScrollDelta } from './zoomAnchor.ts';

test('computeScrollAnchor captures exact page and normalized fraction at focal line', () => {
  const pages = [
    { pageNum: 1, top: -900, height: 800 },
    { pageNum: 2, top: -80, height: 800 },
    { pageNum: 3, top: 740, height: 800 },
  ];
  // Viewport top=0, height=800, focalRatio=0.3 => focalY = 240
  const anchor = computeScrollAnchor(pages, 0, 800, 0.3);
  assert.ok(anchor);
  assert.equal(anchor.pageNum, 2);
  assert.equal(Number(anchor.fraction.toFixed(2)), 0.4);
});

test('computeScrollDelta aligns zoomed page back to exact focal line', () => {
  // After zooming in 1.5x, page 2 is now taller (1200px) and drifted down to top=100
  const target = { pageNum: 2, top: 100, height: 1200 };
  // Anchor fraction=0.4 => anchorY = 100 + 480 = 580; focalY = 240 => delta = +340
  const delta = computeScrollDelta(target, 0.4, 0, 800, 0.3);
  assert.equal(Math.round(delta), 340);
});

test('computeScrollAnchor picks closest page when focal line falls in gap', () => {
  const pages = [
    { pageNum: 1, top: -500, height: 700 }, // bottom 200
    { pageNum: 2, top: 260, height: 700 },  // gap [200..260]
  ];
  // focalY = 240 (closer to page 2 center 610? Wait: |(-150)-240|=390 vs |610-240|=370 => page 2)
  const anchor = computeScrollAnchor(pages, 0, 800, 0.3);
  assert.ok(anchor);
  assert.equal(anchor.pageNum, 2);
  assert.equal(anchor.fraction, 0);
});
