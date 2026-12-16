import { Container, Sprite, type Texture } from 'pixi.js';

export interface EmitOpts {
  x: number;
  y: number;
  n: number;
  tex: Texture;
  colors: number[];
  speed: [number, number];
  /** Richting in radialen; leeg = alle kanten */
  dir?: number;
  spread?: number;
  life: [number, number];
  size: [number, number];
  /** Eindgrootte als factor van begingrootte */
  grow?: number;
  gravity?: number;
  drag?: number;
  alpha?: number;
  blend?: 'add' | 'normal';
  /** Spreiding van het startpunt in px */
  jitter?: number;
  /** Draai mee met de bewegingsrichting (vonken) */
  align?: boolean;
  spin?: number;
  /** Uitrekken in bewegingsrichting */
  stretch?: number;
}

interface P {
  s: Sprite;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  grow: number;
  g: number;
  drag: number;
  a: number;
  align: boolean;
  spin: number;
  stretch: number;
}

/** Eenvoudig deeltjessysteem met hergebruik van sprites. */
export class Particles {
  readonly add = new Container();
  readonly normal = new Container();
  private live: P[] = [];
  private pool: Sprite[] = [];

  /** 1 = alles, 0.5 = de helft (casten). */
  zuinig = 1;

  emit(o: EmitOpts) {
    const n = this.zuinig >= 1 ? o.n : Math.floor(o.n * this.zuinig + Math.random());
    for (let i = 0; i < n; i++) {
      const s = this.pool.pop() ?? new Sprite();
      s.texture = o.tex;
      s.anchor.set(0.5);
      s.tint = o.colors[Math.floor(Math.random() * o.colors.length)];
      s.blendMode = o.blend === 'normal' ? 'normal' : 'add';
      const a = o.dir === undefined ? Math.random() * Math.PI * 2 : o.dir + (Math.random() - 0.5) * (o.spread ?? 0.5);
      const v = o.speed[0] + Math.random() * (o.speed[1] - o.speed[0]);
      const j = o.jitter ?? 0;
      s.x = o.x + (Math.random() - 0.5) * j;
      s.y = o.y + (Math.random() - 0.5) * j;
      const life = o.life[0] + Math.random() * (o.life[1] - o.life[0]);
      const size = o.size[0] + Math.random() * (o.size[1] - o.size[0]);
      s.rotation = Math.random() * Math.PI * 2;
      (o.blend === 'normal' ? this.normal : this.add).addChild(s);
      this.live.push({
        s, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life, max: life, size,
        grow: o.grow ?? 1, g: o.gravity ?? 0, drag: o.drag ?? 0.98, a: o.alpha ?? 1,
        align: !!o.align, spin: (Math.random() - 0.5) * (o.spin ?? 0), stretch: o.stretch ?? 1,
      });
    }
  }

  update(dtMs: number) {
    const dt = dtMs / 16.67;
    const keep: P[] = [];
    for (const p of this.live) {
      p.life -= dtMs;
      if (p.life <= 0) {
        p.s.removeFromParent();
        this.pool.push(p.s);
        continue;
      }
      const k = p.life / p.max;
      p.vy += p.g * dt;
      const d = Math.pow(p.drag, dt);
      p.vx *= d;
      p.vy *= d;
      p.s.x += p.vx * dt;
      p.s.y += p.vy * dt;
      const size = p.size * (p.grow + (1 - p.grow) * k);
      const sc = size / p.s.texture.width;
      if (p.align) {
        p.s.rotation = Math.atan2(p.vy, p.vx);
        const sp = Math.min(4, 1 + Math.hypot(p.vx, p.vy) * 0.25 * p.stretch);
        p.s.scale.set(sc * sp, sc);
      } else {
        p.s.rotation += p.spin * dt;
        p.s.scale.set(sc);
      }
      // Snel in, langzaam uit.
      p.s.alpha = p.a * Math.min(1, (1 - k) * 6) * k;
      keep.push(p);
    }
    this.live = keep;
  }

  get count() {
    return this.live.length;
  }
}
