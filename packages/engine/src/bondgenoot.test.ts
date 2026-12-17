import { describe, expect, it } from 'vitest';
import { getHeld, getVaardigheid } from '@embers/content';
import { applyCommand, createGame, type Command, type GameState } from './index';

const run = (s: GameState, cmd: Command) => applyCommand(s, cmd);

/** Gevecht in de Smidswijk; met `vlag` is Greta voor het gevecht bevrijd. Helden gaan eerst. */
function smidswijk(vlag: boolean) {
  let s = createGame('TEST', 7, 'smidswijk');
  for (const h of ['bram', 'mus', 'gerda', 'aelwen']) s = run(s, { t: 'join', heroId: h, name: '', token: `tok-${h}` }).state;
  s = structuredClone(s);
  if (vlag) s.flags.grete_bevrijd = true;
  s = structuredClone(run(s, { t: 'start', token: 'tok-bram' }).state);
  s.init = { ...s.init, bram: 40, mus: 39, gerda: 38, aelwen: 37 };
  return run(s, { t: 'regie', token: 'tok-bram', actie: 'initiatief' }).state;
}

/** Iedereen beëindigt zijn beurt tot de ronde om is. Geeft de stand en alle gebeurtenissen van die ronde. */
function rondeUit(s: GameState) {
  const ronde = s.round;
  const events: GameState['events'] = [];
  for (let i = 0; i < 20 && s.phase === 'gevecht' && s.round === ronde; i++) {
    const r = run(s, { t: 'endTurn', token: `tok-${s.activeHeroId}` });
    s = r.state;
    events.push(...r.events);
  }
  return { s, events };
}

describe('bondgenoten', () => {
  it('zonder de vlag staat Greta er niet', () => {
    expect(smidswijk(false).units.some(u => u.id === 'grete')).toBe(false);
  });

  it('Greta staat op de kaart, buiten de beurtvolgorde, en is geen doel voor genezing', () => {
    const s = smidswijk(true);
    const g = s.units.find(u => u.id === 'grete')!;
    expect(g).toMatchObject({ side: 'npc', helpt: true, dead: false });
    expect(s.order).not.toContain('grete');
  });

  it('Greta loopt aan het eind van de ronde naar een harnas en slaat alleen harnassen', () => {
    let s = smidswijk(true);
    const start = { x: s.units.find(u => u.id === 'grete')!.x, y: s.units.find(u => u.id === 'grete')!.y };
    const doelen = new Set<string>();
    let bewoog = false, sloeg = false;
    for (let r = 0; r < 4 && s.phase === 'gevecht'; r++) {
      const uit = rondeUit(s);
      s = uit.s;
      for (const e of uit.events) {
        if (e.t === 'move' && e.unitId === 'grete') bewoog = true;
        if (e.t === 'roll' && e.unitId === 'grete' && e.kind === 'aanval') {
          sloeg = true;
          doelen.add(s.units.find(u => u.id === e.targetId)!.defId);
        }
      }
    }
    const g = s.units.find(u => u.id === 'grete')!;
    expect(bewoog).toBe(true);
    expect(g.x !== start.x || g.y !== start.y).toBe(true);
    expect(sloeg).toBe(true);
    expect([...doelen]).toEqual(['bezield_harnas']);
    // Vijanden laten haar met rust.
    expect(g.hp).toBe(g.maxHp);
  });

  it('een treffer van Greta geeft Advantage op de volgende aanval op dat harnas', () => {
    let s = smidswijk(true);
    let gemarkeerd = false;
    for (let r = 0; r < 8 && s.phase === 'gevecht' && !gemarkeerd; r++) {
      const uit = rondeUit(s);
      s = uit.s;
      const raak = uit.events.find(e => e.t === 'damage' && s.units.find(u => u.id === e.unitId)?.defId === 'bezield_harnas');
      if (raak && raak.t === 'damage') {
        const harnas = s.units.find(u => u.id === raak.unitId)!;
        if (!harnas.dead) {
          expect(harnas.marked).toBe(true);
          gemarkeerd = true;
        }
      }
    }
    expect(gemarkeerd).toBe(true);
  });

  it('een oude stand zonder bondgenoot speelt gewoon door', () => {
    const s = structuredClone(smidswijk(true));
    s.units = s.units.filter(u => u.id !== 'grete');
    const uit = rondeUit(s);
    expect(uit.s.round).toBe(s.round + 1);
  });

  it('een vlakspreuk van een held raakt een bondgenoot niet', () => {
    const s = structuredClone(smidswijk(true));
    const v = getHeld('aelwen').vaardigheden.map(getVaardigheid).find(x => x.vorm && x.schade)!;
    const a = s.units.find(u => u.id === 'aelwen')!;
    const g = s.units.find(u => u.id === 'grete')!;
    // Greta vlak voor Aelwen, Aelwen aan zet, spreuk precies op Greta.
    g.x = a.x; g.y = a.y - 2;
    s.activeHeroId = 'aelwen'; s.activeId = 'aelwen'; s.beurt = s.order!.indexOf('aelwen'); s.side = 'helden';
    const r = run(s, { t: 'ability', token: 'tok-aelwen', abilityId: v.id, point: { x: g.x, y: g.y } });
    const na = r.state.units.find(u => u.id === 'grete')!;
    expect(na.dead).toBe(false);
    expect(na.hp).toBe(1);
    expect(r.events.some(e => (e.t === 'damage' || e.t === 'roll') && 'targetId' in e && e.targetId === 'grete')).toBe(false);
    expect(r.events.some(e => e.t === 'damage' && e.unitId === 'grete')).toBe(false);
  });
});
