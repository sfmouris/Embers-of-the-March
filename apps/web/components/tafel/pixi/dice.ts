import { Container, Graphics, Text } from 'pixi.js';

/**
 * Echte 3D-dobbelstenen (d4 tot d20) getekend met Pixi Graphics: hoekpunten draaien,
 * vlakken krijgen licht en schaduw, het getal staat op het bovenste vlak.
 */
type V3 = [number, number, number];
type Quat = [number, number, number, number];

const PHI = (1 + Math.sqrt(5)) / 2;

function norm(v: V3): V3 {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

function qmul(a: Quat, b: Quat): Quat {
  return [
    a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
    a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
    a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
    a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
  ];
}
function qnorm(q: Quat): Quat {
  const l = Math.hypot(...q) || 1;
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
}
function qaxis(axis: V3, ang: number): Quat {
  const s = Math.sin(ang / 2);
  const n = norm(axis);
  return [Math.cos(ang / 2), n[0] * s, n[1] * s, n[2] * s];
}
function qrot(q: Quat, v: V3): V3 {
  const p: Quat = [0, v[0], v[1], v[2]];
  const r = qmul(qmul(q, p), [q[0], -q[1], -q[2], -q[3]]);
  return [r[1], r[2], r[3]];
}
function qslerp(a: Quat, b: Quat, t: number): Quat {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  let bb = b;
  if (d < 0) {
    d = -d;
    bb = [-b[0], -b[1], -b[2], -b[3]];
  }
  if (d > 0.9995) return qnorm([a[0] + (bb[0] - a[0]) * t, a[1] + (bb[1] - a[1]) * t, a[2] + (bb[2] - a[2]) * t, a[3] + (bb[3] - a[3]) * t]);
  const th = Math.acos(d);
  const s = Math.sin(th);
  const wa = Math.sin((1 - t) * th) / s;
  const wb = Math.sin(t * th) / s;
  return [a[0] * wa + bb[0] * wb, a[1] * wa + bb[1] * wb, a[2] * wa + bb[2] * wb, a[3] * wa + bb[3] * wb];
}
/** Draaiing die vector a op vector b legt. */
function qfromTo(a: V3, b: V3): Quat {
  const d = dot(a, b);
  if (d < -0.9999) return qaxis(Math.abs(a[0]) < 0.9 ? cross(a, [1, 0, 0]) : cross(a, [0, 1, 0]), Math.PI);
  const c = cross(a, b);
  return qnorm([1 + d, c[0], c[1], c[2]]);
}

interface Model {
  verts: V3[];
  faces: number[][];
  normals: V3[];
  scale: number;
}

function facesFromNormals(verts: V3[], normals: V3[], k: number): number[][] {
  return normals.map(n => {
    const idx = verts.map((v, i) => [dot(v, n), i] as const).sort((a, b) => b[0] - a[0]).slice(0, k).map(x => x[1]);
    // Sorteer rond de normaal zodat de veelhoek klopt.
    const c = idx.reduce<V3>((a, i) => [a[0] + verts[i][0] / k, a[1] + verts[i][1] / k, a[2] + verts[i][2] / k], [0, 0, 0]);
    const u = norm([verts[idx[0]][0] - c[0], verts[idx[0]][1] - c[1], verts[idx[0]][2] - c[2]]);
    const w = cross(n, u);
    return idx.sort((a, b) => {
      const va: V3 = [verts[a][0] - c[0], verts[a][1] - c[1], verts[a][2] - c[2]];
      const vb: V3 = [verts[b][0] - c[0], verts[b][1] - c[1], verts[b][2] - c[2]];
      return Math.atan2(dot(va, w), dot(va, u)) - Math.atan2(dot(vb, w), dot(vb, u));
    });
  });
}

const signs = (n: number) => Array.from({ length: 1 << n }, (_, i) => Array.from({ length: n }, (_, b) => ((i >> b) & 1 ? -1 : 1)));

function icosaVerts(): V3[] {
  const v: V3[] = [];
  for (const [a, b] of signs(2)) v.push([0, a, b * PHI], [a, b * PHI, 0], [a * PHI, 0, b]);
  return v.map(norm);
}
function dodecaVerts(): V3[] {
  const v: V3[] = [];
  for (const [a, b, c] of signs(3)) v.push([a, b, c]);
  for (const [a, b] of signs(2)) v.push([0, a / PHI, b * PHI], [a / PHI, b * PHI, 0], [a * PHI, 0, b / PHI]);
  return v.map(norm);
}

function build(sides: number): Model {
  let verts: V3[];
  let normals: V3[];
  let k: number;
  let scale = 1;
  switch (sides) {
    case 4:
      verts = ([[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]] as V3[]).map(norm);
      normals = verts.map(v => [-v[0], -v[1], -v[2]] as V3);
      k = 3;
      scale = 1.15;
      break;
    case 6:
      verts = signs(3).map(s => norm(s as V3));
      normals = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
      k = 4;
      scale = 0.9;
      break;
    case 8:
      verts = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
      normals = signs(3).map(s => norm(s as V3));
      k = 3;
      break;
    case 10: {
      const h = 0.105;
      verts = [[0, 0, 1], [0, 0, -1]];
      for (let i = 0; i < 10; i++) verts.push([Math.cos((i * Math.PI) / 5), Math.sin((i * Math.PI) / 5), i % 2 ? -h : h]);
      const faces: number[][] = [];
      for (let i = 0; i < 10; i += 2) faces.push([0, 2 + i, 2 + ((i + 1) % 10), 2 + ((i + 2) % 10)]);
      for (let i = 1; i < 10; i += 2) faces.push([1, 2 + i, 2 + ((i + 1) % 10), 2 + ((i + 2) % 10)].reverse());
      const ns = faces.map(f => {
        const c = f.reduce<V3>((a, i) => [a[0] + verts[i][0], a[1] + verts[i][1], a[2] + verts[i][2]], [0, 0, 0]);
        return norm(c);
      });
      return { verts, faces, normals: ns, scale: 1 };
    }
    case 12:
      verts = dodecaVerts();
      normals = icosaVerts();
      k = 5;
      break;
    default:
      verts = icosaVerts();
      normals = dodecaVerts();
      k = 3;
  }
  return { verts, faces: facesFromNormals(verts, normals, k), normals: normals.map(norm), scale };
}

const models = new Map<number, Model>();
const model = (sides: number) => {
  if (!models.has(sides)) models.set(sides, build(sides));
  return models.get(sides)!;
};

const LIGHT: V3 = norm([-0.45, -0.6, 0.75]);

function shade(color: number, f: number): number {
  const r = Math.min(255, Math.max(0, Math.round(((color >> 16) & 255) * f)));
  const g = Math.min(255, Math.max(0, Math.round(((color >> 8) & 255) * f)));
  const b = Math.min(255, Math.max(0, Math.round((color & 255) * f)));
  return (r << 16) | (g << 8) | b;
}

export interface DieLook {
  body: number;
  edge: number;
  ink: number;
}

export class Die3D extends Container {
  readonly sides: number;
  private g = new Graphics();
  private shadow = new Graphics();
  private texts: Text[];
  q: Quat = qnorm([Math.random(), Math.random(), Math.random(), Math.random()]);
  /** Draaisnelheid (as * hoek per ms) */
  spin: V3 = [0, 0, 0];
  lift = 0;
  size: number;
  look: DieLook;
  shown = 0;
  settled = false;
  dim = false;
  gold = false;
  private faceNums: number[];

  constructor(sides: number, size: number, look: DieLook) {
    super();
    this.sides = sides;
    this.size = size;
    this.look = look;
    const m = model(sides);
    this.faceNums = m.faces.map((_, i) => i + 1);
    this.texts = m.faces.map(() => {
      const t = new Text({
        text: '',
        style: { fontFamily: 'Alegreya, Georgia, serif', fontWeight: '800', fontSize: Math.round(size * 0.5), fill: look.ink, align: 'center', stroke: { color: look.edge, width: Math.max(2, size / 28) } },
      });
      t.anchor.set(0.5);
      return t;
    });
    this.addChild(this.shadow, this.g, ...this.texts);
  }

  /** Draait de steen zo dat het dichtstbijzijnde vlak recht naar boven wijst. */
  settleTarget(): Quat {
    const m = model(this.sides);
    let best = 0;
    let bz = -2;
    m.normals.forEach((n, i) => {
      const z = qrot(this.q, n)[2];
      if (z > bz) {
        bz = z;
        best = i;
      }
    });
    const world = qrot(this.q, m.normals[best]);
    return qnorm(qmul(qfromTo(world, [0, 0, 1]), this.q));
  }

  slerpTo(target: Quat, t: number) {
    this.q = qslerp(this.q, target, t);
  }

  step(dtMs: number) {
    const w = Math.hypot(...this.spin);
    if (w > 1e-6) this.q = qnorm(qmul(qaxis(this.spin, w * dtMs), this.q));
  }

  draw(numberOverride?: number) {
    const m = model(this.sides);
    const s = this.size * 0.5 * m.scale * (1 + this.lift * 0.004);
    const g = this.g;
    g.clear();
    const pv = m.verts.map(v => qrot(this.q, v));
    const pn = m.normals.map(n => qrot(this.q, n));
    let topFace = 0;
    let topZ = -2;
    pn.forEach((n, i) => {
      if (n[2] > topZ) {
        topZ = n[2];
        topFace = i;
      }
    });
    // Het getal van de server ligt bovenop: wissel nummers zodat elk getal maar één keer voorkomt.
    if (numberOverride !== undefined) {
      const j = this.faceNums.indexOf(numberOverride);
      if (j >= 0 && j !== topFace) [this.faceNums[j], this.faceNums[topFace]] = [this.faceNums[topFace], this.faceNums[j]];
    }
    const base = this.gold ? 0xffcf5a : this.look.body;
    const alpha = this.dim ? 0.45 : 1;
    const order = m.faces.map((_, i) => i).filter(i => pn[i][2] > 0.01).sort((a, b) => pn[a][2] - pn[b][2]);
    const randDik = Math.max(1.5, this.size / 34);
    for (const i of order) {
      const f = m.faces[i];
      const n = pn[i];
      const licht = Math.max(0, dot(n, LIGHT));
      const lambert = 0.5 + 0.65 * licht;
      const pts = f.map(vi => [pv[vi][0] * s, pv[vi][1] * s]);
      const c = pts.reduce((a, p) => [a[0] + p[0] / pts.length, a[1] + p[1] / pts.length], [0, 0]);
      // Vlak, dan een iets lichter binnenvlak: zo lijken de randen afgeschuind.
      g.poly(pts.flat()).fill({ color: shade(base, lambert * 0.92), alpha }).stroke({ width: randDik, color: this.look.edge, alpha: 0.85, join: 'round' });
      const binnen = pts.flatMap(p => [c[0] + (p[0] - c[0]) * 0.8, c[1] + (p[1] - c[1]) * 0.8]);
      g.poly(binnen).fill({ color: shade(base, lambert * 1.08), alpha });
      // Glans op vlakken die naar het licht kijken.
      const glans = Math.pow(licht, 10);
      if (glans > 0.03) g.poly(binnen).fill({ color: 0xffffff, alpha: glans * 0.35 * alpha });
    }
    // Getallen op elk zichtbaar vlak, schuin mee met het vlak.
    for (let i = 0; i < m.faces.length; i++) {
      const t = this.texts[i];
      const n = pn[i];
      if (n[2] < 0.3) {
        t.visible = false;
        continue;
      }
      const f = m.faces[i];
      const c = f.reduce((a, vi) => [a[0] + pv[vi][0] / f.length, a[1] + pv[vi][1] / f.length], [0, 0]);
      const val = this.faceNums[i] % (this.sides === 10 ? 10 : 99) || this.sides;
      if (i === topFace) this.shown = val;
      t.visible = true;
      t.text = String(val);
      t.x = c[0] * s;
      t.y = c[1] * s + (this.sides === 4 ? s * 0.08 : 0) - this.lift;
      const basis = this.sides >= 12 ? 0.75 : this.sides === 4 ? 0.62 : 0.85;
      t.scale.set(basis * Math.max(0.2, n[2]) * (i === topFace ? 1 : 0.8), basis * Math.max(0.2, n[2]) * (i === topFace ? 1 : 0.8));
      t.rotation = Math.atan2(n[1], n[0]) + Math.PI / 2;
      if (n[2] > 0.92) t.rotation = 0;
      t.alpha = (this.dim ? 0.5 : 1) * Math.min(1, (n[2] - 0.3) * 2.2);
      t.style.fill = this.gold ? 0x3a1d00 : this.look.ink;
    }
    // Schaduw op de tafel, verder weg als de steen hoger is
    this.shadow.clear();
    this.shadow.ellipse(this.lift * 0.35 + 6, this.lift * 0.6 + 8, s * (1 - this.lift * 0.002), s * 0.8).fill({ color: 0x000000, alpha: Math.max(0.12, 0.42 - this.lift * 0.002) });
    this.g.y = -this.lift;
  }
}
