import { Texture } from 'pixi.js';

/** Zachte, gegenereerde texturen voor licht en deeltjes. Eén keer gemaakt, overal hergebruikt. */
function canvasTex(size: number, draw: (g: CanvasRenderingContext2D, s: number) => void): Texture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  draw(g, size);
  return Texture.from(c);
}

let cache: ReturnType<typeof make> | null = null;
function make() {
  return {
    /** Ronde zachte vlek voor deeltjes */
    dot: canvasTex(64, (g, s) => {
      const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      r.addColorStop(0, 'rgba(255,255,255,1)');
      r.addColorStop(0.35, 'rgba(255,255,255,0.75)');
      r.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = r;
      g.fillRect(0, 0, s, s);
    }),
    /** Lichtbron: breed en zacht */
    light: canvasTex(256, (g, s) => {
      const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      r.addColorStop(0, 'rgba(255,255,255,1)');
      r.addColorStop(0.25, 'rgba(255,255,255,0.7)');
      r.addColorStop(0.6, 'rgba(255,255,255,0.22)');
      r.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = r;
      g.fillRect(0, 0, s, s);
    }),
    /** Rook: wolkig en onregelmatig */
    smoke: canvasTex(128, (g, s) => {
      for (let i = 0; i < 14; i++) {
        const x = s / 2 + (Math.random() - 0.5) * s * 0.35;
        const y = s / 2 + (Math.random() - 0.5) * s * 0.35;
        const rad = s * (0.18 + Math.random() * 0.18);
        const r = g.createRadialGradient(x, y, 0, x, y, rad);
        r.addColorStop(0, 'rgba(255,255,255,0.28)');
        r.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = r;
        g.fillRect(0, 0, s, s);
      }
    }),
    /** Vonk: langgerekt streepje */
    streak: canvasTex(64, (g, s) => {
      const r = g.createLinearGradient(0, 0, s, 0);
      r.addColorStop(0, 'rgba(255,255,255,0)');
      r.addColorStop(0.7, 'rgba(255,255,255,0.9)');
      r.addColorStop(1, 'rgba(255,255,255,1)');
      g.fillStyle = r;
      g.beginPath();
      g.ellipse(s / 2, s / 2, s / 2, s / 10, 0, 0, Math.PI * 2);
      g.fill();
    }),
    /** Ring voor schokgolven */
    ring: canvasTex(256, (g, s) => {
      const r = g.createRadialGradient(s / 2, s / 2, s * 0.36, s / 2, s / 2, s / 2);
      r.addColorStop(0, 'rgba(255,255,255,0)');
      r.addColorStop(0.55, 'rgba(255,255,255,0.9)');
      r.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = r;
      g.fillRect(0, 0, s, s);
    }),
    /** Vlammetje: druppelvorm */
    flame: canvasTex(64, (g, s) => {
      const r = g.createRadialGradient(s / 2, s * 0.62, 0, s / 2, s * 0.6, s * 0.45);
      r.addColorStop(0, 'rgba(255,255,255,1)');
      r.addColorStop(0.5, 'rgba(255,255,255,0.6)');
      r.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = r;
      g.beginPath();
      g.moveTo(s / 2, s * 0.05);
      g.bezierCurveTo(s * 0.9, s * 0.45, s * 0.85, s * 0.95, s / 2, s * 0.95);
      g.bezierCurveTo(s * 0.15, s * 0.95, s * 0.1, s * 0.45, s / 2, s * 0.05);
      g.fill();
    }),
    /** Rune: cirkel met tekens, voor Zegen */
    rune: canvasTex(256, (g, s) => {
      g.strokeStyle = 'rgba(255,255,255,0.95)';
      g.lineWidth = 5;
      g.beginPath();
      g.arc(s / 2, s / 2, s * 0.42, 0, Math.PI * 2);
      g.stroke();
      g.lineWidth = 3;
      g.beginPath();
      g.arc(s / 2, s / 2, s * 0.32, 0, Math.PI * 2);
      g.stroke();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const x = s / 2 + Math.cos(a) * s * 0.37;
        const y = s / 2 + Math.sin(a) * s * 0.37;
        g.save();
        g.translate(x, y);
        g.rotate(a);
        g.beginPath();
        g.moveTo(-7, -7); g.lineTo(0, 7); g.lineTo(7, -7); g.moveTo(0, -9); g.lineTo(0, 9);
        g.stroke();
        g.restore();
      }
    }),
  };
}
export type Tex = ReturnType<typeof make>;
export function textures(): Tex {
  cache ??= make();
  return cache;
}
