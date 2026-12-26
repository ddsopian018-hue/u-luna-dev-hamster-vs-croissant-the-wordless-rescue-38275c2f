// Hamster vs. Croissant: The Wordless Rescue
// One wordless comedy picture, code-drawn: a tiny hamster in a red headband
// leaning back with all its might, hauling a giant croissant across a kitchen
// counter by a rope. No text anywhere. Node stdlib only; hand-rolled PNG.
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const S = 1024, SS = 2, W = S * SS, H = S * SS;
const buf = new Uint8ClampedArray(W * H * 3);
type C = [number, number, number];
const hex = (h: string): C => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mix = (a: C, b: C, t: number): C => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

function px(x: number, y: number, c: C, a = 1) {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 3;
  buf[i] = buf[i] * (1 - a) + c[0] * a;
  buf[i + 1] = buf[i + 1] * (1 - a) + c[1] * a;
  buf[i + 2] = buf[i + 2] * (1 - a) + c[2] * a;
}
// all drawing coords are in 1024-space, scaled by SS internally
function bbox(x0: number, y0: number, x1: number, y1: number, fn: (x: number, y: number) => void) {
  const ax = Math.max(0, Math.floor(x0 * SS)), bx = Math.min(W - 1, Math.ceil(x1 * SS));
  const ay = Math.max(0, Math.floor(y0 * SS)), by = Math.min(H - 1, Math.ceil(y1 * SS));
  for (let y = ay; y <= by; y++) for (let x = ax; x <= bx; x++) fn(x / SS, y / SS);
}
function ell(cx: number, cy: number, rx: number, ry: number, c: C, rot = 0, a = 1) {
  const r = Math.max(rx, ry) + 2, cs = Math.cos(-rot), sn = Math.sin(-rot);
  bbox(cx - r, cy - r, cx + r, cy + r, (x, y) => {
    const dx = x - cx, dy = y - cy;
    const u = (dx * cs - dy * sn) / rx, v = (dx * sn + dy * cs) / ry;
    if (u * u + v * v <= 1) px(Math.round(x * SS), Math.round(y * SS), c, a);
  });
}
const circ = (cx: number, cy: number, r: number, c: C, a = 1) => ell(cx, cy, r, r, c, 0, a);
// outlined ellipse: dark rim, then fill inset
function oell(cx: number, cy: number, rx: number, ry: number, fill: C, line: C, lw = 6, rot = 0) {
  ell(cx, cy, rx, ry, line, rot);
  ell(cx, cy, Math.max(1, rx - lw), Math.max(1, ry - lw), fill, rot);
}
function seg(x1: number, y1: number, x2: number, y2: number, w: number, c: C, a = 1) {
  const r = w / 2 + 2, dx = x2 - x1, dy = y2 - y1, L2 = dx * dx + dy * dy || 1;
  bbox(Math.min(x1, x2) - r, Math.min(y1, y2) - r, Math.max(x1, x2) + r, Math.max(y1, y2) + r, (x, y) => {
    let t = ((x - x1) * dx + (y - y1) * dy) / L2; t = Math.max(0, Math.min(1, t));
    const ex = x1 + dx * t - x, ey = y1 + dy * t - y;
    if (ex * ex + ey * ey <= (w / 2) * (w / 2)) px(Math.round(x * SS), Math.round(y * SS), c, a);
  });
}
function poly(pts: [number, number][], c: C, a = 1) {
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  bbox(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), (x, y) => {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    if (inside) px(Math.round(x * SS), Math.round(y * SS), c, a);
  });
}
function rrect(x: number, y: number, w: number, h: number, r: number, c: C, a = 1) {
  bbox(x, y, x + w, y + h, (pxx, pyy) => {
    const dx = Math.max(x + r - pxx, 0, pxx - (x + w - r));
    const dy = Math.max(y + r - pyy, 0, pyy - (y + h - r));
    if (dx * dx + dy * dy <= r * r) px(Math.round(pxx * SS), Math.round(pyy * SS), c, a);
  });
}
function arc(cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, w: number, c: C, alpha = 1) {
  const n = 90; let prev: [number, number] | null = null;
  for (let i = 0; i <= n; i++) {
    const t = a0 + (a1 - a0) * (i / n);
    const p: [number, number] = [cx + rx * Math.cos(t), cy + ry * Math.sin(t)];
    if (prev) seg(prev[0], prev[1], p[0], p[1], w, c, alpha);
    prev = p;
  }
}
function curve(pts: [number, number][], w: number, c: C, alpha = 1) {
  // quadratic through 3 pts, or polyline through many
  if (pts.length === 3) {
    let prev = pts[0];
    for (let i = 1; i <= 60; i++) {
      const t = i / 60, u = 1 - t;
      const p: [number, number] = [
        u * u * pts[0][0] + 2 * u * t * pts[1][0] + t * t * pts[2][0],
        u * u * pts[0][1] + 2 * u * t * pts[1][1] + t * t * pts[2][1]];
      seg(prev[0], prev[1], p[0], p[1], w, c, alpha); prev = p;
    }
  } else for (let i = 1; i < pts.length; i++) seg(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], w, c, alpha);
}

// ---------- palette ----------
const INK = hex("#5d3418"), WALL1 = hex("#f9e7c8"), WALL2 = hex("#f2cf9f");
const WOOD = hex("#c98a52"), WOODD = hex("#9c6236"), WOODF = hex("#7e4e2a");
const GOLD = hex("#eda83e"), GOLD2 = hex("#e2952c"), GOLDHI = hex("#ffd98c"), GOLDD = hex("#c4741d");
const FUR = hex("#ec9f4e"), FURD = hex("#d67f33"), CREAM = hex("#fff2dd"), PINK = hex("#f4a7a0");
const RED = hex("#d64541"), TEAL = hex("#3d8b85"), BLUE = hex("#7ec8e8");

// ---------- background: warm kitchen wall ----------
for (let y = 0; y < H; y++) {
  const t = y / H;
  for (let x = 0; x < W; x++) {
    const glow = Math.max(0, 1 - Math.hypot(x / SS - 680, y / SS - 470) / 620);
    let c = mix(WALL1, WALL2, Math.min(1, t * 1.25));
    c = mix(c, hex("#fff3d0"), glow * 0.55);
    px(x, y, c);
  }
}
// wall tiles (soft grid, upper area)
for (let gx = 0; gx <= 1024; gx += 128) seg(gx, 0, gx, 668, 3, hex("#e3b985"), 0.5);
for (let gy = 64; gy <= 640; gy += 128) seg(0, gy, 1024, gy, 3, hex("#e3b985"), 0.5);
// window, top-left, morning light (no text, just sun + hills)
rrect(56, 52, 252, 300, 26, INK);
rrect(68, 64, 228, 276, 18, hex("#bfe6f2"));
circ(238, 140, 40, hex("#ffd95e"));
poly([[68,340],[68,306],[130,282],[200,306],[240,340]], hex("#9ed08a"));
poly([[150,340],[210,296],[296,318],[296,340]], hex("#7fb96e"));
seg(182, 64, 182, 340, 10, INK); seg(68, 202, 296, 202, 10, INK);
rrect(44, 344, 276, 22, 10, WOODD);
// hanging pans / utensils top-right silhouettes
seg(880, 0, 880, 92, 6, INK); circ(880, 150, 58, hex("#8a8f96")); circ(880, 150, 44, hex("#b9bec6"));
seg(972, 0, 972, 70, 6, INK); rrect(948, 70, 48, 92, 20, TEAL);
// shelf with jars, top centre-right
rrect(430, 196, 300, 18, 8, WOODD);
oell(492, 150, 36, 46, hex("#f6e3bd"), INK, 5); rrect(462, 96, 60, 18, 8, RED);
oell(592, 142, 42, 54, hex("#f9d9a0"), INK, 5); rrect(556, 80, 72, 18, 8, TEAL);
oell(682, 154, 30, 42, hex("#f6e3bd"), INK, 5); rrect(656, 104, 52, 16, 8, hex("#e8a33d"));
circ(492, 158, 16, hex("#d64541"), 0.85); circ(592, 150, 19, hex("#c4741d"), 0.8); circ(682, 162, 13, hex("#7fb96e"), 0.85);

// ---------- counter ----------
poly([[0, 668], [1024, 668], [1024, 908], [0, 908]], WOOD);
for (let i = 0; i < 7; i++) { // plank seams fanning with perspective
  const y = 700 + i * 32;
  seg(0, y, 1024, y, 3, WOODD, 0.55);
}
for (const gx of [120, 340, 560, 780, 960]) seg(gx, 668, gx - 70, 908, 3, WOODD, 0.35);
poly([[0, 908], [1024, 908], [1024, 1024], [0, 1024]], WOODF);
seg(0, 908, 1024, 908, 10, hex("#633d1f"));
seg(0, 668, 1024, 668, 8, hex("#8a5a30"));
// cabinet knobs on the front (scale cue, wordless)
for (const kx of [170, 512, 854]) { circ(kx, 968, 17, hex("#e8c98a")); circ(kx - 5, 962, 6, hex("#fff0c8")); }
// back-counter props: teal mug (normal size = the croissant is absurd), jam jar
oell(88, 850, 42, 46, TEAL, INK, 6);
arc(134, 850, 24, 28, -1.25, 1.25, 11, INK); arc(134, 850, 24, 28, -1.25, 1.25, 5, TEAL);
ell(88, 812, 36, 11, hex("#6b4226")); ell(88, 810, 28, 7, hex("#8a5a34"));
oell(958, 622, 40, 52, hex("#f3d9ae"), INK, 6); rrect(924, 558, 68, 20, 9, RED);
circ(958, 632, 22, hex("#c22f3d"), 0.9);

// ---------- plate it escaped from + crumb trail ----------
ell(748, 798, 190, 34, hex("#000000"), 0, 0.16); // soft shadow pool
oell(758, 782, 178, 40, hex("#fdf6e9"), INK, 6);
oell(758, 778, 132, 27, hex("#f3e2c4"), hex("#d9bd8f"), 4);
const crumb = (x: number, y: number, r: number) => {
  oell(x, y, r, r * 0.72, GOLD, GOLDD, Math.max(2, r * 0.28), x * 0.01);
};
for (const [x, y, r] of [[770, 812, 13], [712, 828, 10], [648, 818, 14], [586, 836, 9],
  [528, 824, 11], [470, 842, 8], [902, 822, 10], [958, 806, 12], [408, 852, 7]] as const)
  crumb(x, y, r);

// ---------- THE GIANT CROISSANT ----------
// Crescent spine: fat middle up top, tapered horns curling down left/right.
// Segments are outlined ellipses along the spine, tips first, middle last.
ell(645, 806, 300, 36, hex("#000000"), 0, 0.18);
const spine = (t: number): [number, number] => {
  // t in [-1,1]; shallow crescent: fat crown, horns curling down to the counter
  const x = 645 + 248 * t;
  const y = 671 - 175 * Math.cos(t * Math.PI * 0.5) ** 1.1 + 20 * t;
  return [x, y];
};
const segR = (t: number) => 18 + 112 * Math.cos(t * Math.PI * 0.5) ** 0.8;
const NSEG = 9;
const segT = [...Array(NSEG).keys()].map(k => -1 + (2 * k) / (NSEG - 1));
const segAng = (t: number) => {
  const [cx, cy] = spine(t), [nx, ny] = spine(Math.min(1, t + 0.04));
  return Math.atan2(ny - cy, nx - cx);
};
// 1) one ink silhouette (union of segment ellipses), 2) golden fill union with
// alternating segment shades but NO per-segment outline, 3) ridge arcs only.
for (const t of segT) { const [cx, cy] = spine(t), r = segR(t);
  ell(cx, cy, r * 0.86 + 7, r + 7, INK, segAng(t) + Math.PI / 2); }
segT.forEach((t, i) => { const [cx, cy] = spine(t), r = segR(t);
  ell(cx, cy + r * 0.3, r * 0.84, r * 0.92, GOLDD, segAng(t) + Math.PI / 2);
  ell(cx, cy, r * 0.86, r, i % 2 ? GOLD : GOLD2, segAng(t) + Math.PI / 2); });
// soft baked sheen along the crown (elongated, low alpha - not bubbles)
for (const t of segT) { if (Math.abs(t) > 0.55) continue; const [cx, cy] = spine(t), r = segR(t);
  ell(cx, cy - r * 0.55, r * 0.5, r * 0.26, GOLDHI, segAng(t), 0.32); }
// ridge arcs between segments: rotated ellipse arcs facing the crown
function rarc(cx: number, cy: number, rx: number, ry: number, rot: number,
  a0: number, a1: number, w: number, c: C, alpha = 1) {
  let prev: [number, number] | null = null;
  for (let i = 0; i <= 40; i++) {
    const a = a0 + (a1 - a0) * (i / 40);
    const u = rx * Math.cos(a), v = ry * Math.sin(a);
    const p: [number, number] = [cx + u * Math.cos(rot) - v * Math.sin(rot),
      cy + u * Math.sin(rot) + v * Math.cos(rot)];
    if (prev) seg(prev[0], prev[1], p[0], p[1], w, c, alpha);
    prev = p;
  }
}
for (const t of [-0.75, -0.5, -0.25, 0.25, 0.5, 0.75]) {
  const [cx, cy] = spine(t), r = segR(t);
  // arc on the crown-facing side of each off-centre segment
  const side = t < 0 ? 0 : Math.PI;
  rarc(cx, cy, r * 0.8, r * 0.94, segAng(t) + Math.PI / 2,
    side - 0.92, side + 0.92, 6, hex("#a35c14"), 0.6);
}
rarc(645, 496, 58, 118, 0, -0.95, 0.95, 6, hex("#a35c14"), 0.5);
rarc(645, 496, 58, 118, 0, Math.PI - 0.95, Math.PI + 0.95, 6, hex("#a35c14"), 0.5);
// a few loose flakes on top
for (const [x, y, r] of [[598, 388, 11], [692, 380, 10], [645, 364, 9]] as const) crumb(x, y, r);

// ---------- rope: looped round the left horn, taut to tiny paws ----------
const horn: [number, number] = [412, 656];
const paw: [number, number] = [322, 710];
// snug loop hugging the horn tip
arc(horn[0], horn[1], 24, 36, 0, Math.PI * 2, 14, INK);
arc(horn[0], horn[1], 24, 36, 0, Math.PI * 2, 8, hex("#b98a55"));
seg(paw[0], paw[1], horn[0] - 8, horn[1] + 30, 15, INK);
seg(paw[0], paw[1], horn[0] - 8, horn[1] + 30, 9, hex("#c79a63"));
for (let i = 1; i < 6; i++) { // rope twist ticks
  const t = i / 6, x = paw[0] + (horn[0] - 8 - paw[0]) * t, y = paw[1] + (horn[1] + 30 - paw[1]) * t;
  seg(x - 5, y - 7, x + 5, y + 7, 4, hex("#8a6538"));
}
// strain vibration marks along the rope
for (const [x, y] of [[382, 648], [396, 714]] as const)
  curve([[x - 16, y], [x, y - 10], [x + 16, y]], 5, INK, 0.5);

// ---------- THE TINY HAMSTER, leaning back, giving it everything ----------
ell(232, 818, 128, 26, hex("#000000"), 0, 0.2);
// skid marks + dust at braced feet
for (const [x, y] of [[150, 820], [196, 834], [262, 828]] as const)
  seg(x, y, x + 52, y + 4, 6, hex("#7e4e2a"), 0.6);
for (const [x, y, r] of [[132, 788, 24], [152, 820, 17]] as const)
  circ(x, y, r, hex("#f6e3bd"), 0.8);
// tail nub
oell(140, 736, 26, 20, CREAM, INK, 5, -0.5);
// braced feet (front foot dug in, back foot pushing)
oell(292, 806, 40, 19, PINK, INK, 5, -0.18);
oell(178, 812, 42, 19, PINK, INK, 5, 0.12);
for (const fx of [316, 202]) for (let k = 0; k < 3; k++)
  seg(fx + k * 9 - 8, 796, fx + k * 9 - 8, 788, 4, INK);
// round body tilted back (top away from the croissant = straining left)
oell(228, 698, 102, 116, FUR, INK, 7, -0.3);
// cream belly low on the body, face stays clear above it
ell(252, 752, 56, 66, CREAM, -0.3);
// back patch shading
arc(192, 672, 76, 96, Math.PI * 0.72, Math.PI * 1.38, 26, FURD, 0.55);
// ear (round, pink inner), flattened with effort
oell(188, 574, 40, 40, FURD, INK, 6);
circ(188, 574, 22, PINK); circ(188, 574, 12, hex("#e88a8a"));
// red headband of determination + flying tails
curve([[162, 618], [226, 574], [306, 606]], 30, INK);
curve([[162, 618], [226, 574], [306, 606]], 20, RED);
circ(160, 620, 15, RED); // knot
poly([[152, 624], [80, 590], [100, 646], [146, 652]], RED);
poly([[148, 646], [84, 666], [118, 694], [154, 670]], hex("#b8352f"));
// cheek pouch, stuffed (he packed a snack for the rescue)
ell(294, 678, 36, 32, hex("#f7c98a"));
// squeezed-shut eye of pure effort + angled brow, clear of the paws
arc(280, 640, 19, 13, Math.PI * 1.05, Math.PI * 1.95, 8, INK);
seg(254, 612, 302, 628, 10, INK);
// nose pointing at the prize, whiskers trembling
oell(334, 664, 15, 12, hex("#e87a8a"), INK, 4);
for (const [y0, y1] of [[654, 640], [666, 664], [678, 688]] as const)
  seg(340, y0, 384, y1, 4, INK, 0.8);
// grimacing mouth with two front teeth
arc(308, 688, 21, 15, Math.PI * 0.15, Math.PI * 0.85, 7, INK);
rrect(300, 692, 17, 20, 4, hex("#ffffff")); seg(300, 692, 317, 692, 4, INK); seg(308, 692, 308, 712, 3, INK);
// blush of exertion
ell(252, 682, 21, 12, PINK, 0, 0.75);
// arms stretched down-forward to the rope, paws gripping over it
seg(258, 740, paw[0] + 2, paw[1] + 14, 34, INK);
seg(258, 740, paw[0] + 2, paw[1] + 14, 24, FUR);
seg(252, 712, paw[0] - 6, paw[1] - 6, 34, INK);
seg(252, 712, paw[0] - 6, paw[1] - 6, 24, FUR);
oell(paw[0] + 4, paw[1] + 12, 21, 17, CREAM, INK, 5, 0.3);
oell(paw[0] - 8, paw[1] - 8, 21, 17, CREAM, INK, 5, -0.3);
for (const [x, y] of [[paw[0] + 14, paw[1] + 4], [paw[0] + 2, paw[1] - 16]] as const)
  seg(x, y, x + 8, y + 10, 4, INK);

// ---------- effort effects: sweat, motion, sparkles ----------
const drop = (x: number, y: number, r: number, rot: number) => {
  ell(x, y, r * 0.72, r, BLUE, rot);
  poly([[x - r * 0.55, y - r * 0.4], [x + r * 0.55, y - r * 0.4], [x + Math.sin(rot) * r * 1.7, y - r * 1.9]], BLUE);
  circ(x - r * 0.25, y + r * 0.15, r * 0.22, hex("#ffffff"), 0.9);
};
drop(128, 540, 17, -0.5); drop(176, 496, 13, -0.25); drop(92, 610, 12, -0.7); drop(256, 512, 11, 0.15);
// motion arcs behind the hamster (he is winning, slowly)
arc(238, 690, 168, 168, Math.PI * 0.78, Math.PI * 1.22, 9, INK, 0.4);
arc(238, 690, 206, 206, Math.PI * 0.84, Math.PI * 1.16, 9, INK, 0.28);
// (trailing speed lines omitted: the crumb trail already tells the motion)
// heroic sparkles around the prize
const spark = (x: number, y: number, r: number) => {
  poly([[x, y - r], [x + r * 0.28, y - r * 0.28], [x + r, y], [x + r * 0.28, y + r * 0.28],
    [x, y + r], [x - r * 0.28, y + r * 0.28], [x - r, y], [x - r * 0.28, y - r * 0.28]], hex("#ffcf4d"));
};
spark(508, 330, 26); spark(876, 372, 22); spark(696, 262, 18); spark(420, 452, 16);

// warm vignette
for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) {
  const d = Math.hypot(x / SS - 512, y / SS - 512) / 730;
  if (d > 0.72) {
    const a = Math.min(0.26, (d - 0.72) * 0.7);
    px(x, y, hex("#7a4517"), a); px(x + 1, y, hex("#7a4517"), a);
    px(x, y + 1, hex("#7a4517"), a); px(x + 1, y + 1, hex("#7a4517"), a);
  }
}

// ---------- downscale 2x + hand-rolled PNG ----------
const out = new Uint8Array(S * S * 3);
for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
  for (let ch = 0; ch < 3; ch++) {
    let s = 0;
    for (let dy = 0; dy < SS; dy++) for (let dx = 0; dx < SS; dx++)
      s += buf[((y * SS + dy) * W + x * SS + dx) * 3 + ch];
    out[(y * S + x) * 3 + ch] = Math.round(s / (SS * SS));
  }
}
const crcTable = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
const crc32 = (data: Uint8Array) => {
  let c = -1;
  for (const b of data) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
};
function chunk(type: string, data: Uint8Array) {
  const len = new Uint8Array(4);
  new DataView(len.buffer).setUint32(0, data.length);
  const body = new Uint8Array(4 + data.length);
  body.set([...type].map(ch => ch.charCodeAt(0)), 0); body.set(data, 4);
  const crc = new Uint8Array(4);
  new DataView(crc.buffer).setUint32(0, crc32(body));
  return Buffer.concat([len, body, crc]);
}
const ihdr = new Uint8Array(13);
const dv = new DataView(ihdr.buffer);
dv.setUint32(0, S); dv.setUint32(4, S);
ihdr[8] = 8; ihdr[9] = 2; // 8-bit RGB
const raw = new Uint8Array(S * (1 + S * 3));
for (let y = 0; y < S; y++) raw.set(out.subarray(y * S * 3, (y + 1) * S * 3), y * (1 + S * 3) + 1);
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk("IHDR", ihdr),
  chunk("IDAT", deflateSync(raw, { level: 9 })),
  chunk("IEND", new Uint8Array(0)),
]);
const dir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, "entry.png"), png);
console.log(`entry.png ${S}x${S} ${png.length} bytes`);
