import { describe, expect, it } from 'vitest';
import { getScene } from '@embers/content';
import { applyCommand, createGame, type Command, type GameState } from './index';

const run = (s: GameState, cmd: Command) => applyCommand(s, cmd);

/** Gevecht met vier helden die voor alle vijanden aan zet zijn. */
function gevecht(scene: string, seed = 7) {
  let s = createGame('TEST', seed, scene);
  for (const h of ['bram', 'mus', 'gerda', 'aelwen']) s = run(s, { t: 'join', heroId: h, name: '', token: `tok-${h}` }).state;
  s = structuredClone(run(s, { t: 'start', token: 'tok-bram' }).state);
  s.init = { ...s.init, bram: 40, mus: 39, gerda: 38, aelwen: 37 };
  return structuredClone(run(s, { t: 'regie', token: 'tok-bram', actie: 'initiatief' }).state);
}

/** Iedereen beëindigt zijn beurt; geeft de gebeurtenissen van de vijandbeurten. */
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

const zet = (s: GameState, id: string, x: number, y: number) => Object.assign(s.units.find(u => u.id === id)!, { x, y });

describe('wat het verhaal belooft', () => {
  it('Soot gaat op Bram af als die binnen 9 m staat, ook als een ander dichterbij is', () => {
    const s = gevecht('smidswijk');
    const roet = s.units.find(u => u.id === 'roet')!;
    zet(s, 'mus', roet.x + 1, roet.y);
    zet(s, 'bram', roet.x + 3, roet.y);
    const { events } = rondeUit(s);
    const doelen = events.filter(e => e.t === 'roll' && e.kind === 'aanval' && e.unitId === 'roet').map(e => (e as { targetId?: string }).targetId);
    expect(doelen.length).toBeGreaterThan(0);
    expect(new Set(doelen)).toEqual(new Set(['bram']));
  });

  it('staat Bram verder dan 9 m, dan kiest Soot gewoon de dichtstbijzijnde', () => {
    const s = gevecht('smidswijk');
    const roet = s.units.find(u => u.id === 'roet')!;
    zet(s, 'mus', roet.x + 1, roet.y);
    zet(s, 'bram', roet.x + 8, roet.y);
    const { events } = rondeUit(s);
    const doelen = events.filter(e => e.t === 'roll' && e.kind === 'aanval' && e.unitId === 'roet').map(e => (e as { targetId?: string }).targetId);
    expect(new Set(doelen)).toEqual(new Set(['mus']));
  });

  it('een ondode die een held op gewijde grond aanvalt, gooit met Disadvantage', () => {
    const scene = getScene('knekelhof');
    const rijen = scene.kaart.terrein.replace(/\n$/, '').split('\n');
    const gewijd: [number, number][] = [];
    rijen.forEach((r, y) => [...r].forEach((c, x) => scene.kaart.legenda[c]?.gewijd && gewijd.push([x, y])));
    expect(gewijd.length).toBeGreaterThan(1);
    const s = gevecht('knekelhof');
    // Gerda in de kapel, een skelet pal naast haar (ook op de kapelvloer); de rest ver weg.
    const [a, b] = gewijd.filter(([x, y]) => gewijd.some(([p, q]) => Math.max(Math.abs(p - x), Math.abs(q - y)) === 1));
    const buur = gewijd.find(([p, q]) => Math.max(Math.abs(p - a[0]), Math.abs(q - a[1])) === 1) ?? b;
    zet(s, 'gerda', a[0], a[1]);
    const skelet = s.units.find(u => u.side === 'vijand' && u.defId === 'skelet')!;
    zet(s, skelet.id, buur[0], buur[1]);
    const { events } = rondeUit(s);
    const worp = events.find(e => e.t === 'roll' && e.kind === 'aanval' && e.unitId === skelet.id && e.targetId === 'gerda');
    expect(worp).toBeTruthy();
    if (worp?.t !== 'roll') throw new Error('geen worp');
    expect(worp.label).toContain('Disadvantage');
    expect(worp.dice.filter(d => d.sides === 20).length).toBe(2);
  });

  it('buiten de kapel gooit een ondode gewoon', () => {
    const s = gevecht('knekelhof');
    const { events } = rondeUit(s);
    const worpen = events.filter(e => e.t === 'roll' && e.kind === 'aanval' && s.units.find(u => u.id === e.unitId)?.side === 'vijand');
    for (const w of worpen) if (w.t === 'roll') expect(w.label).not.toContain('Disadvantage');
  });

  it('bonusdoel kapel: een ondode die zijn beurt op de kapelvloer eindigt, kost het doel', () => {
    const scene = getScene('knekelhof');
    const rijen = scene.kaart.terrein.replace(/\n$/, '').split('\n');
    const gewijd: [number, number][] = [];
    rijen.forEach((r, y) => [...r].forEach((c, x) => scene.kaart.legenda[c]?.gewijd && gewijd.push([x, y])));
    const s = gevecht('knekelhof');
    expect(s.flags.kapel_vrij).toBe(true);
    const a = gewijd[0];
    const buur = gewijd.find(([p, q]) => Math.max(Math.abs(p - a[0]), Math.abs(q - a[1])) === 1)!;
    zet(s, 'gerda', a[0], a[1]);
    const skelet = s.units.find(u => u.side === 'vijand' && u.defId === 'skelet')!;
    zet(s, skelet.id, buur[0], buur[1]);
    expect(rondeUit(s).s.flags.kapel_vrij).toBe(false);
  });

  it('bonusdoel kapel: blijven de ondoden buiten, dan staat het doel na de ronde nog', () => {
    const s = gevecht('knekelhof');
    const na = rondeUit(s).s;
    expect(na.flags.kapel_vrij).toBe(true);
  });

  it('bonusdoel kapel: een oude stand zonder de vlag speelt gewoon door', () => {
    const s = gevecht('knekelhof');
    delete s.flags.kapel_vrij;
    const na = rondeUit(s).s;
    expect(na.phase).toBe('gevecht');
    expect(na.flags.kapel_vrij).toBeUndefined();
  });

  it('alleen de Knekelhof heeft het kapeldoel', () => {
    expect(gevecht('taverne').flags.kapel_vrij).toBeUndefined();
  });
});
