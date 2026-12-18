import { TOKEN_TEX } from '@/lib/client/tokens';
import { Application, Assets, Container, Graphics, RenderTexture, Sprite, Text, Texture } from 'pixi.js';
import { content, getScene, getVaardigheid, type Scene } from '@embers/content';
import {
  areaFor,
  eventMs,
  key,
  pathTo,
  reachable,
  unkey,
  type Cell,
  type Corner,
  type GameEvent,
  type GameState,
  type Unit,
  doelenVoor,
} from '@embers/engine';
import type { CursorMsg, PublicState } from '@/lib/shared/net';
import { Particles } from './particles';
import { textures, type Tex } from './textures';
import { Die3D, weg as dobbelWeg } from './dice';
import { playVfx } from './vfx';

export const W = 1920;
export const H = 1080;

export const hex = (c: string) => parseInt(c.replace('#', ''), 16);
/** Diepere, vollere tint van een heldenkleur: het lijf van de dobbelsteen. */
const diep = (c: number) => (Math.round(((c >> 16) & 255) * 0.62) << 16) | (Math.round(((c >> 8) & 255) * 0.62) << 8) | Math.round((c & 255) * 0.62);
export const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
export const ease = {
  out: (t: number) => 1 - (1 - t) ** 3,
  inOut: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  back: (t: number) => 1 + 2.70158 * (t - 1) ** 3 + 1.70158 * (t - 1) ** 2,
};


export const CORNER_PT: Record<Corner, { x: number; y: number; flip: boolean }> = {
  linksonder: { x: 70, y: 1050, flip: false },
  rechtsonder: { x: 1850, y: 1050, flip: false },
  linksboven: { x: 70, y: 30, flip: true },
  rechtsboven: { x: 1850, y: 30, flip: true },
};

/** Tv: iedereen zit voor het scherm, dus elke worp komt van onderen, onder het eigen heldenvak.
 *  De vakken staan gecentreerd in hoekvolgorde, elk een kwart breed (zoals .tafel.tv .strook.onder). */
const TV_VOLGORDE: Corner[] = ['linksboven', 'rechtsboven', 'linksonder', 'rechtsonder'];
export function tvPunt(corner: Corner, bezet: Corner[]): { x: number; y: number; flip: boolean } {
  const rij = TV_VOLGORDE.filter(c => bezet.includes(c));
  const i = Math.max(0, rij.indexOf(corner));
  return { x: W / 2 + (i - (rij.length - 1) / 2) * (W / 4), y: H - 30, flip: false };
}

export class Token extends Container {
  unit: Unit;
  readonly body = new Container();
  readonly sprite: Sprite;
  readonly ring = new Graphics();
  readonly glow = new Graphics();
  readonly hpBar = new Graphics();
  readonly shadow = new Graphics();
  facing = 0;
  active = false;
  shake = 0;
  flash = 0;
  flashColor = 0xff3a2a;
  bob = Math.random() * 10;
  constructor(unit: Unit, tex: Texture | null, cell: number) {
    super();
    this.unit = unit;
    const r = cell * 0.46;
    this.shadow.ellipse(4, 8, r * 1.05, r * 0.95).fill({ color: 0x000000, alpha: 0.38 });
    const isHero = unit.side === 'held';
    const ringColor = isHero ? hex(unit.color) : unit.side === 'npc' ? 0xd9b46a : 0x9a2a20;
    this.ring.circle(0, 0, r).fill({ color: 0x1b120b, alpha: 0.55 }).stroke({ width: 4, color: ringColor, alpha: 0.95 });
    this.glow.circle(0, 0, r + 8).stroke({ width: 7, color: 0xffd27a, alpha: 0.9 });
    this.glow.alpha = 0;
    this.sprite = new Sprite(tex ?? Texture.WHITE);
    this.sprite.anchor.set(0.5);
    const size = cell * (isHero ? 1.55 : unit.defId === 'kleerkast' ? 1.65 : 1.45);
    this.sprite.width = this.sprite.height = size;
    if (!tex) {
      this.sprite.tint = ringColor;
      this.sprite.width = this.sprite.height = r * 1.4;
    }
    this.body.addChild(this.sprite);
    this.addChild(this.shadow, this.glow, this.ring, this.body, this.hpBar);
    // Nog geen eigen figuur (bondgenoot zoals Greta): een schijf in haar kleur met haar letter.
    if (!tex) {
      this.sprite.visible = false;
      this.ring.circle(0, 0, r * 0.8).fill({ color: hex(unit.color), alpha: 0.95 });
      const l = new Text({ text: unit.letter, style: { fontFamily: 'Alegreya, serif', fontWeight: '800', fontSize: Math.round(r * 1.1), fill: 0x1b120b } });
      l.anchor.set(0.5);
      this.addChild(l);
    }
    // Nummer bij vijanden, gelijk aan de lijst op de telefoon.
    const nr = unit.side === 'vijand' ? /(\d+)$/.exec(unit.short)?.[1] : undefined;
    // The Fox krijgt een duidelijk F-teken: niet raken met vuur!
    const vos = unit.id === 'devos';
    if (nr || vos) {
      const bw = vos ? 40 : 52;
      const badge = new Graphics().roundRect(r * 0.78 - bw / 2, -r * 0.78 - 16, bw, 32, 16).fill({ color: vos ? 0xf3e4c4 : 0x1b120b }).stroke({ width: 3, color: vos ? 0x8a3214 : 0xffd27a });
      const t = new Text({ text: vos ? 'F' : `${unit.letter}${nr}`, style: { fontFamily: 'Alegreya Sans, system-ui', fontWeight: '800', fontSize: vos ? 24 : 23, fill: vos ? 0x8a3214 : 0xffd27a } });
      t.anchor.set(0.5);
      t.x = r * 0.78;
      t.y = -r * 0.78;
      this.addChild(badge, t);
    }
    this.facing = isHero ? 0 : Math.PI;
    this.body.rotation = this.facing;
    this.drawHp();
  }
  drawHp() {
    const u = this.unit;
    this.hpBar.clear();
    if (u.side === 'held' || u.dead || u.helpt) return;
    const w = 64;
    const y = 30;
    this.hpBar.roundRect(-w / 2 - 2, y - 2, w + 4, 15, 6).fill({ color: 0x1b0d05, alpha: 0.9 });
    this.hpBar.roundRect(-w / 2, y, (w * Math.max(0, u.hp)) / u.maxHp, 11, 4).fill({ color: u.side === 'npc' ? 0xe8c56a : 0xe0523a });
  }
  faceTo(angle: number) {
    // Tokens kijken naar boven (rotatie 0 = noord).
    this.facing = angle + Math.PI / 2;
  }
  tick(dt: number, t: number) {
    let d = this.facing - this.body.rotation;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    this.body.rotation += d * Math.min(1, dt * 0.012);
    const breathe = this.unit.down ? 0 : Math.sin(t * 0.0022 + this.bob) * 0.018;
    this.body.scale.set(1 + breathe);
    this.glow.alpha = this.active ? 0.95 : Math.max(0, this.glow.alpha - dt * 0.004);
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt);
      const k = this.shake / 400;
      this.body.x = (Math.random() - 0.5) * 16 * k;
      this.body.y = (Math.random() - 0.5) * 16 * k;
    } else {
      this.body.x = this.body.y = 0;
    }
    if (this.flash > 0) {
      this.flash = Math.max(0, this.flash - dt);
      this.sprite.tint = this.flash > 0 ? this.flashColor : 0xffffff;
    } else if (this.unit.down) {
      this.sprite.tint = 0x6a6a6a;
    } else {
      this.sprite.tint = 0xffffff;
    }
  }
}

interface FireCell {
  c: Cell;
  t: number;
}

/**
 * Het beamerbeeld: kaart, licht, tokens, vuur, dobbelstenen en effecten.
 * Speelt gebeurtenissen af in dezelfde volgorde en ongeveer dezelfde tijd als de server rekent.
 */
type Vak = { x0: number; x1: number; y0: number; y1: number };
const inVak = (p: { x: number; y: number }, o: Vak) => p.x > o.x0 && p.x < o.x1 && p.y > o.y0 && p.y < o.y1;
/**
 * Zet een punt op de dichtstbijzijnde rand van een vak, maar nooit buiten het veld.
 * Geeft terug langs welke as het punt is verschoven (voor het terugkaatsen).
 */
function duwUit(p: { x: number; y: number }, o: Vak, veld: Vak): 'x' | 'y' | null {
  const keuzes: { as: 'x' | 'y'; naar: number; ver: number }[] = [];
  if (o.x0 >= veld.x0) keuzes.push({ as: 'x', naar: o.x0, ver: p.x - o.x0 });
  if (o.x1 <= veld.x1) keuzes.push({ as: 'x', naar: o.x1, ver: o.x1 - p.x });
  if (o.y0 >= veld.y0) keuzes.push({ as: 'y', naar: o.y0, ver: p.y - o.y0 });
  if (o.y1 <= veld.y1) keuzes.push({ as: 'y', naar: o.y1, ver: o.y1 - p.y });
  const beste = keuzes.sort((a, b) => a.ver - b.ver)[0];
  if (!beste) return null;
  p[beste.as] = beste.naar;
  return beste.as;
}

export class Stage {
  app = new Application();
  world = new Container();
  mapLayer = new Container();
  markLayer = new Container();
  /** Omlijning van brandende vakken, zodat je ze los ziet van het haardvuur */
  private fireMarks = new Graphics();
  tokenLayer = new Container();
  fxLayer = new Container();
  lightLayer = new Container();
  topLayer = new Container();
  diceLayer = new Container();
  textLayer = new Container();
  parts = new Particles();
  topParts = new Particles();
  tex!: Tex;
  scene!: Scene;
  cw = 64;
  ch = 64;
  tokens = new Map<string, Token>();
  tokenTex = new Map<string, Texture>();
  state: PublicState | null = null;
  fire = new Map<string, FireCell>();
  private lightRT!: RenderTexture;
  private lightSprite!: Sprite;
  private sceneLights: { sprite: Sprite; base: number; flicker: number; phase: number }[] = [];
  private fireLights = new Map<string, Sprite>();
  flashes: { sprite: Sprite; life: number; max: number }[] = [];
  private queue: GameEvent[] = [];
  private playing = false;
  private shakeT = 0;
  private shakeAmp = 0;
  private cursorG = new Graphics();
  private reachG = new Graphics();
  private cursorKey = '';
  private time = 0;
  onIdle?: () => void;
  onEvent?: (e: GameEvent) => void;
  /** Tot welke verteltekst (seq) de gastheer heeft doorgeklikt. Verteltekst wacht daarop. */
  leesTot?: () => number;
  destroyed = false;

  async init(el: HTMLElement, sceneId: string) {
    // Doorzichtig doek: in het verhaal ligt het boven het scènebeeld en zie je alleen de dobbelstenen.
    await this.app.init({ resizeTo: el, backgroundAlpha: 0, antialias: true, autoDensity: true, resolution: Math.min(window.devicePixelRatio || 1, 2) });
    if (this.destroyed) return;
    el.appendChild(this.app.canvas);
    this.tex = textures();
    this.scene = getScene(sceneId);
    this.cw = W / this.scene.kaart.kolommen;
    this.ch = H / this.scene.kaart.rijen;

    const mapTex = await Assets.load<Texture>(this.scene.kaart.beeld);
    const urls = [...new Set(Object.values(TOKEN_TEX))];
    const loaded = await Promise.all(urls.map(u => Assets.load<Texture>(u).catch(() => null)));
    for (const [id, url] of Object.entries(TOKEN_TEX)) {
      const t = loaded[urls.indexOf(url)];
      if (t) this.tokenTex.set(id, t);
    }
    const map = new Sprite(mapTex);
    map.width = W;
    map.height = H;
    this.mapLayer.addChild(map);

    // Licht: een donkere laag die vermenigvuldigt, met lichtbronnen erin.
    this.lightRT = RenderTexture.create({ width: W / 2, height: H / 2 });
    this.lightSprite = new Sprite(this.lightRT);
    this.lightSprite.scale.set(2);
    this.lightSprite.blendMode = 'multiply';
    for (const l of this.scene.kaart.lichten) {
      const s = new Sprite(this.tex.light);
      s.anchor.set(0.5);
      const p = this.cellPx({ x: l.cel[0], y: l.cel[1] });
      s.x = p.x / 2;
      s.y = p.y / 2;
      s.tint = hex(l.kleur);
      s.blendMode = 'add';
      const base = (l.straal * this.cw * 2) / 2 / 256 * 1.2;
      s.scale.set(base);
      this.lightLayer.addChild(s);
      this.sceneLights.push({ sprite: s, base, flicker: l.flakker, phase: Math.random() * 100 });
    }

    this.markLayer.addChild(this.fireMarks);
    this.world.addChild(this.mapLayer, this.reachG, this.markLayer, this.parts.normal, this.tokenLayer, this.fxLayer, this.parts.add, this.lightSprite, this.topParts.add, this.topLayer, this.cursorG, this.diceLayer, this.textLayer);
    this.app.stage.addChild(this.world);
    this.layout();
    this.app.renderer.on('resize', () => this.layout());
    // De stroken verschijnen pas na de lobby: dan krimpt het vlak zonder dat het venster verandert.
    this.ro = new ResizeObserver(() => this.app.resize());
    this.ro.observe(el);
    this.app.ticker.add(t => this.tick(t.deltaMS));
  }

  private ro: ResizeObserver | null = null;

  destroy() {
    this.ro?.disconnect();
    this.destroyed = true;
    try {
      dobbelWeg(this.app.canvas);
    } catch {
      /* nooit gemaakt */
    }
    try {
      this.app.destroy(true, { children: true });
    } catch {
      /* al weg */
    }
  }

  private verhaal = false;
  /** Verhaal: geen kaart, licht of tokens; alleen stenen, uitslag en vonken boven het scènebeeld. */
  setVerhaal(aan: boolean) {
    if (aan === this.verhaal || this.destroyed) return;
    this.verhaal = aan;
    for (const c of [this.mapLayer, this.reachG, this.markLayer, this.tokenLayer, this.fxLayer, this.lightSprite, this.topLayer, this.cursorG]) c.visible = !aan;
  }

  private casten = false;
  /** Casten naar Chromecast: resolutie 1, 30 fps en de helft van de deeltjes. Zo blijft de stream vloeiend. */
  setCasten(aan: boolean) {
    if (aan === this.casten || this.destroyed) return;
    this.casten = aan;
    this.parts.zuinig = this.topParts.zuinig = aan ? 0.5 : 1;
    this.app.ticker.maxFPS = aan ? 30 : 0;
    const res = aan ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    this.app.renderer.resize(this.app.screen.width, this.app.screen.height, res);
    if (aan) this.app.canvas.dataset.casten = '1';
    else delete this.app.canvas.dataset.casten;
    this.layout();
  }

  layout() {
    const sw = this.app.screen.width;
    const sh = this.app.screen.height;
    const k = Math.min(sw / W, sh / H);
    this.world.scale.set(k);
    this.world.x = (sw - W * k) / 2;
    this.world.y = (sh - H * k) / 2;
  }

  cellPx(c: Cell) {
    return { x: (c.x + 0.5) * this.cw, y: (c.y + 0.5) * this.ch };
  }

  // ------------------------------------------------------------ elke frame

  private tick(dt: number) {
    this.time += dt;
    const t = this.time;
    this.parts.update(dt);
    this.topParts.update(dt);
    for (const tk of this.tokens.values()) tk.tick(dt, t);
    // Haard en kaarsen flakkeren.
    for (const l of this.sceneLights) {
      const f = 1 + (Math.sin(t * 0.011 + l.phase) * 0.5 + Math.sin(t * 0.031 + l.phase * 2) * 0.3 + (Math.random() - 0.5) * 0.4) * l.flicker;
      l.sprite.scale.set(l.base * f);
      l.sprite.alpha = Math.min(1, 0.85 * f);
    }
    for (const [k, s] of this.fireLights) {
      const ph = (this.fire.get(k)?.t ?? 0) + t;
      s.alpha = 0.75 + Math.sin(ph * 0.02) * 0.15 + (Math.random() - 0.5) * 0.15;
    }
    this.flashes = this.flashes.filter(f => {
      f.life -= dt;
      f.sprite.alpha = Math.max(0, f.life / f.max);
      if (f.life <= 0) {
        f.sprite.removeFromParent();
        return false;
      }
      return true;
    });
    // Sintels uit de haard en vlammen op brandende vakken.
    const hearth = this.scene.kaart.lichten[0];
    if (hearth && !this.verhaal && Math.random() < dt * 0.02) {
      const p = this.cellPx({ x: hearth.cel[0], y: hearth.cel[1] });
      this.parts.emit({ x: p.x, y: p.y + 10, n: 1, tex: this.tex.dot, colors: [0xffd27a, 0xff9a3a, 0xffefc0], speed: [0.4, 1.4], dir: -Math.PI / 2, spread: 1.6, life: [900, 2200], size: [4, 9], grow: 0.2, gravity: -0.008, drag: 0.99, jitter: 70 });
    }
    for (const f of this.fire.values()) {
      if (Math.random() < dt * 0.03) {
        const p = this.cellPx(f.c);
        this.parts.emit({ x: p.x, y: p.y + 14, n: 1, tex: this.tex.flame, colors: [0xffb040, 0xff6a20, 0xffe08a], speed: [0.6, 1.3], dir: -Math.PI / 2, spread: 0.5, life: [400, 800], size: [26, 46], grow: 0.3, gravity: -0.02, drag: 0.97, jitter: 40 });
      }
      if (Math.random() < dt * 0.006) {
        const p = this.cellPx(f.c);
        this.parts.emit({ x: p.x, y: p.y - 10, n: 1, tex: this.tex.smoke, colors: [0x2a2420, 0x3a332c], speed: [0.3, 0.7], dir: -Math.PI / 2 - 0.3, spread: 0.6, life: [1800, 3000], size: [60, 90], grow: 2.2, drag: 0.995, alpha: 0.5, blend: 'normal', jitter: 30 });
      }
      if (Math.random() < dt * 0.01) {
        const p = this.cellPx(f.c);
        this.topParts.emit({ x: p.x, y: p.y, n: 1, tex: this.tex.dot, colors: [0xffd27a, 0xffa040], speed: [0.8, 2], dir: -Math.PI / 2, spread: 1.2, life: [600, 1400], size: [3, 6], grow: 0.2, gravity: -0.01, jitter: 50 });
      }
    }
    // Schermschud
    if (this.shakeT > 0) {
      this.shakeT = Math.max(0, this.shakeT - dt);
      const a = this.shakeAmp * (this.shakeT / 500);
      this.world.pivot.set((Math.random() - 0.5) * a, (Math.random() - 0.5) * a);
    } else this.world.pivot.set(0, 0);

    // Lichtkaart opbouwen: warm halfdonker plus alle lichtbronnen.
    this.app.renderer.render({ container: this.lightLayer, target: this.lightRT, clear: true, clearColor: [0.6, 0.52, 0.45, 1] });
  }

  screenShake(amp: number, ms = 500) {
    this.shakeAmp = Math.max(this.shakeAmp * (this.shakeT > 0 ? 1 : 0), amp);
    this.shakeT = Math.max(this.shakeT, ms);
  }

  /** Tijdelijk licht, bv. bij een vuurschicht of een treffer. */
  flashLight(p: { x: number; y: number }, color: number, radius: number, ms: number) {
    const s = new Sprite(this.tex.light);
    s.anchor.set(0.5);
    s.x = p.x / 2;
    s.y = p.y / 2;
    s.tint = color;
    s.blendMode = 'add';
    s.scale.set(radius / 256);
    this.lightLayer.addChild(s);
    this.flashes.push({ sprite: s, life: ms, max: ms });
    return s;
  }

  // ------------------------------------------------------------ stand

  /** Zet alles direct op de stand van de server (als er niets meer afspeelt). */
  sync(state: PublicState) {
    this.state = state;
    if (this.playing) {
      // Begint een gevecht terwijl er nog tekst loopt, dan staan de figuren er meteen. Anders blijft de kaart leeg tot de tekst klaar is.
      if (this.tokens.size === 0) for (const u of state.units) {
        if (u.dead) continue;
        const tk = new Token(u, this.tokenTex.get(u.defId) ?? null, this.cw);
        const p = this.cellPx(u);
        tk.x = p.x;
        tk.y = p.y;
        tk.drawHp();
        this.tokens.set(u.id, tk);
        this.tokenLayer.addChild(tk);
      }
      return;
    }
    const seen = new Set<string>();
    for (const u of state.units) {
      if (u.dead) continue;
      seen.add(u.id);
      let tk = this.tokens.get(u.id);
      if (!tk) {
        tk = new Token(u, this.tokenTex.get(u.defId) ?? null, this.cw);
        this.tokens.set(u.id, tk);
        this.tokenLayer.addChild(tk);
      }
      tk.unit = u;
      const p = this.cellPx(u);
      tk.x = p.x;
      tk.y = p.y;
      tk.active = state.activeHeroId === u.id;
      tk.drawHp();
    }
    for (const [id, tk] of this.tokens) {
      if (!seen.has(id)) {
        tk.destroy({ children: true });
        this.tokens.delete(id);
      }
    }
    this.syncFire(state.fire.map(unkey));
  }

  syncFire(cells: Cell[]) {
    const want = new Set(cells.map(key));
    for (const k of [...this.fire.keys()]) if (!want.has(k)) this.removeFire(unkey(k));
    for (const c of cells) if (!this.fire.has(key(c))) this.addFire(c);
  }

  addFire(c: Cell) {
    const k = key(c);
    if (this.fire.has(k)) return;
    this.fire.set(k, { c, t: Math.random() * 1000 });
    const p = this.cellPx(c);
    const s = new Sprite(this.tex.light);
    s.anchor.set(0.5);
    s.x = p.x / 2;
    s.y = p.y / 2;
    s.tint = 0xff8a2a;
    s.blendMode = 'add';
    s.scale.set((this.cw * 3.2) / 2 / 256);
    this.lightLayer.addChild(s);
    this.fireLights.set(k, s);
    this.drawFireMarks();
    this.parts.emit({ x: p.x, y: p.y, n: 14, tex: this.tex.flame, colors: [0xffd27a, 0xff8a2a, 0xff5020], speed: [1, 3], dir: -Math.PI / 2, spread: 1.4, life: [300, 700], size: [24, 44], grow: 0.4, gravity: -0.03 });
  }

  private drawFireMarks() {
    const g = this.fireMarks;
    g.clear();
    for (const f of this.fire.values()) {
      const x = f.c.x * this.cw, y = f.c.y * this.ch;
      g.rect(x + 3, y + 3, this.cw - 6, this.ch - 6).stroke({ width: 4, color: 0x1b0d05, alpha: 0.8 });
      g.rect(x + 3, y + 3, this.cw - 6, this.ch - 6).stroke({ width: 2.5, color: 0xffb040, alpha: 0.95 });
    }
  }

  removeFire(c: Cell) {
    const k = key(c);
    this.fire.delete(k);
    this.fireLights.get(k)?.removeFromParent();
    this.fireLights.delete(k);
    this.drawFireMarks();
    const p = this.cellPx(c);
    this.parts.emit({ x: p.x, y: p.y, n: 10, tex: this.tex.smoke, colors: [0xdde4ea, 0xbfc8d0], speed: [0.4, 1.4], dir: -Math.PI / 2, spread: 1.2, life: [900, 1700], size: [40, 70], grow: 2, alpha: 0.6, blend: 'normal' });
  }

  // ------------------------------------------------------------ gebeurtenissen

  play(events: GameEvent[], state: PublicState) {
    this.state = state;
    this.queue.push(...events);
    if (!this.playing) void this.run();
  }

  get busy() {
    return this.playing;
  }

  /** Heeft de gastheer deze vertelregel al weggetikt? Zonder leesstand (oude tafel) weten we het niet. */
  private isGelezen(seq: number) {
    const tot = this.leesTot?.();
    return tot !== undefined && Number.isFinite(tot) && tot >= seq;
  }

  /**
   * Een vertelregel houdt het veld vast zolang hij uittypt, maar nooit langer dan de gastheer leest.
   * Is de regel weggetikt (snel doorgetikt of "Sla alle over"), dan gaat het veld meteen door.
   * Eerst liep het scherm elke overgeslagen regel nog onzichtbaar af en kwam de volgende worp seconden te laat.
   */
  private async totGelezen(seq: number, ms: number) {
    const t0 = performance.now();
    while (!this.destroyed && performance.now() - t0 < ms && !this.isGelezen(seq)) await wait(60);
  }

  private nu: GameEvent | null = null;
  /** Rolt er nog een proefworp uit het verhaal, of staat die klaar in de rij. */
  get proefLoopt() {
    const proef = (e: GameEvent | null) => e?.t === 'roll' && e.kind === 'proef';
    return this.playing && (proef(this.nu) || this.queue.some(proef));
  }

  private losseWorpen: Promise<void>[] = [];

  private async run() {
    this.playing = true;
    while (this.queue.length && !this.destroyed) {
      const e = this.queue.shift()!;
      // Eerst de losse worpen laten uitrollen, zodat geluid en meldingen de uitslag niet verklappen.
      const los = e.t === 'roll' && e.kind === 'initiatief';
      if (!los && this.losseWorpen.length) await Promise.all(this.losseWorpen.splice(0));
      this.nu = e;
      this.onEvent?.(e);
      const ms = eventMs(e);
      // Bij een lange achterstand versnellen we, zodat de beamer de telefoons bijhoudt.
      const speed = this.queue.length > 40 ? 0.35 : 1;
      // Initiative gooit iedereen tegelijk: die stenen rollen naast elkaar, niet na elkaar.
      if (los) {
        void this.handle(e, ms).catch(err => { if (!this.destroyed) console.error('animatie', e, err); });
        this.losseWorpen.push(wait(ms));
        await wait(120);
        continue;
      }
      try {
        const anim = e.t === 'narrate' ? this.totGelezen(e.seq, ms * speed) : this.handle(e, ms * speed);
        await Promise.race([anim, wait(ms * speed + 1500)]);
        // Altijd minstens de geplande tijd, zodat telefoons en beamer gelijk lopen.
      } catch (err) {
        // Is het veld intussen afgebroken (ander gevecht), dan is een afgekapte animatie geen fout.
        if (!this.destroyed) console.error('animatie', e, err);
      }
      this.nu = null;
      // Verteltekst blijft staan tot de gastheer op "Verder" tikt.
      while (e.t === 'narrate' && !this.destroyed && (this.leesTot?.() ?? Infinity) < e.seq) await wait(120);
    }
    if (this.losseWorpen.length) await Promise.all(this.losseWorpen.splice(0));
    this.playing = false;
    if (this.state && !this.destroyed) this.sync(this.state);
    this.onIdle?.();
  }

  unitById(id: string): Unit | undefined {
    return this.tokens.get(id)?.unit ?? this.state?.units.find(u => u.id === id);
  }

  private async handle(e: GameEvent, ms: number) {
    switch (e.t) {
      case 'narrate':
      case 'toast':
      case 'volgorde':
        return wait(ms);
      case 'phase':
        for (const tk of this.tokens.values()) tk.active = false;
        return wait(ms);
      case 'turn': {
        for (const tk of this.tokens.values()) tk.active = tk.unit.id === e.unitId;
        const tk = this.tokens.get(e.unitId);
        if (tk) this.parts.emit({ x: tk.x, y: tk.y, n: 24, tex: this.tex.dot, colors: [0xffd27a, 0xfff2c0], speed: [1.5, 3.5], life: [400, 800], size: [4, 8], grow: 0.2 });
        return wait(ms);
      }
      case 'move':
        return this.animMove(e.unitId, e.path, ms, !!e.teleport);
      case 'kreet':
        return this.animKreet(e.unitId, e.tekst, ms);
      case 'roll':
        return this.animRoll(e, ms);
      case 'vfx':
        return playVfx(this, e, ms);
      case 'damage':
        return this.animDamage(e.unitId, e.amount, e.hp, !!e.crit, ms);
      case 'heal':
        return this.animHeal(e.unitId, e.amount, e.hp, ms);
      case 'down': {
        const tk = this.tokens.get(e.unitId);
        if (tk) {
          tk.unit = { ...tk.unit, down: true, hp: 0 };
          tk.active = false;
          this.parts.emit({ x: tk.x, y: tk.y, n: 40, tex: this.tex.smoke, colors: [0x5a5048, 0x3a332c], speed: [0.5, 2], life: [700, 1300], size: [30, 60], grow: 1.8, alpha: 0.7, blend: 'normal' });
          this.floatText(tk.x, tk.y - 50, 'Unconscious!', 0xc9c0b0, 44);
          this.screenShake(10, 400);
        }
        return wait(ms);
      }
      case 'revive': {
        const tk = this.tokens.get(e.unitId);
        if (tk) {
          tk.unit = { ...tk.unit, down: false };
          this.parts.emit({ x: tk.x, y: tk.y + 20, n: 60, tex: this.tex.dot, colors: [0xffe9a0, 0xffffff, 0x9af07a], speed: [1, 4], dir: -Math.PI / 2, spread: 1.2, life: [600, 1200], size: [4, 10], gravity: -0.02 });
          this.floatText(tk.x, tk.y - 50, 'Weer op!', 0xbff59a, 44);
        }
        return wait(ms);
      }
      case 'death':
        return this.animDeath(e.unitId, ms);
      case 'fire':
        for (const c of e.remove) this.removeFire(c);
        for (const c of e.add) this.addFire(c);
        return wait(ms);
      case 'spawn': {
        const u = this.state?.units.find(x => x.id === e.unitId);
        if (!u) return wait(ms);
        this.tokens.get(u.id)?.destroy({ children: true });
        const tk = new Token(u, this.tokenTex.get(u.defId) ?? null, this.cw);
        const p = this.cellPx(u);
        tk.x = p.x;
        tk.y = p.y;
        tk.alpha = 0;
        this.tokens.set(u.id, tk);
        this.tokenLayer.addChild(tk);
        this.parts.emit({ x: p.x, y: p.y, n: 50, tex: this.tex.smoke, colors: [0x2a2420, 0x4a3a2c], speed: [1, 3], life: [600, 1200], size: [40, 70], grow: 1.6, alpha: 0.8, blend: 'normal' });
        await this.tween(500, k => (tk.alpha = k));
        return wait(ms - 500);
      }
      case 'condition': {
        for (const id of e.unitIds) {
          const tk = this.tokens.get(id);
          if (tk) this.floatText(tk.x, tk.y - 48, e.naam === 'gezegend' ? 'Blessed' : e.naam, 0xffe9a0, 30);
        }
        return wait(ms);
      }
      case 'end': {
        const won = e.result === 'gewonnen';
        for (let i = 0; i < 8; i++) {
          setTimeout(() => {
            const x = 300 + Math.random() * 1320;
            const y = 200 + Math.random() * 600;
            this.topParts.emit({ x, y, n: 60, tex: this.tex.dot, colors: won ? [0xffd27a, 0xfff2c0, 0xff9a3a] : [0x8a7a6a, 0x5a4a3a], speed: [2, 7], life: [700, 1400], size: [4, 10], gravity: 0.05, grow: 0.3 });
          }, i * 160);
        }
        return wait(ms);
      }
    }
  }

  tween(ms: number, f: (k: number) => void, easing: (t: number) => number = ease.inOut): Promise<void> {
    return new Promise(res => {
      const t0 = performance.now();
      const step = () => {
        if (this.destroyed) return res();
        const k = Math.min(1, (performance.now() - t0) / ms);
        f(easing(k));
        if (k < 1) requestAnimationFrame(step);
        else res();
      };
      requestAnimationFrame(step);
    });
  }

  private async animMove(id: string, path: Cell[], ms: number, teleport: boolean) {
    const tk = this.tokens.get(id);
    if (!tk || path.length < 2) return wait(ms);
    const end = path[path.length - 1];
    if (teleport) {
      const a = this.cellPx(path[0]);
      const b = this.cellPx(end);
      this.parts.emit({ x: a.x, y: a.y, n: 50, tex: this.tex.smoke, colors: [0xd8e2ff, 0xaab8e0], speed: [0.5, 2], life: [500, 1000], size: [30, 60], grow: 1.6, alpha: 0.8 });
      await this.tween(300, k => (tk.alpha = 1 - k));
      tk.x = b.x;
      tk.y = b.y;
      this.parts.emit({ x: b.x, y: b.y, n: 50, tex: this.tex.smoke, colors: [0xd8e2ff, 0xaab8e0], speed: [0.5, 2], life: [500, 1000], size: [30, 60], grow: 1.6, alpha: 0.8 });
      await this.tween(300, k => (tk.alpha = k));
      tk.unit = { ...tk.unit, x: end.x, y: end.y };
      return;
    }
    const pts = path.map(c => this.cellPx(c));
    const per = (ms - 150) / (pts.length - 1);
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      tk.faceTo(Math.atan2(b.y - a.y, b.x - a.x));
      await this.tween(per, k => {
        tk.x = a.x + (b.x - a.x) * k;
        tk.y = a.y + (b.y - a.y) * k - Math.sin(k * Math.PI) * 6;
      }, t => t);
      if (Math.random() < 0.5) this.parts.emit({ x: b.x, y: b.y + 20, n: 3, tex: this.tex.smoke, colors: [0x8a7050], speed: [0.2, 0.6], life: [300, 600], size: [14, 24], grow: 1.5, alpha: 0.4, blend: 'normal' });
    }
    tk.unit = { ...tk.unit, x: end.x, y: end.y };
  }

  /** Tekstballon boven een figuur: perkament met de kreet, blijft staan zolang de leestijd duurt. */
  private async animKreet(id: string, tekst: string, ms: number) {
    const tk = this.tokens.get(id);
    if (!tk) return wait(ms);
    const txt = new Text({
      text: tekst,
      style: { fontFamily: 'Alegreya, Georgia, serif', fontWeight: '700', fontStyle: 'italic', fontSize: 30, fill: 0x2a1a0e, align: 'center', wordWrap: true, wordWrapWidth: 420, lineHeight: 36 },
    });
    txt.anchor.set(0.5);
    const bw = txt.width + 44, bh = txt.height + 28;
    const ballon = new Container();
    // Binnen beeld houden; staat het figuur bovenaan, dan komt de ballon eronder.
    const onder = tk.y - 70 - bh < 110;
    const cx = Math.max(bw / 2 + 16, Math.min(W - bw / 2 - 16, tk.x));
    const cy = onder ? tk.y + 70 + bh / 2 : tk.y - 70 - bh / 2;
    const g = new Graphics();
    const px = Math.max(-bw / 2 + 24, Math.min(bw / 2 - 24, tk.x - cx));
    g.roundRect(-bw / 2, -bh / 2, bw, bh, 16).fill({ color: 0xf3e4c4 }).stroke({ width: 3, color: 0x5a1e0c });
    if (onder) g.poly([px - 12, -bh / 2 + 2, px + 12, -bh / 2 + 2, px, -bh / 2 - 16]).fill({ color: 0xf3e4c4 }).stroke({ width: 3, color: 0x5a1e0c });
    else g.poly([px - 12, bh / 2 - 2, px + 12, bh / 2 - 2, px, bh / 2 + 16]).fill({ color: 0xf3e4c4 }).stroke({ width: 3, color: 0x5a1e0c });
    g.roundRect(-bw / 2 + 3, -bh / 2 + 3, bw - 6, bh - 6, 13).fill({ color: 0xf3e4c4 });
    ballon.addChild(g, txt);
    ballon.x = cx;
    ballon.y = cy;
    this.textLayer.addChild(ballon);
    tk.shake = 250;
    await this.tween(ms, k => {
      const pop = k < 0.12 ? ease.back(k / 0.12) : 1;
      ballon.scale.set(pop);
      ballon.alpha = k > 0.85 ? 1 - (k - 0.85) / 0.15 : 1;
    }, t => t);
    ballon.destroy({ children: true });
  }

  floatText(x: number, y: number, text: string, color: number, size = 40, crit = false) {
    const t = new Text({
      text,
      style: { fontFamily: 'Alegreya, Georgia, serif', fontWeight: '800', fontSize: size, fill: color, stroke: { color: 0x1b0d05, width: Math.max(5, size / 7) }, align: 'center' },
    });
    t.anchor.set(0.5);
    t.x = x;
    t.y = y;
    this.textLayer.addChild(t);
    const dur = crit ? 1500 : 1100;
    void this.tween(dur, k => {
      t.y = y - k * 50;
      const pop = k < 0.15 ? ease.back(k / 0.15) : 1;
      t.scale.set((crit ? 1.4 : 1) * pop);
      t.alpha = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
    }, t2 => t2).then(() => t.destroy());
  }

  private async animDamage(id: string, amount: number, hp: number, crit: boolean, ms: number) {
    const tk = this.tokens.get(id);
    if (!tk) return wait(ms);
    tk.unit = { ...tk.unit, hp };
    tk.drawHp();
    tk.shake = crit ? 600 : 400;
    tk.flash = 260;
    tk.flashColor = 0xff4030;
    this.parts.emit({ x: tk.x, y: tk.y, n: crit ? 50 : 26, tex: this.tex.streak, colors: [0xffffff, 0xffd27a, 0xff6040], speed: [3, crit ? 10 : 7], life: [200, 450], size: [18, 30], align: true, stretch: 1.4, grow: 0.3 });
    this.parts.emit({ x: tk.x, y: tk.y, n: 12, tex: this.tex.dot, colors: [0x8a1010, 0xb02020], speed: [1, 3], life: [300, 600], size: [5, 9], gravity: 0.15, blend: 'normal' });
    this.floatText(tk.x, tk.y - 40, `-${amount}`, crit ? 0xffd27a : 0xff6a4a, crit ? 58 : 46, crit);
    if (crit) this.screenShake(18, 600);
    else if (amount >= 8) this.screenShake(7, 300);
    return wait(ms);
  }

  private async animHeal(id: string, amount: number, hp: number, ms: number) {
    const tk = this.tokens.get(id);
    if (!tk) return wait(ms);
    tk.unit = { ...tk.unit, hp };
    tk.flash = 300;
    tk.flashColor = 0xb8ffb0;
    this.parts.emit({ x: tk.x, y: tk.y + 20, n: 40, tex: this.tex.dot, colors: [0x9af07a, 0xfff2a0, 0xffffff], speed: [0.5, 2], dir: -Math.PI / 2, spread: 1.8, life: [600, 1100], size: [4, 9], gravity: -0.03, jitter: 40 });
    this.flashLight(tk, 0x9af07a, 260, 700);
    this.floatText(tk.x, tk.y - 40, `+${amount}`, 0x9af07a, 46);
    return wait(ms);
  }

  private async animDeath(id: string, ms: number) {
    const tk = this.tokens.get(id);
    if (!tk) return wait(ms);
    this.tokens.delete(id);
    tk.unit = { ...tk.unit, dead: true, hp: 0 };
    tk.drawHp();
    // Smelt weg als kaarsvet en vergaat tot as.
    this.parts.emit({ x: tk.x, y: tk.y, n: 70, tex: this.tex.dot, colors: [0xffd27a, 0xf2e2c4, 0xff9a3a], speed: [1, 5], life: [500, 1200], size: [4, 10], gravity: -0.02, grow: 0.2 });
    this.parts.emit({ x: tk.x, y: tk.y, n: 22, tex: this.tex.smoke, colors: [0x3a332c, 0x5a5048], speed: [0.5, 1.6], life: [900, 1600], size: [40, 70], grow: 1.8, alpha: 0.7, blend: 'normal' });
    this.flashLight(tk, 0xffb060, 300, 600);
    await this.tween(Math.min(900, ms), k => {
      tk.alpha = 1 - k;
      tk.scale.set(1 - k * 0.4);
      tk.body.rotation += 0.03;
    });
    tk.destroy({ children: true });
  }

  // ------------------------------------------------------------ dobbelstenen

  private async animRoll(e: Extract<GameEvent, { t: 'roll' }>, ms: number) {
    const u = this.unitById(e.unitId);
    const player = this.state?.players.find(p => p.heroId === e.unitId);
    // Een proef in het verhaal: er staat geen eenheid op de kaart, maar de held gooit wel zelf.
    const isHeroThrow = !!player && (u?.side === 'held' || e.kind === 'proef');
    const corner = !player ? null
      : this.state?.settings.scherm === 'tv' ? tvPunt(player.corner, this.state.players.map(p => p.corner))
      : CORNER_PT[player.corner];
    const tk = this.tokens.get(e.unitId);
    const from = isHeroThrow && corner ? { x: corner.x, y: corner.y } : tk ? { x: tk.x, y: tk.y } : { x: W / 2, y: H / 2 };
    const heldKleur = content.helden.find(h => h.id === e.unitId)?.kleur;
    const color = u ? hex(u.color) : heldKleur ? hex(heldKleur) : 0xe8dcc0;
    // Helden: steen in hun kleur met koperen bies en sintelcijfers. Vijanden: bot met zwart ijzer.
    const look = isHeroThrow || u?.side === 'held'
      ? { body: diep(color), edge: 0xd9a04a, ink: 0xfff0c8, glow: 0xff8a2a }
      : { body: 0xd8cdb4, edge: 0x4a4038, ink: 0x2a1a0e, rand: 0xefe3c8, glow: 0x8a7a6a };
    const flip = !!corner?.flip && isHeroThrow;

    // Richting: de veeg van de speler, met een duw naar het midden van de tafel.
    // Bij Initiative staat het bord bovenaan: gooi dan naar het onderste deel van de kaart.
    const init = !!this.state?.initWacht;
    const minY = init ? H * 0.45 : 90;
    let dir = { x: W / 2 - from.x, y: (init ? H * 0.66 : H / 2) - from.y };
    const len = Math.hypot(dir.x, dir.y) || 1;
    dir = { x: dir.x / len, y: dir.y / len };
    let power = 0.6;
    if (e.throw) {
      const s = flip ? -1 : 1;
      const tx = e.throw.dx * s;
      const ty = e.throw.dy * s;
      const tl = Math.hypot(tx, ty) || 1;
      dir = { x: dir.x * 0.55 + (tx / tl) * 0.45, y: dir.y * 0.55 + (ty / tl) * 0.45 };
      power = Math.max(0.25, Math.min(1, e.throw.power));
    }
    const big = e.dice.some(d => d.sides === 20);
    const size = big ? 124 : 104;
    // Vakken van de schermlaag (doelkaart, beurtvolgorde, tekstrol): daar ketst de steen af.
    const veld = { x0: 90, x1: W - 90, y0: minY, y1: H - 90 };
    const dek = this.dekken(size * 0.5);
    const dice = e.dice.map((d, i) => {
      const die = new Die3D(d.sides, size, look, this.app.canvas);
      die.x = from.x + (i - (e.dice.length - 1) / 2) * 30;
      die.y = from.y;
      this.diceLayer.addChild(die);
      return die;
    });
    const speed = (isHeroThrow ? 1.7 + power * 1.5 : 0.55) * (big ? 1 : 0.85);
    // Een steen die in zo'n vak begint (de worp komt uit de heldenstrook), mag er eerst uit rollen.
    const binnen = dice.map(d => new Set(dek.filter(o => inVak(d, o))));
    const state = dice.map(() => {
      const spread = (Math.random() - 0.5) * 0.5;
      const vx = (dir.x * Math.cos(spread) - dir.y * Math.sin(spread)) * speed * (0.85 + Math.random() * 0.3);
      const vy = (dir.x * Math.sin(spread) + dir.y * Math.cos(spread)) * speed * (0.85 + Math.random() * 0.3);
      return { vx, vy, vz: isHeroThrow ? 0.5 + power * 0.4 : 0.45, z: isHeroThrow ? 60 : 30 };
    });
    for (const d of dice) d.spin = [(Math.random() - 0.5) * 0.04, (Math.random() - 0.5) * 0.04, (Math.random() - 0.5) * 0.03];

    const flight = Math.min(ms * 0.55, isHeroThrow ? 1150 : 750, big ? 1150 : 620);
    const t0 = performance.now();
    let last = t0;
    await new Promise<void>(res => {
      const frame = () => {
        if (this.destroyed) return res();
        const now = performance.now();
        const dt = Math.min(40, now - last);
        last = now;
        const k = (now - t0) / flight;
        dice.forEach((d, i) => {
          const st = state[i];
          st.vz -= 0.0032 * dt;
          st.z += st.vz * dt;
          if (st.z <= 0) {
            st.z = 0;
            if (Math.abs(st.vz) > 0.12) {
              st.vz = -st.vz * 0.45;
              this.parts.emit({ x: d.x, y: d.y + 10, n: 4, tex: this.tex.dot, colors: [0xfff2c0, 0xffd27a], speed: [0.5, 1.6], life: [200, 400], size: [3, 6] });
            } else st.vz = 0;
            st.vx *= Math.pow(0.992, dt);
            st.vy *= Math.pow(0.992, dt);
            d.spin = d.spin.map(w => w * Math.pow(0.985, dt)) as [number, number, number];
          }
          // Laatste stukje: sneller afremmen zodat hij op tijd stilligt.
          if (k > 0.75) {
            st.vx *= 0.9;
            st.vy *= 0.9;
            d.spin = d.spin.map(w => w * 0.88) as [number, number, number];
          }
          d.x += st.vx * dt;
          d.y += st.vy * dt;
          if (d.x < veld.x0 || d.x > veld.x1) { st.vx = -st.vx * 0.6; d.x = Math.max(veld.x0, Math.min(veld.x1, d.x)); }
          if (d.y < veld.y0 || d.y > veld.y1) { st.vy = -st.vy * 0.6; d.y = Math.max(veld.y0, Math.min(veld.y1, d.y)); }
          for (const o of dek) {
            if (!inVak(d, o)) { binnen[i].delete(o); continue; }
            if (binnen[i].has(o)) continue;
            const kant = duwUit(d, o, veld);
            if (kant === 'x') st.vx = -st.vx * 0.6;
            else if (kant === 'y') st.vy = -st.vy * 0.6;
          }
          d.lift = st.z;
          d.step(dt);
          d.draw();
          if (Math.random() < 0.3) this.topParts.emit({ x: d.x, y: d.y - st.z, n: 1, tex: this.tex.dot, colors: isHeroThrow ? [0xff8a2a, 0xffd27a, 0xfff2c0] : [look.body, 0xfff2c0], speed: [0, 0.5], life: [250, 600], size: [4, 9], alpha: 0.7, gravity: -0.01 });
        });
        if (k < 1) requestAnimationFrame(frame);
        else res();
      };
      requestAnimationFrame(frame);
    });
    // Rustig op het juiste vlak laten vallen en het echte getal tonen.
    const targets = dice.map(d => d.settleTarget());
    dice.forEach((d, i) => {
      d.dim = !!e.dice[i].dropped;
      d.gold = e.dice[i].sides === 20 && e.dice[i].value === 20 && !e.dice[i].dropped;
    });
    // Ligt een steen toch nog onder een vak van de schermlaag, dan schuift hij er in dezelfde beweging onderuit.
    const ligt = dice.map(d => ({ x: d.x, y: d.y }));
    const vrij = dice.map(d => {
      const p = { x: d.x, y: d.y };
      for (const o of dek) if (inVak(p, o)) duwUit(p, o, veld);
      return p;
    });
    await this.tween(180, k => dice.forEach((d, i) => {
      d.slerpTo(targets[i], k);
      d.lift *= 1 - k;
      d.x = ligt[i].x + (vrij[i].x - ligt[i].x) * k;
      d.y = ligt[i].y + (vrij[i].y - ligt[i].y) * k;
      d.draw(e.dice[i].value);
    }));
    dice.forEach((d, i) => d.draw(e.dice[i].value));
    // Landen: stofje en een kleine sprong, dan ligt het getal vast.
    for (const d of dice) this.parts.emit({ x: d.x, y: d.y + 8, n: 14, tex: this.tex.dot, colors: [0xfff2c0, 0xffd27a, look.body], speed: [1, 3.2], life: [250, 520], size: [3, 7] });
    let schaal = 1;
    if (big) await this.tween(260, k => dice.forEach(d => d.scale.set(1 + 0.16 * Math.sin(k * Math.PI))));
    else {
      // Schade en genezing: de stenen groeien en schuiven naast elkaar, met het getal groot bovenop.
      schaal = 1.4;
      const stap = Math.min(size * schaal * 1.16, (veld.x1 - veld.x0) / dice.length);
      const half = { x: (stap * dice.length) / 2, y: size * schaal * 0.6 };
      const mid = {
        x: Math.max(veld.x0 + half.x - 40, Math.min(veld.x1 - half.x + 40, dice.reduce((a, d) => a + d.x, 0) / dice.length)),
        y: Math.max(veld.y0 + 30, Math.min(veld.y1 - 60, dice.reduce((a, d) => a + d.y, 0) / dice.length)),
      };
      // De hele rij blijft buiten de vakken van de schermlaag.
      for (const o of this.dekken(0)) {
        const ruim = { x0: o.x0 - half.x, x1: o.x1 + half.x, y0: o.y0 - half.y, y1: o.y1 + half.y };
        if (inVak(mid, ruim)) duwUit(mid, ruim, { x0: veld.x0 + half.x - 40, x1: veld.x1 - half.x + 40, y0: veld.y0, y1: veld.y1 });
      }
      const van = dice.map(d => ({ x: d.x, y: d.y }));
      for (const d of dice) d.settled = true;
      await this.tween(300, k => dice.forEach((d, i) => {
        d.x = van[i].x + (mid.x + (i - (dice.length - 1) / 2) * stap - van[i].x) * k;
        d.y = van[i].y + (mid.y - van[i].y) * k;
        d.scale.set(1 + (schaal - 1) * k);
        d.draw(e.dice[i].value);
      }), ease.out);
    }

    // In het verhaal is de worp het middelpunt: de steen schuift naar het midden van het beeld en groeit.
    if (this.verhaal && e.kind === 'proef') {
      schaal = 1.7;
      const van = dice.map(d => ({ x: d.x, y: d.y }));
      await this.tween(420, k => dice.forEach((d, i) => {
        d.x = van[i].x + (W / 2 + (i - (dice.length - 1) / 2) * size * 2 - van[i].x) * k;
        d.y = van[i].y + (H * 0.42 - van[i].y) * k;
        d.scale.set(1 + (schaal - 1) * k);
        d.draw(e.dice[i].value);
      }));
    }

    // Kritiek of blunder
    const kept = e.dice.find(d => d.sides === 20 && !d.dropped);
    const keptDie = dice[e.dice.findIndex(d => d.sides === 20 && !d.dropped)];
    if (kept?.value === 20 && keptDie) {
      this.topParts.emit({ x: keptDie.x, y: keptDie.y, n: 90, tex: this.tex.streak, colors: [0xffd27a, 0xfff2c0, 0xffffff], speed: [4, 12], life: [400, 900], size: [20, 34], align: true, grow: 0.3 });
      this.flashLight(keptDie, 0xffd27a, 700, 900);
      this.screenShake(14, 500);
    } else if (kept?.value === 1 && keptDie) {
      this.parts.emit({ x: keptDie.x, y: keptDie.y, n: 30, tex: this.tex.dot, colors: [0x8a8a8a, 0x5a5a5a, 0xc0b8a8], speed: [1, 4], life: [400, 900], size: [5, 10], gravity: 0.12, blend: 'normal' });
      keptDie.look = { ...keptDie.look, body: 0x6a6a6a };
      keptDie.draw(1);
    }

    // Gelukt of mislukt: de steen zelf laat het zien, met groen en een vinkje of rood en een kruis.
    const goed = ['raak', 'kritiek', 'gered', 'gelukt'].includes(e.outcome ?? '');
    const fout = ['mis', 'blunder', 'mislukt'].includes(e.outcome ?? '');
    let merk: Container | null = null;
    if (isHeroThrow && keptDie && kept && (goed || fout)) {
      keptDie.uitslag = goed ? 'goed' : 'fout';
      keptDie.draw(kept.value);
      merk = new Container();
      const r = size * 0.27 * schaal;
      const schijf = new Graphics().circle(0, 0, r).fill({ color: goed ? 0x2f9a2a : 0xb02a1a }).stroke({ width: 5, color: 0xfff6dc });
      const teken = new Graphics();
      if (goed) teken.moveTo(-r * 0.48, 0).lineTo(-r * 0.12, r * 0.38).lineTo(r * 0.5, -r * 0.36);
      else teken.moveTo(-r * 0.38, -r * 0.38).lineTo(r * 0.38, r * 0.38).moveTo(r * 0.38, -r * 0.38).lineTo(-r * 0.38, r * 0.38);
      teken.stroke({ width: r * 0.26, color: 0xffffff, cap: 'round', join: 'round' });
      merk.addChild(schijf, teken);
      const kant = flip ? -1 : 1;
      merk.x = keptDie.x + size * 0.46 * schaal * kant;
      merk.y = keptDie.y - size * 0.46 * schaal * kant;
      merk.rotation = flip ? Math.PI : 0;
      merk.scale.set(0);
      this.textLayer.addChild(merk);
      if (goed) {
        this.topParts.emit({ x: keptDie.x, y: keptDie.y, n: 46, tex: this.tex.dot, colors: [0x9af07a, 0xd8ffb0, 0xffffff], speed: [1.5, 5], life: [400, 900], size: [4, 9], grow: 0.2 });
        this.flashLight(keptDie, 0x8aff7a, 420, 700);
      } else {
        this.parts.emit({ x: keptDie.x, y: keptDie.y, n: 18, tex: this.tex.smoke, colors: [0x5a2a20, 0x3a2420], speed: [0.4, 1.4], life: [500, 1000], size: [24, 44], grow: 1.4, alpha: 0.5, blend: 'normal' });
      }
      const m = merk;
      void this.tween(260, k => m.scale.set(ease.back(k)), t => t);
    }

    // Uitslag naast de stenen, gedraaid naar de speler die gooide.
    const cx = dice.reduce((a, d) => a + d.x, 0) / dice.length;
    const cy = dice.reduce((a, d) => a + d.y, 0) / dice.length;
    const label = this.rollLabel(e);
    const txt = new Text({
      text: label.text,
      style: { fontFamily: 'Alegreya Sans, system-ui, sans-serif', fontWeight: '800', fontSize: schaal > 1 ? 46 : 40, fill: label.color, stroke: { color: 0x1b0d05, width: 8 }, align: 'center', lineHeight: schaal > 1 ? 52 : 46 },
    });
    txt.anchor.set(0.5);
    const off = size * 0.6 * schaal + txt.height / 2 + 14;
    const halfW = txt.width / 2 + 16;
    const halfH = txt.height / 2 + 8;
    // Onder de stenen (voor de speler), tenzij daar de rand of een vak van de schermlaag zit: dan erboven, anders ernaast.
    const dekNu = this.dekken(0);
    const inBeeld = (y: number) => y - halfH > 0 && y + halfH < H;
    const raakt = (x: number, y: number) => dekNu.find(o => x + halfW > o.x0 && x - halfW < o.x1 && y + halfH > o.y0 && y - halfH < o.y1);
    const eerst = flip ? cy - off : cy + off;
    const anders = flip ? cy + off : cy - off;
    txt.x = Math.max(halfW, Math.min(W - halfW, cx));
    txt.y = eerst;
    if (!inBeeld(eerst) || raakt(txt.x, eerst)) {
      if (inBeeld(anders) && !raakt(txt.x, anders)) txt.y = anders;
      else {
        txt.y = Math.max(halfH, Math.min(H - halfH, inBeeld(eerst) ? eerst : anders));
        const o = raakt(txt.x, txt.y);
        if (o) {
          const links = o.x0 - halfW;
          const rechts = o.x1 + halfW;
          if (links - halfW >= 0 && (txt.x - links <= rechts - txt.x || rechts + halfW > W)) txt.x = links;
          else if (rechts + halfW <= W) txt.x = rechts;
        }
      }
    }
    txt.rotation = flip ? Math.PI : 0;
    this.textLayer.addChild(txt);
    // Schade en genezing blijven lang genoeg liggen om het getal te lezen.
    const hold = Math.max(big ? 400 : isHeroThrow ? 1000 : 600, ms - (performance.now() - t0) - 300);
    await this.tween(200, k => txt.scale.set(ease.back(k)), t => t);
    // Tijdens het wachten blijft de gloed ademen.
    await this.tween(hold, () => dice.forEach((d, i) => d.draw(e.dice[i].value)), t => t);
    await this.tween(300, k => {
      for (const d of dice) d.alpha = 1 - k;
      txt.alpha = 1 - k;
      if (merk) merk.alpha = 1 - k;
    });
    for (const d of dice) d.destroy({ children: true });
    txt.destroy();
    merk?.destroy({ children: true });
  }

  /**
   * Vakken van de schermlaag boven de kaart (alles met data-dek: doelkaart, beurtvolgorde, heldenstrook, tekstrol),
   * omgerekend naar de maten van het speelveld en `pad` ruimer. Een steen mag daar niet onder blijven liggen.
   */
  private dekken(pad: number): Vak[] {
    const doek = this.app.canvas;
    const r = doek.getBoundingClientRect();
    if (r.width < 2) return [];
    const f = this.app.screen.width / r.width;
    const k = this.world.scale.x || 1;
    const uit: Vak[] = [];
    (doek.closest('.tafel') ?? document).querySelectorAll<HTMLElement>('[data-dek]').forEach(el => {
      const b = el.getBoundingClientRect();
      if (b.width < 2 || b.height < 2) return;
      const o = {
        x0: ((b.left - r.left) * f - this.world.x) / k - pad,
        x1: ((b.right - r.left) * f - this.world.x) / k + pad,
        y0: ((b.top - r.top) * f - this.world.y) / k - pad,
        y1: ((b.bottom - r.top) * f - this.world.y) / k + pad,
      };
      if (o.x1 > 0 && o.x0 < W && o.y1 > 0 && o.y0 < H) uit.push(o);
    });
    return uit;
  }

  private rollLabel(e: Extract<GameEvent, { t: 'roll' }>): { text: string; color: number } {
    const kept = e.dice.filter(d => !d.dropped);
    const sum = kept.reduce((a, d) => a + d.value, 0);
    const parts = e.bonus ? `${sum} ${e.bonus > 0 ? '+' : '-'} ${Math.abs(e.bonus)} = ${e.total}` : `${e.total}`;
    switch (e.kind) {
      case 'aanval': {
        const res = e.outcome === 'kritiek' ? 'VOLTREFFER!' : e.outcome === 'raak' ? 'Raak!' : e.outcome === 'blunder' ? 'Flater...' : 'Mis';
        const color = e.outcome === 'kritiek' ? 0xffd27a : e.outcome === 'raak' ? 0xbff59a : 0xff8a7a;
        return { text: `${parts} tegen AC ${e.vs}\n${res}`, color };
      }
      case 'redding':
        return { text: `${parts} tegen DC ${e.vs}: ${e.outcome === 'gered' ? 'gered' : 'niet gered'}`, color: e.outcome === 'gered' ? 0xc9e4ff : 0xffb08a };
      case 'genezing':
        return { text: `+${e.total} HP`, color: 0xbff59a };
      case 'initiatief':
        return { text: `Initiative ${parts}`, color: 0xffe6a0 };
      case 'proef':
        return { text: `${e.label}\n${parts} tegen DC ${e.vs}: ${e.outcome === 'gelukt' ? 'Gelukt!' : 'Mislukt'}`, color: e.outcome === 'gelukt' ? 0xbff59a : 0xff8a7a };
      default:
        return { text: `${e.total} schade`, color: 0xffd0a0 };
    }
  }

  // ------------------------------------------------------------ touchpad op de beamer

  cursor(msg: CursorMsg | null) {
    const g = this.cursorG;
    g.clear();
    if (this.labelText) this.labelText.visible = false;
    if (!msg || msg.mode === 'none' || !this.state || this.playing) {
      this.reachG.clear();
      this.cursorKey = '';
      return;
    }
    const st = this.state as GameState;
    const u = st.units.find(x => x.id === msg.heroId);
    if (!u) return;
    const tk = this.tokens.get(u.id);
    const from = tk ? { x: tk.x, y: tk.y } : this.cellPx(u);
    const to = { x: Math.round(msg.x), y: Math.round(msg.y) };
    const p = this.cellPx(to);
    const color = hex(u.color);

    if (msg.mode === 'move') {
      const rk = `${u.id}:${u.x},${u.y}:${u.turn.move}:${st.version}`;
      const reach = reachable(st, u, u.turn.move);
      if (rk !== this.cursorKey) {
        this.cursorKey = rk;
        this.reachG.clear();
        for (const k of reach.keys()) {
          const c = unkey(k);
          this.reachG.rect(c.x * this.cw + 3, c.y * this.ch + 3, this.cw - 6, this.ch - 6).fill({ color: 0x9af07a, alpha: 0.2 }).stroke({ width: 1.5, color: 0xbff59a, alpha: 0.35 });
        }
      }
      const ok = reach.has(key(to)) && !(to.x === u.x && to.y === u.y);
      const col = ok ? 0xbff59a : 0xff6a5a;
      const path = ok ? pathTo(st, u, u.turn.move, to) : null;
      if (path) {
        const pts = path.path.map(c => this.cellPx(c));
        g.moveTo(pts[0].x, pts[0].y);
        for (const q of pts.slice(1)) g.lineTo(q.x, q.y);
        g.stroke({ width: 6, color: col, alpha: 0.9, cap: 'round', join: 'round' });
        for (const q of pts.slice(1, -1)) g.circle(q.x, q.y, 5).fill({ color: col });
      } else {
        g.moveTo(from.x, from.y).lineTo(p.x, p.y).stroke({ width: 4, color: col, alpha: 0.6 });
      }
      g.circle(p.x, p.y, this.cw * 0.42).fill({ color: col, alpha: 0.25 }).stroke({ width: 5, color: col });
      this.cursorLabel(p, ok && path ? `${String(path.cost).replace('.', ',')} m` : 'kan niet', col);
      return;
    }

    // Mikken
    this.reachG.clear();
    this.cursorKey = '';
    const v = msg.abilityId ? getVaardigheid(msg.abilityId) : null;
    const col = v ? hex(v.kleur) : color;
    if (v?.vorm) {
      const area = areaFor(st, u, to, v.vorm);
      for (const c of area) g.rect(c.x * this.cw + 1, c.y * this.ch + 1, this.cw - 2, this.ch - 2).fill({ color: col, alpha: 0.32 });
      for (const t of st.units.filter(x => !x.dead && area.some(c => c.x === x.x && c.y === x.y))) {
        const q = this.cellPx(t);
        g.circle(q.x, q.y, this.cw * 0.55).stroke({ width: 4, color: 0xffd27a, alpha: 0.9 });
      }
    }
    if (v && v.bereik > 1.5) {
      // Afstand telt zoals de regels: een schuin vak is ook 1,5 m. Het bereik is dus een vierkant.
      const n = Math.round(v.bereik / 1.5);
      const c = this.cellPx(u);
      g.rect(c.x - (n + 0.5) * this.cw, c.y - (n + 0.5) * this.ch, (2 * n + 1) * this.cw, (2 * n + 1) * this.ch).stroke({ width: 7, color: 0x1b0d05, alpha: 0.5 }).stroke({ width: 4, color: col, alpha: 0.9 });
    }
    if (v && (v.doel === 'vijand' || (v.doel === 'bondgenoot' && v.doelen === 1))) {
      // Elk geldig doel krijgt een ring; het gekozen doel een dubbele.
      for (const d of doelenVoor(st, u, v)) {
        if (d.reden) continue;
        const q = this.cellPx(d.unit);
        const gekozen = d.unit.x === to.x && d.unit.y === to.y;
        g.circle(q.x, q.y, this.cw * 0.56).stroke({ width: 4, color: gekozen ? 0xffffff : col, alpha: gekozen ? 1 : 0.75 });
        if (gekozen) g.circle(q.x, q.y, this.cw * 0.7).stroke({ width: 5, color: 0x1b0d05 }).circle(q.x, q.y, this.cw * 0.76).stroke({ width: 4, color: 0xffd27a });
      }
    }
    g.moveTo(from.x, from.y).lineTo(p.x, p.y).stroke({ width: 4, color: col, alpha: 0.8 });
    const rr = this.cw * 0.6 + Math.sin(this.time * 0.008) * 4;
    g.circle(p.x, p.y, rr).stroke({ width: 5, color: 0xffd27a });
    g.moveTo(p.x - rr - 10, p.y).lineTo(p.x - rr + 12, p.y).moveTo(p.x + rr - 12, p.y).lineTo(p.x + rr + 10, p.y)
      .moveTo(p.x, p.y - rr - 10).lineTo(p.x, p.y - rr + 12).moveTo(p.x, p.y + rr - 12).lineTo(p.x, p.y + rr + 10)
      .stroke({ width: 4, color: 0xffd27a });
  }

  private labelText: Text | null = null;
  private cursorLabel(p: { x: number; y: number }, text: string, color: number) {
    if (!this.labelText) {
      this.labelText = new Text({ text: '', style: { fontFamily: 'Alegreya Sans, system-ui', fontWeight: '800', fontSize: 30, fill: 0xffffff, stroke: { color: 0x1b0d05, width: 6 } } });
      this.labelText.anchor.set(0.5);
      this.cursorG.addChild(this.labelText);
    }
    this.labelText.visible = true;
    this.labelText.text = text;
    this.labelText.style.fill = color;
    this.labelText.x = p.x;
    this.labelText.y = p.y - this.ch * 0.85;
  }
}
