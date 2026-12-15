import { eventMs, type GameEvent } from '@embers/engine';
import type { PublicState } from '@/lib/shared/net';
import { geluid, type Effect } from '@/lib/client/geluid';

/** Wapens van dichtbij: zwaai bij de uithaal, inslag na de uitval (lunge = 160 ms). */
const MELEE: Record<string, Effect> = {
  zwaard: 'zwaard-raak',
  dolk: 'dolk-raak',
  slag: 'raak',
  hamer: 'hamer-raak',
  bijl: 'bijl-raak',
};

/** Spreuken en andere effecten: geluid bij de start, inslag na dit deel van de duur. */
const SPREUK: Record<string, { start?: Effect; inslag?: number; vol?: number }> = {
  pijl: { start: 'boog', inslag: 0.5 },
  vuurschicht: { start: 'vuur', inslag: 0.55 },
  leidende_schicht: { start: 'heilig', inslag: 0.55 },
  heilige_vlam: { start: 'heilig', inslag: 0.6 },
  brandende_handen: { start: 'vuur-groot', inslag: 0.35 },
  verbrijzelen: { start: 'vuur-groot', inslag: 0.4 },
  zegen: { start: 'zegen' },
  golf: { start: 'water', vol: 0.9 },
  water: { start: 'water' },
  sprint: { start: 'zwaai', vol: 0.6 },
  schaduwstap: { start: 'stap-magie' },
  mistige_stap: { start: 'stap-magie' },
  // helend_woord en tweede_adem: het heal-event speelt de genezing
};

/**
 * Speelt het geluid bij een gebeurtenis, op het moment dat de beamer hem toont.
 * De vertragingen volgen de animaties in pixi/stage.ts en pixi/vfx.ts.
 */
export function geluidBijEvent(e: GameEvent, state: PublicState | null) {
  const ms = eventMs(e);
  switch (e.t) {
    case 'roll': {
      // Zelfde vliegtijd als animRoll: een held gooit vanaf zijn hoek, een vijand rolt kort.
      const held = !!state?.players.some(p => p.heroId === e.unitId);
      const land = Math.min(ms * 0.55, held ? 1150 : 750);
      const d20 = e.dice.find(d => d.sides === 20 && !d.dropped);
      geluid.speel(d20 ? 'dobbel' : 'dobbel-klein', { ms: land - 30 });
      if (d20 && e.kind === 'aanval' && d20.value === 20) geluid.speel('natuurlijk-20', { ms: land + 250 });
      if (d20 && e.kind === 'aanval' && d20.value === 1) geluid.speel('natuurlijk-1', { ms: land + 250 });
      return;
    }
    case 'vfx': {
      const melee = MELEE[e.name];
      if (melee) {
        geluid.speel('zwaai', { vol: 0.7 });
        if (e.hit === false) geluid.speel('mis', { ms: 120, vol: 0.8 });
        else {
          geluid.speel(melee, { ms: 150 });
          if (e.crit) geluid.speel('raak-zwaar', { ms: 160 });
        }
        return;
      }
      const sp = SPREUK[e.name];
      if (!sp) return;
      if (sp.start) geluid.speel(sp.start, { vol: sp.vol });
      if (sp.inslag !== undefined && e.hit !== undefined) {
        const t = ms * sp.inslag;
        if (e.hit === false) geluid.speel('mis', { ms: t - 80, vol: 0.7 });
        else geluid.speel(e.crit ? 'raak-zwaar' : e.name === 'pijl' ? 'pijl-raak' : 'raak', { ms: t, vol: 0.8 });
      }
      return;
    }
    case 'heal':
      geluid.speel('genezing');
      return;
    case 'move': {
      if (e.teleport) return geluid.speel('stap-magie');
      const stappen = Math.min(10, Math.max(1, e.path.length - 1));
      for (let i = 0; i < stappen; i++) geluid.speel(`stap-${i % 4}` as Effect, { ms: 60 + i * 170, vol: 0.55 });
      return;
    }
    case 'turn':
      geluid.speel('beurt', { vol: 0.7, rate: 1 });
      return;
    case 'phase':
      geluid.speel(e.side === 'helden' ? 'ronde-helden' : 'ronde-vijanden', { rate: 1 });
      return;
    case 'down':
      geluid.speel('neer');
      return;
    case 'death':
      geluid.speel('dood');
      return;
    case 'revive':
      geluid.speel('opstaan');
      return;
    case 'spawn':
      geluid.speel('verschijn');
      return;
  }
}
