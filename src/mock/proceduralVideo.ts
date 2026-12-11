import type { ProceduralVideoId } from '../types/video';
import { seeded } from '../lib/util';

/**
 * Mock video clips, drawn frame by frame on a small 320x240 canvas
 * and scaled up with hard pixels. No files needed.
 */
export const LOW_W = 320;
export const LOW_H = 240;

type Draw = (g: CanvasRenderingContext2D, t: number, w: number, h: number) => void;

export interface ProceduralVideoDef {
  name: string;
  duration: number;
  frameRate: number;
  draw: Draw;
}

// ---------- night city: three layers of buildings scrolling past ----------
const cityLayers = [0, 1, 2].map((layer) => {
  const rnd = seeded(101 + layer * 17);
  const buildings: { x: number; w: number; h: number; lit: number[] }[] = [];
  let x = 0;
  while (x < 640) {
    const w = 18 + Math.floor(rnd() * (26 + layer * 14));
    const h = 40 + Math.floor(rnd() * (60 + layer * 50));
    const lit: number[] = [];
    for (let i = 0; i < 40; i++) lit.push(rnd());
    buildings.push({ x, w, h, lit });
    x += w + Math.floor(rnd() * 6);
  }
  return { buildings, span: x };
});

const drawNightCity: Draw = (g, t, w, h) => {
  g.fillStyle = '#05060f';
  g.fillRect(0, 0, w, h);
  // stars
  const rs = seeded(7);
  for (let i = 0; i < 60; i++) {
    const sx = rs() * w;
    const sy = rs() * h * 0.5;
    const tw = Math.sin(t * 3 + i) > 0.6 ? '#ffffff' : '#56607a';
    g.fillStyle = tw;
    g.fillRect(sx | 0, sy | 0, 1, 1);
  }
  // moon
  g.fillStyle = '#e8e2c8';
  g.fillRect(250, 30, 14, 14);
  g.fillRect(248, 33, 18, 8);
  const colors = ['#141831', '#0f1226', '#090b17'];
  const speeds = [6, 14, 28];
  cityLayers.forEach((layer, li) => {
    const off = (t * speeds[li]) % layer.span;
    for (const b of layer.buildings) {
      for (const rep of [0, layer.span]) {
        const bx = Math.round(b.x - off + rep);
        if (bx > w || bx + b.w < 0) continue;
        const by = h - b.h - (2 - li) * 18;
        g.fillStyle = colors[li];
        g.fillRect(bx, by, b.w, h - by);
        // windows
        let k = 0;
        for (let wy = by + 5; wy < h - 6; wy += 7) {
          for (let wx = bx + 3; wx < bx + b.w - 3; wx += 5) {
            const r = b.lit[k++ % b.lit.length];
            const flick = Math.sin(t * 0.7 + r * 50) > 0.92 ? 0 : 1;
            if (r > 0.62 && flick) {
              g.fillStyle = li === 2 ? '#ffcf6a' : r > 0.85 ? '#7ad7ff' : '#c9a24c';
              g.fillRect(wx, wy, 2, 3);
            }
          }
        }
      }
    }
  });
  // road light strip
  g.fillStyle = '#ff5631';
  for (let i = 0; i < 8; i++) {
    const lx = ((i * 50 - t * 90) % (w + 50) + w + 50) % (w + 50) - 25;
    g.fillRect(lx | 0, h - 4, 14, 2);
  }
};

// ---------- sunset bands: stepped sun over a scrolling sea ----------
const drawSunset: Draw = (g, t, w, h) => {
  const sky = ['#2b1040', '#4d1550', '#7f1d52', '#b52f4c', '#e5553f', '#f6893a'];
  const horizon = Math.round(h * 0.62);
  const band = horizon / sky.length;
  sky.forEach((c, i) => {
    g.fillStyle = c;
    g.fillRect(0, Math.round(i * band), w, Math.ceil(band));
  });
  // sun made of horizontal slices with gaps
  const cx = w / 2;
  const cy = horizon - 10 + Math.sin(t * 0.5) * 4;
  const r = 52;
  for (let y = -r; y < 0; y += 2) {
    const gap = y > -r * 0.55 && ((y + Math.floor(t * 8)) % 8 + 8) % 8 < 2;
    if (gap) continue;
    const half = Math.sqrt(r * r - y * y);
    g.fillStyle = y < -r * 0.5 ? '#ffe46b' : '#ffb347';
    g.fillRect(Math.round(cx - half), Math.round(cy + y), Math.round(half * 2), 2);
  }
  // sea
  g.fillStyle = '#120b2a';
  g.fillRect(0, horizon, w, h - horizon);
  for (let y = horizon + 2; y < h; y += 3) {
    const depth = (y - horizon) / (h - horizon);
    const len = 30 + depth * 90;
    const wob = Math.sin(t * 2 + y * 0.4) * (6 + depth * 10);
    const alpha = 1 - depth * 0.8;
    g.fillStyle = `rgba(255,${150 + Math.round(depth * 60)},90,${alpha})`;
    g.fillRect(Math.round(cx - len / 2 + wob), y, Math.round(len), 1);
  }
};

// ---------- poly spin: flat-shaded low-poly figure over a grid floor ----------
type V3 = [number, number, number];
const ico = (() => {
  const p = (1 + Math.sqrt(5)) / 2;
  const v: V3[] = [
    [-1, p, 0], [1, p, 0], [-1, -p, 0], [1, -p, 0],
    [0, -1, p], [0, 1, p], [0, -1, -p], [0, 1, -p],
    [p, 0, -1], [p, 0, 1], [-p, 0, -1], [-p, 0, 1],
  ];
  const f = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
    [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
    [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ];
  return { v, f };
})();

function drawMesh(
  g: CanvasRenderingContext2D,
  verts: V3[],
  faces: number[][],
  rotY: number,
  rotX: number,
  scale: [number, number, number],
  offset: V3,
  hue: number,
  w: number,
  h: number,
) {
  const cy = Math.cos(rotY), sy = Math.sin(rotY), cx = Math.cos(rotX), sx = Math.sin(rotX);
  const tv = verts.map(([x, y, z]) => {
    x *= scale[0]; y *= scale[1]; z *= scale[2];
    const x1 = x * cy + z * sy;
    const z1 = -x * sy + z * cy;
    const y1 = y * cx - z1 * sx;
    const z2 = y * sx + z1 * cx;
    return [x1 + offset[0], y1 + offset[1], z2 + offset[2] + 6] as V3;
  });
  const proj = tv.map(([x, y, z]) => [w / 2 + (x / z) * 220, h / 2 - (y / z) * 220] as [number, number]);
  const light: V3 = [0.4, 0.7, -0.6];
  const tris = faces
    .map((f) => {
      const [a, b, c] = f.map((i) => tv[i]);
      const u: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const v: V3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const n: V3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const len = Math.hypot(n[0], n[1], n[2]) || 1;
      const facing = (n[0] * a[0] + n[1] * a[1] + n[2] * a[2]) / len;
      const lum = Math.max(0, (n[0] * light[0] + n[1] * light[1] + n[2] * light[2]) / len);
      return { f, z: (a[2] + b[2] + c[2]) / 3, facing, lum };
    })
    .filter((t) => t.facing < 0)
    .sort((p, q) => q.z - p.z);
  for (const tri of tris) {
    const l = 18 + Math.round(tri.lum * 50);
    g.fillStyle = `hsl(${hue} 80% ${l}%)`;
    g.beginPath();
    tri.f.forEach((i, k) => (k ? g.lineTo(proj[i][0], proj[i][1]) : g.moveTo(proj[i][0], proj[i][1])));
    g.closePath();
    g.fill();
  }
}

const drawPolySpin: Draw = (g, t, w, h) => {
  g.fillStyle = '#0b0d12';
  g.fillRect(0, 0, w, h);
  // floor grid in perspective, scrolling toward the viewer
  g.strokeStyle = '#1f4d4a';
  g.lineWidth = 1;
  const hor = h * 0.58;
  for (let i = 0; i < 14; i++) {
    const z = ((i - ((t * 2) % 1)) / 14) ** 2;
    const y = Math.round(hor + z * (h - hor));
    g.beginPath();
    g.moveTo(0, y + 0.5);
    g.lineTo(w, y + 0.5);
    g.stroke();
  }
  for (let i = -10; i <= 10; i++) {
    g.beginPath();
    g.moveTo(w / 2 + i * 8, hor);
    g.lineTo(w / 2 + i * 60, h);
    g.stroke();
  }
  const bob = Math.abs(Math.sin(t * Math.PI * 2)) * 0.25;
  // body + head: two stretched icosahedrons = a tiny low-poly character
  drawMesh(g, ico.v, ico.f, t * 1.6, 0.15, [0.55, 0.75, 0.45], [0, -0.7 + bob, 0], 160, w, h);
  drawMesh(g, ico.v, ico.f, t * 1.6 + 0.4, 0.15, [0.42, 0.42, 0.42], [0, 0.55 + bob, 0], 330, w, h);
  // shadow
  g.fillStyle = 'rgba(0,0,0,0.5)';
  g.fillRect(w / 2 - 22 + bob * 8, Math.round(h * 0.78), 44 - bob * 16, 4);
};

// ---------- glitch grid ----------
const drawGlitch: Draw = (g, t, w, h) => {
  const step = Math.floor(t * 12);
  const rnd = seeded(step * 31 + 9);
  g.fillStyle = '#0a0a0b';
  g.fillRect(0, 0, w, h);
  const cols = ['#c4ff3a', '#ff5631', '#3af0ff', '#ecebe4', '#ff3aa8', '#1d1d22'];
  for (let i = 0; i < 26; i++) {
    const bw = 8 * (1 + Math.floor(rnd() * 8));
    const bh = 4 * (1 + Math.floor(rnd() * 6));
    g.fillStyle = cols[Math.floor(rnd() * cols.length)];
    g.fillRect(Math.floor(rnd() * w / 8) * 8, Math.floor(rnd() * h / 4) * 4, bw, bh);
  }
  // big word with channel offset
  g.font = '900 54px monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const off = Math.sin(t * 9) * 4;
  g.fillStyle = '#ff3aa8';
  g.fillText('SIGNAL', w / 2 - off, h / 2);
  g.fillStyle = '#3af0ff';
  g.fillText('SIGNAL', w / 2 + off, h / 2);
  g.fillStyle = '#ecebe4';
  g.fillText('SIGNAL', w / 2, h / 2);
  // tearing: shift some rows sideways
  for (let i = 0; i < 5; i++) {
    const y = Math.floor(rnd() * h);
    const hh = 2 + Math.floor(rnd() * 10);
    const dx = Math.floor((rnd() - 0.5) * 40);
    g.drawImage(g.canvas, 0, y, w, hh, dx, y, w, hh);
  }
  g.fillStyle = 'rgba(0,0,0,0.35)';
  for (let y = 0; y < h; y += 2) g.fillRect(0, y, w, 1);
};

// ---------- tunnel ----------
const drawTunnel: Draw = (g, t, w, h) => {
  g.fillStyle = '#000';
  g.fillRect(0, 0, w, h);
  const n = 18;
  for (let i = n; i > 0; i--) {
    const z = ((i - ((t * 3) % 1)) / n);
    const s = 1 / (z * 4 + 0.2);
    const rw = (w / 2) * s * 0.5;
    const rh = (h / 2) * s * 0.5;
    const sway = Math.sin(t * 1.3 + z * 3) * 30 * z;
    const hue = (t * 40 + i * 20) % 360;
    g.strokeStyle = `hsl(${hue} 90% ${30 + (1 - z) * 40}%)`;
    g.lineWidth = Math.max(1, 3 * (1 - z));
    g.strokeRect(Math.round(w / 2 - rw + sway), Math.round(h / 2 - rh), Math.round(rw * 2), Math.round(rh * 2));
  }
};

// ---------- rain on a window ----------
const rainDrops = (() => {
  const rnd = seeded(55);
  return Array.from({ length: 140 }, () => ({ x: rnd() * 320, y: rnd() * 240, s: 60 + rnd() * 140, l: 4 + rnd() * 10 }));
})();
const bokeh = (() => {
  const rnd = seeded(77);
  return Array.from({ length: 22 }, () => ({ x: rnd() * 320, y: 80 + rnd() * 150, r: 6 + rnd() * 16, c: rnd() }));
})();

const drawRain: Draw = (g, t, w, h) => {
  g.fillStyle = '#0a0f14';
  g.fillRect(0, 0, w, h);
  for (const b of bokeh) {
    const c = b.c > 0.66 ? '255,86,49' : b.c > 0.33 ? '196,255,58' : '120,200,255';
    const pulse = 0.18 + 0.1 * Math.sin(t * 1.5 + b.x);
    g.fillStyle = `rgba(${c},${pulse})`;
    const r = Math.round(b.r);
    g.fillRect(Math.round(b.x - r), Math.round(b.y - r), r * 2, r * 2);
    g.fillStyle = `rgba(${c},${pulse * 1.4})`;
    g.fillRect(Math.round(b.x - r / 2), Math.round(b.y - r / 2), r, r);
  }
  g.fillStyle = 'rgba(190,215,235,0.55)';
  for (const d of rainDrops) {
    const y = (d.y + t * d.s) % (h + 20) - 10;
    const x = (d.x + t * d.s * 0.08) % w;
    g.fillRect(Math.round(x), Math.round(y), 1, Math.round(d.l));
  }
  // window frame
  g.fillStyle = '#05070a';
  g.fillRect(w / 2 - 2, 0, 4, h);
  g.fillRect(0, h * 0.42, w, 4);
};

export const proceduralVideos: Record<ProceduralVideoId, ProceduralVideoDef> = {
  'night-city': { name: 'night_city', duration: 8, frameRate: 30, draw: drawNightCity },
  'sunset-bands': { name: 'sunset', duration: 6, frameRate: 30, draw: drawSunset },
  'poly-spin': { name: 'character_spin', duration: 4, frameRate: 30, draw: drawPolySpin },
  'glitch-grid': { name: 'glitch_grid', duration: 3, frameRate: 12, draw: drawGlitch },
  tunnel: { name: 'tunnel_zoom', duration: 5, frameRate: 30, draw: drawTunnel },
  'rain-window': { name: 'rain_window', duration: 6, frameRate: 30, draw: drawRain },
};

/** Draw one frame of a generated clip into any 2D context (scaled to fit). */
export function renderProceduralFrame(id: ProceduralVideoId, t: number, target: HTMLCanvasElement) {
  const low = document.createElement('canvas');
  low.width = LOW_W;
  low.height = LOW_H;
  const lg = low.getContext('2d');
  const tg = target.getContext('2d');
  if (!lg || !tg) return;
  proceduralVideos[id].draw(lg, t, LOW_W, LOW_H);
  tg.imageSmoothingEnabled = false;
  tg.drawImage(low, 0, 0, target.width, target.height);
}
