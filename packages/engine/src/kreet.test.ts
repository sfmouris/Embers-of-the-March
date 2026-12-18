import { describe, expect, it } from 'vitest';
import { getScene } from '@embers/content';
import { applyCommand, createGame, type Command, type GameState } from './index';

const run = (s: GameState, cmd: Command) => applyCommand(s, cmd);

function gevecht(scene: string) {
  let s = createGame('TEST', 7, scene);
  for (const h of ['bram', 'mus', 'gerda', 'aelwen']) s = run(s, { t: 'join', heroId: h, name: '', token: `tok-${h}` }).state;
  s = structuredClone(run(s, { t: 'start', token: 'tok-bram' }).state);
  s.init = { ...s.init, bram: 40, mus: 39, gerda: 38, aelwen: 37 };
  return run(s, { t: 'regie', token: 'tok-bram', actie: 'initiatief' }).state;
}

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

const kreten = (ev: GameState['events']) => ev.flatMap(e => (e.t === 'kreet' ? [e] : []));

describe('kreten van vijanden', () => {
  it('Soot roept elke ronde zijn volgende regel, elke regel één keer', () => {
    const regels = getScene('smidswijk').kreten.roet;
    let s = gevecht('smidswijk');
    const gehoord: string[] = [];
    for (let r = 0; r < regels.length + 2 && s.phase === 'gevecht'; r++) {
      const uit = rondeUit(s);
      s = uit.s;
      const k = kreten(uit.events);
      expect(k.length).toBeLessThanOrEqual(1);
      for (const e of k) {
        expect(e.unitId).toBe('roet');
        gehoord.push(e.tekst);
      }
    }
    expect(gehoord).toEqual(regels.slice(0, gehoord.length));
    expect(gehoord.length).toBeGreaterThan(0);
    expect(new Set(gehoord).size).toBe(gehoord.length);
  });

  it('van een soort met meer vijanden roept er per ronde maar één', () => {
    const uit = rondeUit(gevecht('knekelhof'));
    const k = kreten(uit.events);
    const soorten = k.map(e => uit.s.units.find(u => u.id === e.unitId)!.defId);
    expect(k.length).toBeGreaterThan(0);
    expect(new Set(soorten).size).toBe(soorten.length);
  });

  it('sneuvelt de roeper, dan roept de volgende van zijn soort die ronde niet opnieuw', () => {
    let s = structuredClone(gevecht('knekelhof'));
    const [e1, e2] = s.units.filter(u => u.defId === 'skelet' && !u.dead).map(u => u.id);
    const rest = s.order!.filter(id => !['bram', 'mus', e1, e2].includes(id));
    s.order = ['bram', e1, 'mus', e2, ...rest];
    s.beurt = 0;
    const a = run(s, { t: 'endTurn', token: 'tok-bram' });
    expect(kreten(a.events).map(e => e.unitId)).toEqual([e1]);
    s = structuredClone(a.state);
    expect(s.activeHeroId).toBe('mus');
    const dood = s.units.find(u => u.id === e1)!;
    dood.dead = true;
    dood.hp = 0;
    const b = run(s, { t: 'endTurn', token: 'tok-mus' });
    expect(kreten(b.events).filter(e => e.unitId === e2)).toEqual([]);
  });

  it('een gevecht zonder kreten blijft stil', () => {
    expect(kreten(rondeUit(gevecht('taverne')).events)).toEqual([]);
  });
});
