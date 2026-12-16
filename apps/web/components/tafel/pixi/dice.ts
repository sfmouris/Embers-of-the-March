import { Container, Graphics } from 'pixi.js';
import * as THREE from 'three';

/**
 * Echte 3D-dobbelstenen (d4 tot d20). De beweging (worp, stuiteren, landen) rekent Pixi uit;
 * de steen zelf tekent three.js in een doorzichtig canvas boven het speelveld: dichte vlakken,
 * diepte en licht kloppen dan altijd. Het getal van de server ligt na het landen bovenop.
 *
 * Assen in de rekenwereld hieronder: x rechts, y omlaag (zoals het scherm), z naar de kijker.
 * three.js heeft y omhoog; daarom spiegelen we y bij het overzetten (zie naar3).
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
  // Duaal van icosaVerts: elk hoekpunt hier is het midden van een d20-vlak en andersom.
  for (const [a, b] of signs(2)) v.push([0, a * PHI, b / PHI], [a / PHI, 0, b * PHI], [a * PHI, b / PHI, 0]);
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

export interface DieLook {
  body: number;
  edge: number;
  ink: number;
}

// ------------------------------------------------------------------ three.js-laag

const naar3 = (v: V3) => new THREE.Vector3(v[0], -v[1], v[2]);

interface Vorm {
  geo: THREE.BufferGeometry;
  rand: THREE.EdgesGeometry;
  /** Per vlak: midden, normaal en "boven"-richting (three-assen), plus grootte van het getal. */
  vlakken: { mid: THREE.Vector3; n: THREE.Vector3; op: THREE.Vector3; maat: number }[];
}
const vormen = new Map<number, Vorm>();
export function vorm(sides: number): Vorm {
  const hit = vormen.get(sides);
  if (hit) return hit;
  const m = model(sides);
  const pos: number[] = [];
  const vlakken: Vorm['vlakken'] = [];
  m.faces.forEach((f, i) => {
    const pts = f.map(vi => naar3(m.verts[vi]));
    const n = naar3(m.normals[i]).normalize();
    const mid = pts.reduce((a, p) => a.add(p), new THREE.Vector3()).multiplyScalar(1 / pts.length);
    for (let k = 1; k < pts.length - 1; k++) {
      let a = pts[0], b = pts[k], c = pts[k + 1];
      const tn = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
      if (tn.dot(n) < 0) [b, c] = [c, b];
      pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    }
    let r = Infinity;
    for (let k = 0; k < pts.length; k++) {
      const em = pts[k].clone().add(pts[(k + 1) % pts.length]).multiplyScalar(0.5);
      r = Math.min(r, em.distanceTo(mid));
    }
    // Bij de d10 wijst het getal naar de punt; bij de rest naar het eerste hoekpunt.
    const op = pts[0].clone().sub(mid);
    op.sub(n.clone().multiplyScalar(op.dot(n))).normalize();
    vlakken.push({ mid, n, op, maat: r * (sides === 4 ? 1.55 : sides === 10 ? 1.7 : 1.9) });
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  const v = { geo, rand: new THREE.EdgesGeometry(geo, 20), vlakken };
  vormen.set(sides, v);
  return v;
}

function getalTex(tekst: string, ink: string, rand: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d')!;
  x.font = `800 ${tekst.length > 2 ? 52 : 74}px Alegreya, Georgia, serif`;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.lineJoin = 'round';
  x.lineWidth = 7;
  x.strokeStyle = rand;
  x.strokeText(tekst, 64, 68);
  x.fillStyle = ink;
  x.fillText(tekst, 64, 68);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
/** Eén vlakje voor alle getallen van alle stenen: wordt nooit weggegooid, dus lekt ook niet per worp. */
const vlak = new THREE.PlaneGeometry(1, 1);
const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;

class Laag {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  cam = new THREE.OrthographicCamera(0, 1, 0, -1, 1, 4000);
  doek: HTMLCanvasElement;
  stenen = new Set<Die3D>();
  private vuil = false;
  private w = 0;
  private h = 0;
  private pr = 0;

  constructor(private host: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setClearColor(0x000000, 0);
    this.doek = this.renderer.domElement;
    Object.assign(this.doek.style, { position: 'absolute', pointerEvents: 'none', zIndex: '2' });
    const ouder = host.parentElement!;
    if (getComputedStyle(ouder).position === 'static') ouder.style.position = 'relative';
    ouder.appendChild(this.doek);
    this.cam.position.set(0, 0, 2000);
    this.scene.add(new THREE.AmbientLight(0xffffff, 1.15));
    const zon = new THREE.DirectionalLight(0xfff0d8, 2.4);
    zon.position.set(-0.45, 0.6, 0.75);
    this.scene.add(zon);
    const tegen = new THREE.DirectionalLight(0xc8d8ff, 0.5);
    tegen.position.set(0.6, -0.4, 0.5);
    this.scene.add(tegen);
  }

  teken() {
    if (this.vuil) return;
    this.vuil = true;
    requestAnimationFrame(() => {
      this.vuil = false;
      if (!this.host.isConnected) return weg(this.host);
      const w = this.host.clientWidth;
      const h = this.host.clientHeight;
      // Bij casten tekent de steen op resolutie 1 (zie Stage.setCasten).
      const pr = this.host.dataset.casten ? 1 : Math.min(window.devicePixelRatio || 1, 2);
      if (w !== this.w || h !== this.h || pr !== this.pr) {
        this.w = w;
        this.h = h;
        this.pr = pr;
        this.renderer.setPixelRatio(pr);
        this.renderer.setSize(w, h);
        this.cam.right = w;
        this.cam.bottom = -h;
        this.cam.updateProjectionMatrix();
      }
      this.doek.style.left = `${this.host.offsetLeft}px`;
      this.doek.style.top = `${this.host.offsetTop}px`;
      for (const d of this.stenen) d.plaats();
      this.renderer.render(this.scene, this.cam);
    });
  }

  weg() {
    for (const d of this.stenen) d.ruimOp();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.doek.remove();
  }
}
const lagen = new WeakMap<HTMLCanvasElement, Laag>();
function laag(host: HTMLCanvasElement) {
  let l = lagen.get(host);
  if (!l) {
    l = new Laag(host);
    lagen.set(host, l);
  }
  return l;
}
/** Ruim de dobbellaag van een speelveld op (bij het sluiten van de Stage). */
export function weg(host: HTMLCanvasElement) {
  const l = lagen.get(host);
  if (!l) return;
  lagen.delete(host);
  l.weg();
}

// ------------------------------------------------------------------ steen

export class Die3D extends Container {
  readonly sides: number;
  private shadow = new Graphics();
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
  private laag: Laag;
  private groep = new THREE.Group();
  private lijf: THREE.MeshStandardMaterial;
  private lijn: THREE.LineBasicMaterial;
  private getallen: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; tekst: string }[];

  constructor(sides: number, size: number, look: DieLook, host: HTMLCanvasElement) {
    super();
    this.sides = sides;
    this.size = size;
    this.look = look;
    this.faceNums = model(sides).faces.map((_, i) => i + 1);
    this.addChild(this.shadow);
    this.laag = laag(host);
    const v = vorm(sides);
    this.lijf = new THREE.MeshStandardMaterial({ color: look.body, roughness: 0.42, metalness: 0.08, flatShading: true });
    this.lijn = new THREE.LineBasicMaterial({ color: look.edge, transparent: true, opacity: 0.55 });
    this.groep.add(new THREE.Mesh(v.geo, this.lijf), new THREE.LineSegments(v.rand, this.lijn));
    this.getallen = v.vlakken.map(f => {
      const mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      const mesh = new THREE.Mesh(vlak, mat);
      const x = new THREE.Vector3().crossVectors(f.op, f.n);
      mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, f.op, f.n));
      mesh.position.copy(f.mid).addScaledVector(f.n, 0.004);
      mesh.scale.setScalar(f.maat);
      this.groep.add(mesh);
      return { mesh, mat, tekst: '' };
    });
    this.laag.scene.add(this.groep);
    this.laag.stenen.add(this);
  }

  /** Draait de steen zo dat het dichtstbijzijnde vlak recht naar boven wijst, met het getal rechtop. */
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
    const q1 = qnorm(qmul(qfromTo(world, [0, 0, 1]), this.q));
    const op = vorm(this.sides).vlakken[best].op;
    const w = qrot(q1, [op.x, -op.y, op.z]);
    const draai = -Math.PI / 2 - Math.atan2(w[1], w[0]);
    return qnorm(qmul(qaxis([0, 0, 1], draai), q1));
  }

  slerpTo(target: Quat, t: number) {
    this.q = qslerp(this.q, target, t);
  }

  step(dtMs: number) {
    const w = Math.hypot(...this.spin);
    if (w > 1e-6) this.q = qnorm(qmul(qaxis(this.spin, w * dtMs), this.q));
  }

  private waarde(i: number) {
    return this.faceNums[i] % (this.sides === 10 ? 10 : 99) || this.sides;
  }

  draw(numberOverride?: number) {
    const m = model(this.sides);
    let topFace = 0;
    let topZ = -2;
    m.normals.forEach((n, i) => {
      const z = qrot(this.q, n)[2];
      if (z > topZ) {
        topZ = z;
        topFace = i;
      }
    });
    // Het getal van de server ligt bovenop: wissel nummers zodat elk getal maar één keer voorkomt.
    if (numberOverride !== undefined) {
      const j = this.faceNums.findIndex((_, i) => this.waarde(i) === numberOverride);
      if (j >= 0 && j !== topFace) [this.faceNums[j], this.faceNums[topFace]] = [this.faceNums[topFace], this.faceNums[j]];
    }
    this.shown = this.waarde(topFace);
    const ink = hex(this.gold ? 0x3a1d00 : this.look.ink);
    const rand = hex(this.gold ? 0xfff0b0 : this.look.edge);
    this.getallen.forEach((g, i) => {
      const val = this.waarde(i);
      const t = (this.sides >= 8 && (val === 6 || val === 9) ? `${val}.` : String(val)) + ink + rand;
      if (t === g.tekst) return;
      g.tekst = t;
      g.mat.map?.dispose();
      g.mat.map = getalTex(this.sides >= 8 && (val === 6 || val === 9) ? `${val}.` : String(val), ink, rand);
      g.mat.needsUpdate = true;
    });
    const s = this.size * 0.5 * m.scale;
    this.shadow.clear();
    this.shadow.ellipse(this.lift * 0.35 + 6, this.lift * 0.6 + 8, s * (1 - this.lift * 0.002), s * 0.8).fill({ color: 0x000000, alpha: Math.max(0.12, 0.42 - this.lift * 0.002) });
    this.laag.teken();
  }

  /** Zet het three.js-model op de plek, grootte en draaiing van deze Pixi-steen. */
  plaats() {
    if (this.destroyed || !this.parent) {
      this.groep.visible = false;
      return;
    }
    const m = model(this.sides);
    const wt = this.worldTransform;
    const k = Math.hypot(wt.a, wt.b);
    let alpha = 1;
    for (let c: Container | null = this; c; c = c.parent) alpha *= c.alpha;
    if (!this.visible) alpha = 0;
    alpha *= this.dim ? 0.45 : 1;
    const r = this.size * 0.5 * m.scale * (1 + this.lift * 0.004) * k;
    this.groep.visible = alpha > 0.01;
    this.groep.position.set(wt.tx, -(wt.ty - this.lift * k), 0);
    this.groep.scale.setScalar(r);
    this.groep.quaternion.set(-this.q[1], this.q[2], -this.q[3], this.q[0]);
    this.lijf.color.setHex(this.gold ? 0xffcf5a : this.look.body);
    const doorzicht = alpha < 0.999;
    this.lijf.transparent = doorzicht;
    this.lijf.opacity = alpha;
    this.lijn.opacity = 0.55 * alpha;
    for (const g of this.getallen) g.mat.opacity = alpha;
  }

  ruimOp() {
    this.laag.scene.remove(this.groep);
    this.laag.stenen.delete(this);
    this.lijf.dispose();
    this.lijn.dispose();
    for (const g of this.getallen) {
      g.mat.map?.dispose();
      g.mat.dispose();
    }
  }

  override destroy(options?: Parameters<Container['destroy']>[0]) {
    this.ruimOp();
    this.laag.teken();
    super.destroy(options);
  }
}
