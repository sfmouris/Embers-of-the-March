import { Graphics, Sprite } from 'pixi.js';
import type { GameEvent } from '@embers/engine';
import { ease, wait, type Stage } from './stage';

type VfxEvent = Extract<GameEvent, { t: 'vfx' }>;
type Pt = { x: number; y: number };

/**
 * Alle effecten op de beamer, op naam (vfx.* in de content).
 * Elk effect duurt ongeveer zo lang als VFX_MS in de engine zegt.
 */
export async function playVfx(st: Stage, e: VfxEvent, ms: number): Promise<void> {
  const fx = EFFECTS[e.name] ?? EFFECTS.slag;
  const src = e.unitId ? st.tokens.get(e.unitId) : undefined;
  const a: Pt = src ? { x: src.x, y: src.y } : e.from ? st.cellPx(e.from) : { x: 960, y: 540 };
  const b: Pt = e.to ? (e.targetIds?.[0] && st.tokens.get(e.targetIds[0]) ? pos(st.tokens.get(e.targetIds[0])!) : st.cellPx(e.to)) : a;
  if (src && e.to && (b.x !== a.x || b.y !== a.y)) src.faceTo(Math.atan2(b.y - a.y, b.x - a.x));
  await Promise.all([fx(st, e, a, b), wait(ms)]);
}

const pos = (t: { x: number; y: number }): Pt => ({ x: t.x, y: t.y });
const FIRE = [0xffd27a, 0xff9a3a, 0xff5a2a, 0xfff2c0];
const HOLY = [0xfff2c0, 0xffd27a, 0xffffff];

async function lunge(st: Stage, e: VfxEvent, a: Pt, b: Pt, dist = 22) {
  const tk = e.unitId ? st.tokens.get(e.unitId) : undefined;
  if (!tk) return;
  const ang = Math.atan2(b.y - a.y, b.x - a.x);
  await st.tween(160, k => {
    tk.x = a.x + Math.cos(ang) * dist * k;
    tk.y = a.y + Math.sin(ang) * dist * k;
  }, ease.out);
  void st.tween(260, k => {
    tk.x = a.x + Math.cos(ang) * dist * (1 - k);
    tk.y = a.y + Math.sin(ang) * dist * (1 - k);
  });
}

function slash(st: Stage, at: Pt, ang: number, color: number, width = 1) {
  const g = new Graphics();
  g.blendMode = 'add';
  st.fxLayer.addChild(g);
  const r = 46 * width;
  void st.tween(320, k => {
    g.clear();
    const start = ang - 1.3 + k * 0.6;
    const end = start + 2.2 * Math.min(1, k * 2.2);
    for (let i = 0; i < 4; i++) {
      g.arc(at.x - Math.cos(ang) * 18, at.y - Math.sin(ang) * 18, r + i * 5, start, end).stroke({ width: 7 - i * 1.5, color, alpha: (1 - k) * (1 - i * 0.2) });
    }
  }, t => t).then(() => g.destroy());
}

function sparks(st: Stage, at: Pt, colors = [0xffffff, 0xffd27a, 0xff9a3a], n = 30) {
  st.parts.emit({ x: at.x, y: at.y, n, tex: st.tex.streak, colors, speed: [3, 9], life: [200, 450], size: [16, 30], align: true, grow: 0.3 });
}

function shock(st: Stage, at: Pt, color: number, radius: number, ms = 500) {
  const s = new Sprite(st.tex.ring);
  s.anchor.set(0.5);
  s.x = at.x;
  s.y = at.y;
  s.tint = color;
  s.blendMode = 'add';
  st.fxLayer.addChild(s);
  return st.tween(ms, k => {
    s.scale.set((radius * 2 * k) / 256 + 0.05);
    s.alpha = 1 - k;
  }, ease.out).then(() => s.destroy());
}

async function projectile(st: Stage, a: Pt, b: Pt, ms: number, opts: { colors: number[]; size: number; arc?: number; light?: number; trail?: number; tex?: 'dot' | 'streak' | 'flame'; spinTex?: boolean }) {
  const s = new Sprite(st.tex[opts.tex ?? 'dot']);
  s.anchor.set(0.5);
  s.tint = opts.colors[0];
  s.blendMode = 'add';
  s.scale.set(opts.size / s.texture.width);
  st.fxLayer.addChild(s);
  const light = opts.light ? st.flashLight(a, opts.light, 240, ms + 200) : null;
  let px = a.x;
  let py = a.y;
  await st.tween(ms, k => {
    const x = a.x + (b.x - a.x) * k;
    const y = a.y + (b.y - a.y) * k - Math.sin(k * Math.PI) * (opts.arc ?? 0);
    s.x = x;
    s.y = y;
    s.rotation = opts.spinTex ? s.rotation + 0.5 : Math.atan2(y - py, x - px);
    px = x;
    py = y;
    if (light) {
      light.x = x / 2;
      light.y = y / 2;
    }
    if (opts.trail) st.parts.emit({ x, y, n: opts.trail, tex: st.tex.dot, colors: opts.colors, speed: [0.2, 1.2], life: [200, 500], size: [opts.size * 0.3, opts.size * 0.6], grow: 0.2, jitter: 8 });
  }, t => t);
  s.destroy();
}

function explode(st: Stage, at: Pt, colors: number[], power = 1) {
  st.parts.emit({ x: at.x, y: at.y, n: Math.round(60 * power), tex: st.tex.flame, colors, speed: [1, 6 * power], life: [300, 700], size: [26, 50], grow: 0.3, gravity: -0.03 });
  st.parts.emit({ x: at.x, y: at.y, n: Math.round(16 * power), tex: st.tex.smoke, colors: [0x2a2420, 0x4a3a2c], speed: [0.5, 2], life: [700, 1300], size: [40, 70], grow: 1.8, alpha: 0.6, blend: 'normal' });
  sparks(st, at, colors, Math.round(30 * power));
  st.flashLight(at, colors[1] ?? colors[0], 420 * power, 700);
  void shock(st, at, colors[0], 90 * power, 450);
  st.screenShake(8 * power, 350);
}

const EFFECTS: Record<string, (st: Stage, e: VfxEvent, a: Pt, b: Pt) => Promise<void>> = {
  async zwaard(st, e, a, b) {
    await lunge(st, e, a, b, 26);
    const ang = Math.atan2(b.y - a.y, b.x - a.x);
    slash(st, e.hit ? b : { x: b.x + 20, y: b.y - 20 }, ang, e.crit ? 0xffd27a : 0xe8f0ff, e.crit ? 1.3 : 1);
    if (e.hit) sparks(st, b, undefined, e.crit ? 50 : 26);
  },
  async dolk(st, e, a, b) {
    await lunge(st, e, a, b, 30);
    const ang = Math.atan2(b.y - a.y, b.x - a.x);
    slash(st, b, ang + 0.6, 0x9adf8a, 0.7);
    slash(st, b, ang - 0.6, 0xdfffd0, 0.6);
    if (e.hit) sparks(st, b, [0xdfffd0, 0x9adf8a, 0xffffff], 22);
  },
  async hamer(st, e, a, b) {
    await lunge(st, e, a, b, 18);
    if (e.hit) {
      void shock(st, b, 0xffe9a0, 110, 450);
      sparks(st, b, HOLY, 30);
      st.screenShake(e.crit ? 16 : 8, 300);
      st.flashLight(b, 0xffe9a0, 300, 500);
    } else slash(st, { x: b.x + 18, y: b.y + 18 }, 0, 0xd8d0c0, 0.8);
  },
  async slag(st, e, a, b) {
    await lunge(st, e, a, b, 22);
    const ang = Math.atan2(b.y - a.y, b.x - a.x);
    slash(st, e.hit ? b : { x: b.x - 16, y: b.y + 16 }, ang, e.crit ? 0xffd27a : 0xffb0a0, e.crit ? 1.3 : 1);
    if (e.hit) sparks(st, b, [0xffffff, 0xff8a6a, 0xffd27a], 22);
  },
  async bijl(st, e, a, b) {
    const miss = e.hit ? b : { x: b.x + 50, y: b.y - 40 };
    await projectile(st, a, miss, 420, { colors: [0xe8e0d0, 0xffd27a], size: 34, arc: 40, tex: 'streak', spinTex: true, trail: 1 });
    if (e.hit) sparks(st, b, undefined, 28);
  },
  async pijl(st, e, a, b) {
    const miss = e.hit ? b : { x: b.x + 60, y: b.y - 50 };
    await projectile(st, a, miss, 380, { colors: [0xfff2c0, 0xdfffd0], size: 46, arc: 30, tex: 'streak', trail: 1 });
    if (e.hit) sparks(st, b, [0xffffff, 0xdfffd0], 20);
  },
  async vuurschicht(st, e, a, b) {
    const tk = e.unitId ? st.tokens.get(e.unitId) : undefined;
    if (tk) st.parts.emit({ x: a.x, y: a.y, n: 30, tex: st.tex.flame, colors: FIRE, speed: [0.5, 2], life: [200, 500], size: [20, 36], grow: 0.3, gravity: -0.03 });
    await wait(200);
    const end = e.hit ? b : { x: b.x + 55, y: b.y - 45 };
    await projectile(st, a, end, 420, { colors: FIRE, size: 46, light: 0xff8a2a, trail: 4, arc: 20 });
    explode(st, end, FIRE, e.crit ? 1.6 : e.hit ? 1.1 : 0.7);
  },
  async brandende_handen(st, e, a, b) {
    const ang = Math.atan2(b.y - a.y, b.x - a.x);
    const light = st.flashLight(a, 0xff8a2a, 600, 1100);
    for (let i = 0; i < 18; i++) {
      st.parts.emit({ x: a.x + Math.cos(ang) * 20, y: a.y + Math.sin(ang) * 20, n: 14, tex: st.tex.flame, colors: FIRE, speed: [5, 10], dir: ang, spread: 0.95, life: [260, 420], size: [28, 54], grow: 1.6, drag: 0.94 });
      if (i % 3 === 0) {
        light.x = (a.x + Math.cos(ang) * 120) / 2;
        light.y = (a.y + Math.sin(ang) * 120) / 2;
      }
      await wait(32);
    }
    for (const id of e.targetIds ?? []) {
      const t = st.tokens.get(id);
      if (t) st.parts.emit({ x: t.x, y: t.y, n: 20, tex: st.tex.flame, colors: FIRE, speed: [0.5, 2], dir: -Math.PI / 2, spread: 1.2, life: [300, 700], size: [22, 40], gravity: -0.04 });
    }
    st.screenShake(6, 300);
  },
  async verbrijzelen(st, e, a, b) {
    const purple = [0xc8a0ff, 0x8a6aff, 0xffffff];
    await projectile(st, a, b, 300, { colors: purple, size: 26, light: 0x8a6aff, trail: 2 });
    // Eerst zuigt alles naar binnen, dan knalt het uit elkaar.
    for (let i = 0; i < 6; i++) {
      const ang = Math.random() * Math.PI * 2;
      st.parts.emit({ x: b.x + Math.cos(ang) * 160, y: b.y + Math.sin(ang) * 160, n: 6, tex: st.tex.streak, colors: purple, speed: [5, 7], dir: ang + Math.PI, spread: 0.1, life: [220, 300], size: [18, 28], align: true });
      await wait(40);
    }
    await wait(120);
    void shock(st, b, 0xc8a0ff, 200, 600);
    void shock(st, b, 0xffffff, 140, 400);
    st.parts.emit({ x: b.x, y: b.y, n: 60, tex: st.tex.streak, colors: purple, speed: [4, 13], life: [300, 700], size: [20, 34], align: true, grow: 0.3 });
    st.parts.emit({ x: b.x, y: b.y, n: 24, tex: st.tex.dot, colors: [0x8a7a6a, 0x5a4a3a], speed: [2, 6], life: [500, 900], size: [5, 10], gravity: 0.12, blend: 'normal' });
    st.flashLight(b, 0xb08aff, 500, 700);
    st.screenShake(20, 600);
  },
  async heilige_vlam(st, e, a, b) {
    const beam = new Sprite(st.tex.streak);
    beam.anchor.set(1, 0.5);
    beam.rotation = Math.PI / 2;
    beam.blendMode = 'add';
    beam.tint = 0xfff2c0;
    beam.x = b.x;
    beam.y = b.y;
    st.fxLayer.addChild(beam);
    st.flashLight(b, 0xffe9a0, 380, 1000);
    await st.tween(900, k => {
      const grow = k < 0.2 ? k / 0.2 : 1;
      beam.scale.set(Math.max(0.01, 9 * grow), 2.4 * (1 - Math.max(0, k - 0.6) / 0.4));
      beam.alpha = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
      if (Math.random() < 0.6) st.parts.emit({ x: b.x, y: b.y - 260 * Math.random(), n: 2, tex: st.tex.dot, colors: HOLY, speed: [0.2, 1], dir: Math.PI / 2, spread: 0.6, life: [300, 600], size: [4, 9] });
    }, t => t);
    beam.destroy();
    if (e.targetIds?.length) sparks(st, b, HOLY, 30);
  },
  async leidende_schicht(st, e, a, b) {
    const g = new Graphics();
    g.blendMode = 'add';
    st.fxLayer.addChild(g);
    st.flashLight(a, 0xfff2c0, 300, 500);
    const end = e.hit ? b : { x: b.x + 50, y: b.y - 50 };
    await st.tween(600, k => {
      g.clear();
      const segs = 12;
      for (let w = 0; w < 2; w++) {
        g.moveTo(a.x, a.y);
        for (let i = 1; i <= segs; i++) {
          const t = i / segs;
          const jx = i === segs ? 0 : (Math.random() - 0.5) * 30;
          const jy = i === segs ? 0 : (Math.random() - 0.5) * 30;
          g.lineTo(a.x + (end.x - a.x) * t + jx, a.y + (end.y - a.y) * t + jy);
        }
        g.stroke({ width: w ? 3 : 10, color: w ? 0xffffff : 0xffd27a, alpha: 1 - k });
      }
    }, t => t);
    g.destroy();
    if (e.hit) {
      explode(st, b, HOLY, 0.9);
      const t = e.targetIds?.[0] ? st.tokens.get(e.targetIds[0]) : undefined;
      if (t) void shock(st, b, 0xffd27a, 70, 900);
    }
  },
  async helend_woord(st, e, a, b) {
    for (let i = 0; i < 12; i++) {
      st.parts.emit({ x: a.x, y: a.y, n: 3, tex: st.tex.dot, colors: HOLY, speed: [1, 3], life: [300, 600], size: [4, 8] });
      await wait(20);
    }
    await projectile(st, a, b, 450, { colors: [0xfff2a0, 0x9af07a], size: 30, arc: 60, light: 0xfff2a0, trail: 3 });
    void shock(st, b, 0x9af07a, 90, 600);
  },
  async zegen(st, e) {
    const rings: Sprite[] = [];
    for (const id of e.targetIds ?? []) {
      const t = st.tokens.get(id);
      if (!t) continue;
      const s = new Sprite(st.tex.rune);
      s.anchor.set(0.5);
      s.x = t.x;
      s.y = t.y;
      s.tint = 0xffe9a0;
      s.blendMode = 'add';
      st.fxLayer.addChild(s);
      rings.push(s);
      st.flashLight(t, 0xffe9a0, 260, 1300);
    }
    await st.tween(1300, k => {
      for (const s of rings) {
        s.rotation = k * 3;
        s.scale.set((0.35 + 0.15 * Math.sin(k * Math.PI)) * (k < 0.15 ? k / 0.15 : 1));
        s.alpha = k > 0.75 ? 1 - (k - 0.75) / 0.25 : 1;
        if (Math.random() < 0.3) st.parts.emit({ x: s.x, y: s.y, n: 1, tex: st.tex.dot, colors: HOLY, speed: [0.5, 1.5], dir: -Math.PI / 2, spread: 2, life: [400, 800], size: [3, 7], jitter: 60 });
      }
    }, t => t);
    for (const s of rings) s.destroy();
  },
  async tweede_adem(st, e, a) {
    void shock(st, a, 0x9af07a, 120, 700);
    st.parts.emit({ x: a.x, y: a.y + 20, n: 50, tex: st.tex.dot, colors: [0x9af07a, 0xffffff, 0xdfffd0], speed: [1, 3.5], dir: -Math.PI / 2, spread: 1.4, life: [500, 1000], size: [4, 9], gravity: -0.03, jitter: 30 });
    st.flashLight(a, 0x9af07a, 320, 900);
  },
  async golf(st, e, a) {
    void shock(st, a, 0xffd27a, 220, 600);
    void shock(st, a, 0xffffff, 140, 400);
    sparks(st, a, [0xffd27a, 0xfff2c0], 40);
    st.flashLight(a, 0xffd27a, 500, 700);
    st.screenShake(10, 300);
  },
  async water(st, e, a) {
    const cells = (e.area ?? []).map(c => st.cellPx(c));
    for (const c of cells) {
      void projectile(st, a, c, 320, { colors: [0x9ad8ff, 0xd8f0ff], size: 26, arc: 50, trail: 2 });
    }
    await wait(330);
    for (const c of cells) {
      st.parts.emit({ x: c.x, y: c.y, n: 16, tex: st.tex.dot, colors: [0x9ad8ff, 0xd8f0ff, 0xffffff], speed: [1.5, 4], life: [300, 600], size: [4, 9], gravity: 0.15 });
      st.parts.emit({ x: c.x, y: c.y, n: 6, tex: st.tex.smoke, colors: [0xffffff, 0xdde4ea], speed: [0.5, 1.5], dir: -Math.PI / 2, spread: 1, life: [800, 1500], size: [40, 70], grow: 2, alpha: 0.6, blend: 'normal' });
    }
  },
  async sprint(st, e, a) {
    st.parts.emit({ x: a.x, y: a.y + 20, n: 20, tex: st.tex.smoke, colors: [0x8a7050, 0xa08a6a], speed: [1, 3], life: [300, 700], size: [20, 34], grow: 1.6, alpha: 0.5, blend: 'normal' });
  },
  async schaduwstap(st, e, a) {
    st.parts.emit({ x: a.x, y: a.y, n: 30, tex: st.tex.smoke, colors: [0x1a1a2a, 0x2a2a3a], speed: [0.5, 2.5], life: [400, 900], size: [30, 50], grow: 1.6, alpha: 0.7, blend: 'normal' });
  },
  async mikken(st, e, a) {
    void shock(st, a, 0xfff2c0, 70, 500);
    st.flashLight(a, 0xfff2c0, 200, 700);
    sparks(st, a, [0xfff2c0, 0xffffff], 14);
  },
  async mistige_stap(st, e, a) {
    st.parts.emit({ x: a.x, y: a.y, n: 30, tex: st.tex.dot, colors: [0xd8e2ff, 0xffffff], speed: [0.5, 2], life: [400, 800], size: [4, 8] });
  },
};
