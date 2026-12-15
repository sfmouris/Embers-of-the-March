'use client';
/**
 * Muziek en effecten op het grote scherm (beamer of tv). Telefoons blijven stil.
 *
 * - Muziek loopt via een <audio>-element door Web Audio, zodat we kunnen overvloeien en
 *   de muziek onder de vertellersstem kunnen laten zakken.
 * - Effecten zijn kleine mp3's die we één keer laden en daarna direct afspelen.
 * - Browsers houden geluid tegen tot iemand klikt of een toets indrukt: ontgrendel() wacht daarop.
 *
 * Bronnen en licenties: public/geluid/BRONNEN.md
 */

export type Track =
  | 'lobby'
  | 'taverne'
  | 'gevecht-taverne'
  | 'stad'
  | 'grot'
  | 'gevecht'
  | 'gevecht-baas'
  | 'overwinning'
  | 'verloren';

const TRACKS: Record<Track, { file: string; loop: boolean }> = {
  lobby: { file: 'lobby-teller-of-the-tales', loop: true },
  taverne: { file: 'taverne-master-of-the-feast', loop: true },
  'gevecht-taverne': { file: 'gevecht-tavern-brawl', loop: true },
  stad: { file: 'stad-suonatore-di-liuto', loop: true },
  grot: { file: 'grot-drums-of-the-deep', loop: true },
  gevecht: { file: 'gevecht-horsemen-approach', loop: true },
  'gevecht-baas': { file: 'gevecht-the-cold-battle', loop: true },
  overwinning: { file: 'overwinning-call-to-adventure', loop: false },
  verloren: { file: 'verloren-funeral-march', loop: false },
};

/** Muziek bij een scène: rustig (verhaal) en gevecht. Onbekende scènes kiezen op naam. */
export function sceneMuziek(sceneId: string): { rust: Track; gevecht: Track } {
  const id = sceneId.toLowerCase();
  if (id.includes('taverne')) return { rust: 'taverne', gevecht: 'gevecht-taverne' };
  if (id.includes('baas') || id.includes('hart') || id.includes('ysolde') || id.includes('ritueel')) return { rust: 'grot', gevecht: 'gevecht-baas' };
  if (id.includes('grot') || id.includes('riool') || id.includes('kerkhof') || id.includes('knekel')) return { rust: 'grot', gevecht: 'gevecht' };
  return { rust: 'stad', gevecht: 'gevecht' };
}

export const EFFECTEN = [
  'dobbel', 'dobbel-klein', 'natuurlijk-20', 'natuurlijk-1',
  'raak', 'raak-zwaar', 'mis', 'zwaai',
  'zwaard-raak', 'dolk-raak', 'bijl-raak', 'hamer-raak', 'wapen-trek', 'boog', 'pijl-raak',
  'vuur', 'vuur-groot', 'heilig', 'genezing', 'zegen', 'water', 'stap-magie',
  'beurt', 'ronde-helden', 'ronde-vijanden', 'neer', 'dood', 'opstaan', 'verschijn', 'klik',
  'stap-0', 'stap-1', 'stap-2', 'stap-3',
] as const;
export type Effect = (typeof EFFECTEN)[number];

/** Hoeveel de muziek zakt terwijl de verteller praat */
const DUIK = 0.3;
const FADE = 1.6;

class Geluid {
  private ctx: AudioContext | null = null;
  private muziekBus: GainNode | null = null;
  private duikBus: GainNode | null = null;
  private effectBus: GainNode | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private laden: Promise<void> | null = null;
  private huidig: { track: Track; el: HTMLAudioElement; gain: GainNode } | null = null;
  private gewenst: Track | null = null;
  private muziekVol = 0.4;
  private effectVol = 0.8;
  private luisteraars = new Set<() => void>();

  /** true zodra de browser geluid toestaat */
  get aan() {
    return this.ctx?.state === 'running';
  }

  onChange(fn: () => void) {
    this.luisteraars.add(fn);
    return () => void this.luisteraars.delete(fn);
  }
  private meld() {
    for (const fn of this.luisteraars) fn();
  }

  /** Aanroepen bij een klik of toets: maakt de audio-context en start de muziek. */
  ontgrendel() {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.muziekBus = this.ctx.createGain();
      this.duikBus = this.ctx.createGain();
      this.effectBus = this.ctx.createGain();
      this.muziekBus.gain.value = this.muziekVol;
      this.effectBus.gain.value = this.effectVol;
      this.duikBus.connect(this.muziekBus).connect(this.ctx.destination);
      this.effectBus.connect(this.ctx.destination);
      this.ctx.onstatechange = () => this.meld();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume().then(() => this.meld());
    if (!this.laden) this.laden = this.laadEffecten();
    if (this.gewenst && this.huidig?.track !== this.gewenst) this.start(this.gewenst);
    this.meld();
  }

  private async laadEffecten() {
    const ctx = this.ctx!;
    await Promise.all(EFFECTEN.map(async n => {
      try {
        const r = await fetch(`/geluid/effecten/${n}.mp3`);
        const buf = await ctx.decodeAudioData(await r.arrayBuffer());
        this.buffers.set(n, buf);
      } catch (err) {
        console.warn('effect laden', n, err);
      }
    }));
  }

  volume(muziek: number, effecten: number) {
    this.muziekVol = Math.max(0, Math.min(1, muziek / 100));
    this.effectVol = Math.max(0, Math.min(1, effecten / 100));
    const now = this.ctx?.currentTime ?? 0;
    this.muziekBus?.gain.setTargetAtTime(this.muziekVol, now, 0.15);
    this.effectBus?.gain.setTargetAtTime(this.effectVol, now, 0.05);
    // Muziek op 0: element pauzeren zodat het niets laadt of afspeelt.
    if (this.muziekVol === 0 && this.huidig) this.stopHuidig(0.3);
    else if (this.muziekVol > 0 && this.gewenst && !this.huidig) this.start(this.gewenst);
  }

  /** Welke muziek er nu hoort te spelen. null = stilte. */
  muziek(track: Track | null) {
    if (this.gewenst === track) return;
    this.gewenst = track;
    if (!this.ctx || this.ctx.state !== 'running') return; // start bij ontgrendelen
    if (!track) return this.stopHuidig(FADE);
    this.start(track);
  }

  private start(track: Track) {
    if (!this.ctx || !this.duikBus || this.muziekVol === 0) return;
    if (this.huidig?.track === track) return;
    this.stopHuidig(FADE);
    const t = TRACKS[track];
    const el = new Audio(`/geluid/muziek/${t.file}.mp3`);
    el.loop = t.loop;
    el.preload = 'auto';
    el.crossOrigin = 'anonymous';
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    this.ctx.createMediaElementSource(el).connect(gain).connect(this.duikBus);
    gain.gain.setTargetAtTime(1, this.ctx.currentTime, FADE / 3);
    void el.play().catch(err => console.warn('muziek', err));
    this.huidig = { track, el, gain };
  }

  private stopHuidig(fade: number) {
    const h = this.huidig;
    if (!h || !this.ctx) return;
    this.huidig = null;
    h.gain.gain.setTargetAtTime(0, this.ctx.currentTime, fade / 3);
    setTimeout(() => {
      h.el.pause();
      h.el.removeAttribute('src');
      h.gain.disconnect();
    }, fade * 1000 + 400);
  }

  /** Muziek laten zakken terwijl de verteller praat. */
  duik(aan: boolean) {
    if (!this.ctx || !this.duikBus) return;
    this.duikBus.gain.setTargetAtTime(aan ? DUIK : 1, this.ctx.currentTime, aan ? 0.12 : 0.6);
  }

  /**
   * Brabbelstem: korte klankjes alsof iemand praat, zonder echte woorden.
   * Elk personage heeft een eigen toonhoogte en klank. Duurt ongeveer `ms`.
   */
  brabbel(wie: string | undefined, letters: number, ms: number) {
    if (!this.ctx || this.ctx.state !== 'running' || !this.effectBus || this.effectVol === 0) return;
    const ctx = this.ctx;
    const st = stemVan(wie);
    const stap = st.tempo / 1000;
    const aantal = Math.max(2, Math.min(Math.round(letters / 3), Math.floor(ms / st.tempo)));
    const klinkers = [420, 650, 900, 1250, 1800, 2400];
    let t = ctx.currentTime + 0.05;
    const bus = ctx.createGain();
    bus.gain.value = st.vol;
    bus.connect(this.effectBus);
    for (let i = 0; i < aantal; i++) {
      // Af en toe een korte pauze, zoals tussen woorden.
      if (i > 0 && Math.random() < 0.18) t += stap * 0.9;
      const duur = stap * (0.7 + Math.random() * 0.5);
      const osc = ctx.createOscillator();
      osc.type = st.golf;
      const toon = st.toon * (0.86 + Math.random() * 0.36) * (i === aantal - 1 ? 0.85 : 1);
      osc.frequency.setValueAtTime(toon, t);
      osc.frequency.linearRampToValueAtTime(toon * (0.92 + Math.random() * 0.16), t + duur);
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = klinkers[Math.floor(Math.random() * klinkers.length)] * st.klank;
      filter.Q.value = 4;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(1, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + duur);
      osc.connect(filter).connect(g).connect(bus);
      osc.start(t);
      osc.stop(t + duur + 0.02);
      t += stap * (0.85 + Math.random() * 0.3);
    }
    setTimeout(() => bus.disconnect(), (t - ctx.currentTime) * 1000 + 300);
  }

  /** Speel een effect, eventueel na `ms` vertraging. */
  speel(naam: Effect, opts: { ms?: number; vol?: number; rate?: number } = {}) {
    if (!this.ctx || this.ctx.state !== 'running' || !this.effectBus || this.effectVol === 0) return;
    const buf = this.buffers.get(naam);
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = opts.rate ?? 0.94 + Math.random() * 0.12;
    const g = this.ctx.createGain();
    g.gain.value = opts.vol ?? 1;
    src.connect(g).connect(this.effectBus);
    src.start(this.ctx.currentTime + Math.max(0, (opts.ms ?? 0) / 1000));
  }
}

interface Stem { toon: number; golf: OscillatorType; klank: number; tempo: number; vol: number }
/** Eigen stem per personage of held: toonhoogte (Hz), golfvorm, kleur, ms per lettergreep. */
const STEMMEN: Record<string, Stem> = {
  verteller: { toon: 120, golf: 'triangle', klank: 0.8, tempo: 105, vol: 0.5 },
  aldert: { toon: 160, golf: 'triangle', klank: 1, tempo: 70, vol: 0.9 },
  joost: { toon: 105, golf: 'sawtooth', klank: 0.8, tempo: 90, vol: 0.5 },
  vos: { toon: 210, golf: 'triangle', klank: 1.2, tempo: 72, vol: 0.9 },
  grete: { toon: 175, golf: 'square', klank: 0.9, tempo: 95, vol: 0.35 },
  roet: { toon: 95, golf: 'sawtooth', klank: 0.75, tempo: 110, vol: 0.5 },
  wouter: { toon: 140, golf: 'triangle', klank: 0.9, tempo: 115, vol: 0.8 },
  anselm: { toon: 125, golf: 'sine', klank: 1, tempo: 105, vol: 1 },
  corvijn: { toon: 190, golf: 'square', klank: 1.1, tempo: 65, vol: 0.35 },
  ysolde: { toon: 240, golf: 'sine', klank: 1.15, tempo: 95, vol: 1 },
  huurling: { toon: 130, golf: 'sawtooth', klank: 0.85, tempo: 80, vol: 0.45 },
  menigte: { toon: 200, golf: 'sawtooth', klank: 1, tempo: 55, vol: 0.4 },
  bram: { toon: 110, golf: 'triangle', klank: 0.85, tempo: 95, vol: 0.9 },
  mus: { toon: 260, golf: 'triangle', klank: 1.25, tempo: 65, vol: 0.85 },
  gerda: { toon: 185, golf: 'triangle', klank: 1, tempo: 85, vol: 0.9 },
  aelwen: { toon: 230, golf: 'sine', klank: 1.15, tempo: 80, vol: 1 },
};
function stemVan(wie?: string): Stem {
  if (!wie) return STEMMEN.verteller;
  if (STEMMEN[wie]) return STEMMEN[wie];
  let h = 0;
  for (const c of wie) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return { toon: 110 + (h % 140), golf: 'triangle', klank: 0.8 + (h % 5) / 10, tempo: 70 + (h % 40), vol: 0.8 };
}

export const geluid = new Geluid();
