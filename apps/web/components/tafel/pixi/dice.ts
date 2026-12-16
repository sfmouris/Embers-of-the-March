import { Container, Graphics } from 'pixi.js';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Echte 3D-dobbelstenen (d4 tot d20). Uiterlijk: geschilderde steen in de kleur van de held,
 * een koperen bies langs elke rand en cijfers die gloeien als sintels. De beweging (worp, stuiteren, landen) rekent Pixi uit;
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
  /** Kleur van het geschilderde lijf */
  body: number;
  /** Metaal van de bies langs de randen */
  edge: number;
  /** Kleur van de cijfers */
  ink: number;
  /** Donkere rand om de cijfers (standaard bijna zwart) */
  rand?: number;
  /** Gloed van binnenuit en om de cijfers (standaard sintel-oranje) */
  glow?: number;
}

// ------------------------------------------------------------------ three.js-laag

const naar3 = (v: V3) => new THREE.Vector3(v[0], -v[1], v[2]);

interface Vorm {
  geo: THREE.BufferGeometry;
  /** Koperen bies: een staafje langs elke rand en een knopje op elke hoek */
  bies: THREE.BufferGeometry;
  /** Per vlak: midden, normaal en "boven"-richting (three-assen), plus grootte van het getal. */
  vlakken: { mid: THREE.Vector3; n: THREE.Vector3; op: THREE.Vector3; maat: number }[];
}
const vormen = new Map<number, Vorm>();
export function vorm(sides: number): Vorm {
  const hit = vormen.get(sides);
  if (hit) return hit;
  const m = model(sides);
  const pos: number[] = [];
  const uv: number[] = [];
  const vlakken: Vorm['vlakken'] = [];
  m.faces.forEach((f, i) => {
    const pts = f.map(vi => naar3(m.verts[vi]));
    const n = naar3(m.normals[i]).normalize();
    const mid = pts.reduce((a, p) => a.add(p), new THREE.Vector3()).multiplyScalar(1 / pts.length);
    // Elk vlak krijgt een eigen stukje van de verfstructuur, steeds anders gedraaid.
    const ux = pts[0].clone().sub(mid).normalize();
    const uy = new THREE.Vector3().crossVectors(n, ux);
    const ou = (i * 0.37) % 1, ov = (i * 0.61) % 1;
    const zetUv = (p: THREE.Vector3) => {
      const d = p.clone().sub(mid);
      uv.push(ou + d.dot(ux) * 0.33, ov + d.dot(uy) * 0.33);
    };
    for (let k = 1; k < pts.length - 1; k++) {
      let a = pts[0], b = pts[k], c = pts[k + 1];
      const tn = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
      if (tn.dot(n) < 0) [b, c] = [c, b];
      pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      zetUv(a); zetUv(b); zetUv(c);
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
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  // Bies: unieke randen en hoeken van het model.
  const delen: THREE.BufferGeometry[] = [];
  const gezien = new Set<string>();
  const dik = sides === 4 ? 0.05 : sides === 6 ? 0.045 : 0.036;
  const op = new THREE.Vector3(0, 1, 0);
  for (const f of m.faces) {
    f.forEach((a, k) => {
      const b = f[(k + 1) % f.length];
      const sleutel = a < b ? `${a}-${b}` : `${b}-${a}`;
      if (gezien.has(sleutel)) return;
      gezien.add(sleutel);
      const p = naar3(m.verts[a]), q = naar3(m.verts[b]);
      const staaf = new THREE.CylinderGeometry(dik, dik, p.distanceTo(q), 6, 1, true);
      staaf.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(op, q.clone().sub(p).normalize()));
      staaf.translate((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2);
      delen.push(staaf);
    });
  }
  for (const vert of m.verts) {
    const p = naar3(vert);
    const knop = new THREE.SphereGeometry(dik * 1.5, 8, 6);
    knop.translate(p.x, p.y, p.z);
    delen.push(knop);
  }
  const bies = mergeGeometries(delen.map(g => g.toNonIndexed()), false)!;
  for (const g of delen) g.dispose();
  const v = { geo, bies, vlakken };
  vormen.set(sides, v);
  return v;
}

function getalTex(tekst: string, ink: string, rand: string, gloed: string, groot = false): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d')!;
  if (groot) {
    // De steen ligt stil: het getal vult het vlak, op een donkere schaduw zodat het op elke kleur steen leesbaar is.
    const d = x.createRadialGradient(64, 64, 6, 64, 64, 54);
    d.addColorStop(0, 'rgba(18, 9, 3, 0.8)');
    d.addColorStop(0.55, 'rgba(18, 9, 3, 0.5)');
    d.addColorStop(1, 'rgba(18, 9, 3, 0)');
    x.fillStyle = d;
    x.fillRect(0, 0, 128, 128);
    x.font = `800 ${tekst.length > 2 ? 60 : tekst.length > 1 ? 74 : 92}px Alegreya, Georgia, serif`;
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.lineJoin = 'round';
    x.lineWidth = 11;
    x.strokeStyle = '#140a03';
    x.strokeText(tekst, 64, 70);
    x.fillStyle = '#fff8e2';
    x.fillText(tekst, 64, 70);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }
  x.font = `800 ${tekst.length > 2 ? 50 : 70}px Alegreya, Georgia, serif`;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.lineJoin = 'round';
  // Gloed als van een sintel, dan een donkere rand zodat het cijfer leesbaar blijft.
  x.shadowColor = gloed;
  x.shadowBlur = 16;
  x.lineWidth = 8;
  x.strokeStyle = rand;
  x.strokeText(tekst, 64, 68);
  x.shadowBlur = 0;
  x.strokeText(tekst, 64, 68);
  const g = x.createLinearGradient(0, 34, 0, 100);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.45, ink);
  g.addColorStop(1, gloed);
  x.fillStyle = g;
  x.fillText(tekst, 64, 68);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
/** Verfstructuur voor het lijf: vlekken en penseelstreken in grijstinten, de kleur komt van het materiaal. */
let verf: THREE.CanvasTexture | null = null;
function verfTex(): THREE.CanvasTexture {
  if (verf) return verf;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const x = c.getContext('2d')!;
  x.fillStyle = '#c8c8c8';
  x.fillRect(0, 0, 256, 256);
  let zaad = 7;
  const r = () => ((zaad = (zaad * 16807) % 2147483647) / 2147483647);
  // Elke vlek ook over de rand heen tekenen, zodat de structuur naadloos herhaalt.
  const rond = (teken: (dx: number, dy: number) => void) => { for (const dx of [-256, 0, 256]) for (const dy of [-256, 0, 256]) teken(dx, dy); };
  for (let i = 0; i < 70; i++) {
    const px = r() * 256, py = r() * 256, rad = 18 + r() * 46, licht = r() > 0.5;
    rond((dx, dy) => {
      const g = x.createRadialGradient(px + dx, py + dy, 0, px + dx, py + dy, rad);
      g.addColorStop(0, licht ? 'rgba(255,255,255,.22)' : 'rgba(40,24,12,.24)');
      g.addColorStop(1, 'rgba(128,128,128,0)');
      x.fillStyle = g;
      x.fillRect(px + dx - rad, py + dy - rad, rad * 2, rad * 2);
    });
  }
  x.lineCap = 'round';
  for (let i = 0; i < 90; i++) {
    const px = r() * 256, py = r() * 256, h = r() * Math.PI, len = 20 + r() * 50, w = 1.5 + r() * 4;
    x.strokeStyle = r() > 0.5 ? `rgba(255,250,235,${0.05 + r() * 0.1})` : `rgba(30,16,8,${0.05 + r() * 0.1})`;
    x.lineWidth = w;
    rond((dx, dy) => {
      x.beginPath();
      x.moveTo(px + dx, py + dy);
      x.quadraticCurveTo(px + dx + Math.cos(h) * len * 0.5 + (r() - 0.5) * 6, py + dy + Math.sin(h) * len * 0.5, px + dx + Math.cos(h) * len, py + dy + Math.sin(h) * len);
      x.stroke();
    });
  }
  verf = new THREE.CanvasTexture(c);
  verf.wrapS = verf.wrapT = THREE.RepeatWrapping;
  verf.colorSpace = THREE.SRGBColorSpace;
  verf.anisotropy = 4;
  return verf;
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
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    // Omgeving voor de spiegeling in het koper: een zachte kamer, warm bijgekleurd door de lampen.
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const kamer = new RoomEnvironment();
    this.scene.environment = pmrem.fromScene(kamer, 0.04).texture;
    this.scene.environmentIntensity = 0.55;
    kamer.dispose();
    pmrem.dispose();
    this.scene.add(new THREE.AmbientLight(0xffe2c0, 0.55));
    // Haardlicht van linksboven, een koele rand van rechtsonder: zo krijgt elk vlak een eigen toon.
    const zon = new THREE.DirectionalLight(0xffd9a8, 2.6);
    zon.position.set(-0.5, 0.65, 0.7);
    this.scene.add(zon);
    const tegen = new THREE.DirectionalLight(0x8fb4ff, 0.9);
    tegen.position.set(0.7, -0.5, 0.35);
    this.scene.add(tegen);
    const gloed = new THREE.DirectionalLight(0xff7a2a, 0.7);
    gloed.position.set(0.1, -0.8, 0.5);
    this.scene.add(gloed);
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
  /** Na het landen: gelukt (groen) of mislukt (rood). Kleurt de gloed en de bies. */
  uitslag: 'goed' | 'fout' | null = null;
  private faceNums: number[];
  private laag: Laag;
  private groep = new THREE.Group();
  private lijf: THREE.MeshStandardMaterial;
  private bies: THREE.MeshStandardMaterial;
  private t0 = performance.now();
  private getallen: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; tekst: string; maat: number }[];

  constructor(sides: number, size: number, look: DieLook, host: HTMLCanvasElement) {
    super();
    this.sides = sides;
    this.size = size;
    this.look = look;
    this.faceNums = model(sides).faces.map((_, i) => i + 1);
    this.addChild(this.shadow);
    this.laag = laag(host);
    const v = vorm(sides);
    // Mat geschilderd lijf (geen plastic glans) met een gloed van binnenuit; de glans zit in de koperen bies.
    this.lijf = new THREE.MeshStandardMaterial({ color: look.body, map: verfTex(), roughness: 0.82, metalness: 0.05, flatShading: true, emissive: look.glow ?? 0xff6a1a, emissiveIntensity: 0.12, envMapIntensity: 0.35 });
    this.bies = new THREE.MeshStandardMaterial({ color: look.edge, roughness: 0.28, metalness: 0.95, emissive: 0x3a1c06, emissiveIntensity: 0.5 });
    this.groep.add(new THREE.Mesh(v.geo, this.lijf), new THREE.Mesh(v.bies, this.bies));
    this.getallen = v.vlakken.map(f => {
      const mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      const mesh = new THREE.Mesh(vlak, mat);
      const x = new THREE.Vector3().crossVectors(f.op, f.n);
      mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, f.op, f.n));
      mesh.position.copy(f.mid).addScaledVector(f.n, 0.004);
      mesh.scale.setScalar(f.maat);
      this.groep.add(mesh);
      return { mesh, mat, tekst: '', maat: f.maat };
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
    const ink = hex(this.gold ? 0xfff6d0 : this.look.ink);
    const rand = hex(this.gold ? 0x4a2400 : this.look.rand ?? 0x1b0d05);
    const gloed = hex(this.uitslag === 'goed' ? 0x7dff6a : this.uitslag === 'fout' ? 0xff5a3a : this.gold ? 0xffb020 : this.look.glow ?? 0xff8a2a);
    this.getallen.forEach((g, i) => {
      const val = this.waarde(i);
      // Ligt de steen stil (settled), dan staat het bovenste getal er groot en contrastrijk op.
      const groot = this.settled && i === topFace;
      const tekst = this.sides >= 8 && (val === 6 || val === 9) && !groot ? `${val}.` : String(val);
      const t = tekst + ink + rand + gloed + (groot ? 'G' : '');
      if (t === g.tekst) return;
      g.tekst = t;
      g.mat.map?.dispose();
      g.mat.map = getalTex(tekst, ink, rand, gloed, groot);
      g.mat.needsUpdate = true;
      g.mesh.scale.setScalar(g.maat * (groot ? (this.sides === 6 ? 1.5 : 1.3) : 1));
      g.mesh.renderOrder = groot ? 2 : 0;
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
    // Gloed ademt als een sintel; goud (20), groen (gelukt) en rood (mislukt) gloeien sterker.
    const adem = 0.5 + 0.5 * Math.sin((performance.now() - this.t0) * 0.006);
    const goed = this.uitslag === 'goed', fout = this.uitslag === 'fout';
    this.lijf.color.setHex(this.gold ? 0xd99a2a : goed ? 0x2f7a2a : fout ? 0x6a2018 : this.look.body);
    this.lijf.emissive.setHex(this.gold ? 0xffa020 : goed ? 0x3cff4a : fout ? 0xff2a10 : this.look.glow ?? 0xff6a1a);
    this.lijf.emissiveIntensity = (this.gold ? 0.45 : goed ? 0.4 : fout ? 0.22 : 0.1) + adem * (this.gold || goed ? 0.25 : 0.08);
    this.bies.color.setHex(this.gold ? 0xffe08a : goed ? 0xd8f0a0 : fout ? 0x8a5a4a : this.look.edge);
    const doorzicht = alpha < 0.999;
    this.lijf.transparent = this.bies.transparent = doorzicht;
    this.lijf.opacity = this.bies.opacity = alpha;
    for (const g of this.getallen) g.mat.opacity = alpha;
  }

  ruimOp() {
    this.laag.scene.remove(this.groep);
    this.laag.stenen.delete(this);
    this.lijf.dispose();
    this.bies.dispose();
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
