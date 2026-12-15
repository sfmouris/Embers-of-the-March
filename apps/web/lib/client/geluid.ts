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

export const geluid = new Geluid();
