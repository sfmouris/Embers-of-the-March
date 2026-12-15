import { describe, expect, it } from 'vitest';
import { applyCommand, createGame, GameError, hervat, publicState, reachable, type GameState, type Command } from './index';

const run = (s: GameState, cmd: Command) => applyCommand(s, cmd).state;

function lobby(heroes = ['bram', 'mus', 'gerda', 'aelwen']) {
  let s = createGame('TEST', 42);
  heroes.forEach((h, i) => (s = run(s, { t: 'join', heroId: h, name: '', token: `tok-${h}` })));
  return s;
}

describe('lobby', () => {
  it('eerste speler is gastheer en kiest zijn held', () => {
    const s = lobby(['gerda', 'bram']);
    expect(s.players.map(p => [p.heroId, p.host])).toEqual([['gerda', true], ['bram', false]]);
  });
  it('dezelfde held kan niet twee keer', () => {
    const s = lobby(['bram']);
    expect(() => applyCommand(s, { t: 'join', heroId: 'bram', name: '', token: 'x' })).toThrow(GameError);
  });
  it('met accounts wordt de partyleider gastheer, ook als hij later instapt', () => {
    let s = createGame('TEST', 42, 'taverne', 'leider');
    s = run(s, { t: 'join', heroId: 'mus', name: '', token: 'ander:mus' });
    s = run(s, { t: 'join', heroId: 'bram', name: '', token: 'leider:bram' });
    s = run(s, { t: 'join', heroId: 'gerda', name: '', token: 'leider:gerda' });
    expect(s.players.map(p => [p.heroId, p.host, p.uid])).toEqual([['mus', false, 'ander'], ['bram', true, 'leider'], ['gerda', true, 'leider']]);
    expect(() => applyCommand(s, { t: 'start', token: 'ander:mus' })).toThrow('gastheer');
    expect(applyCommand(s, { t: 'start', token: 'leider:gerda' }).state.phase).not.toBe('lobby');
  });
  it('zonder accounts wordt wie de tafel maakte gastheer, ook als een ander eerder instapt', () => {
    let s = createGame('TEST', 42);
    s.secret.gastheer = 'sleutel';
    s = run(s, { t: 'join', heroId: 'mus', name: '', token: 'tok-mus' });
    expect(s.players[0].host).toBe(true);
    s = run(s, { t: 'join', heroId: 'bram', name: '', token: 'tok-bram', gastheer: 'sleutel' });
    s = run(s, { t: 'join', heroId: 'gerda', name: '', token: 'tok-gerda', gastheer: 'sleutel' });
    s = run(s, { t: 'join', heroId: 'aelwen', name: '', token: 'tok-aelwen', gastheer: 'fout' });
    expect(s.players.map(p => [p.heroId, p.host])).toEqual([['mus', false], ['bram', true], ['gerda', true], ['aelwen', false]]);
    expect(() => applyCommand(s, { t: 'start', token: 'tok-mus' })).toThrow('gastheer');
    expect(JSON.stringify(publicState(s))).not.toContain('sleutel');
  });
  it('alleen de gastheer start', () => {
    const s = lobby(['bram', 'mus']);
    expect(() => applyCommand(s, { t: 'start', token: 'tok-mus' })).toThrow('gastheer');
  });
  it('geheimen gaan niet mee naar schermen', async () => {
    const { publicState } = await import('./index');
    expect(JSON.stringify(publicState(lobby()))).not.toContain('tok-bram');
  });
});

describe('scherm', () => {
  it('standaard beamer op tafel, tv kan bij het maken', () => {
    expect(createGame('TEST', 1).settings.scherm).toBe('tafel');
    expect(createGame('TEST', 1, 'taverne', undefined, 'tv').settings.scherm).toBe('tv');
  });
  it('alleen de gastheer wisselt tussen tafel en tv, ook in het gevecht', () => {
    let s = lobby(['bram', 'mus']);
    expect(() => applyCommand(s, { t: 'regie', token: 'tok-mus', actie: 'scherm' })).toThrow('gastheer');
    s = run(s, { t: 'regie', token: 'tok-bram', actie: 'scherm' });
    expect(s.settings.scherm).toBe('tv');
    s = run(s, { t: 'start', token: 'tok-bram' });
    expect(s.settings.scherm).toBe('tv');
    s = run(s, { t: 'regie', token: 'tok-bram', actie: 'scherm' });
    expect(s.settings.scherm).toBe('tafel');
  });
});

describe('gevecht', () => {
  it('start met helden, vijanden, De Vos en vuur', () => {
    const s = run(lobby(), { t: 'start', token: 'tok-bram' });
    expect(s.phase).toBe('gevecht');
    expect(s.units.filter(u => u.side === 'held')).toHaveLength(4);
    expect(s.units.filter(u => u.side === 'vijand')).toHaveLength(6);
    expect(s.units.find(u => u.id === 'devos')).toBeTruthy();
    expect(s.fire.length).toBe(2);
    expect(s.round).toBe(1);
  });
  it('minder helden, minder vijanden', () => {
    const s = run(lobby(['bram', 'mus']), { t: 'start', token: 'tok-bram' });
    expect(s.units.filter(u => u.side === 'vijand')).toHaveLength(4);
  });
  it('bewegen kost meters en claimt de beurt', () => {
    let s = run(lobby(), { t: 'start', token: 'tok-bram' });
    s = run(s, { t: 'move', token: 'tok-bram', to: { x: 11, y: 14 } });
    const b = s.units.find(u => u.id === 'bram')!;
    expect([b.x, b.y]).toEqual([11, 14]);
    expect(b.turn.move).toBe(4.5);
    expect(s.activeHeroId).toBe('bram');
    expect(() => applyCommand(s, { t: 'move', token: 'tok-mus', to: { x: 12, y: 13 } })).toThrow('Bram is nog aan zet');
  });
  it('door de haard lopen kan niet', () => {
    const s = run(lobby(), { t: 'start', token: 'tok-bram' });
    const b = s.units.find(u => u.id === 'bram')!;
    expect(reachable(s, b, 9).has('14,9')).toBe(false);
  });
  it('vuurschicht gooit een d20 en raakt of mist met halve schade', () => {
    let s = run(lobby(), { t: 'start', token: 'tok-bram' });
    const r = applyCommand(s, { t: 'ability', token: 'tok-aelwen', abilityId: 'vuurschicht', targetId: 'kleerkast_1', throw: { dx: 0, dy: -1, power: 0.8 } });
    const roll = r.events.find(e => e.t === 'roll');
    expect(roll && roll.t === 'roll' && roll.dice[0].sides).toBe(20);
    expect(r.events.some(e => e.t === 'damage')).toBe(true);
    expect(r.busyMs).toBeGreaterThan(1000);
    s = r.state;
    expect(() => applyCommand(s, { t: 'ability', token: 'tok-aelwen', abilityId: 'vuurschicht', targetId: 'kleerkast_1' })).toThrow('actie is op');
  });
  it('na alle helden zijn de vijanden aan zet en begint ronde 2', () => {
    let s = run(lobby(), { t: 'start', token: 'tok-bram' });
    for (const h of ['bram', 'mus', 'gerda', 'aelwen']) s = run(s, { t: 'endTurn', token: `tok-${h}` });
    expect(s.round).toBe(2);
    expect(s.side).toBe('helden');
    expect(s.events.some(e => e.t === 'phase' && e.side === 'vijanden')).toBe(true);
    expect(s.events.some(e => e.t === 'move' && e.unitId.startsWith('huurling'))).toBe(true);
  });
  it('blussen haalt vuur weg', () => {
    let s = run(lobby(), { t: 'start', token: 'tok-bram' });
    const b = s.units.find(u => u.id === 'bram')!;
    b.x = 5; b.y = 12; // naast het vuur in de voorraadkamer
    s = run(s, { t: 'ability', token: 'tok-bram', abilityId: 'blussen', point: { x: 4, y: 12 } });
    expect(s.fire.length).toBe(0);
    expect(s.flags.brand_geblust).toBe(true);
  });
  it('inkortknop wint het gevecht met de juiste afloop', () => {
    let s = run(lobby(), { t: 'start', token: 'tok-bram' });
    s = run(s, { t: 'regie', token: 'tok-bram', actie: 'winnen' });
    expect(s.phase).toBe('afloop');
    expect(s.afloop?.result).toBe('gewonnen');
    expect(s.afloop?.tekst[0].tekst).toContain('Was onder de nagels');
  });
  it('dezelfde seed geeft dezelfde worpen', () => {
    const a = run(run(lobby(), { t: 'start', token: 'tok-bram' }), { t: 'ability', token: 'tok-aelwen', abilityId: 'vuurschicht', targetId: 'kleerkast_1' });
    const b = run(run(lobby(), { t: 'start', token: 'tok-bram' }), { t: 'ability', token: 'tok-aelwen', abilityId: 'vuurschicht', targetId: 'kleerkast_1' });
    expect(a.units).toEqual(b.units);
  });
});

describe('opslaan en verder spelen', () => {
  const bezig = () => run(lobby(), { t: 'start', token: 'tok-bram' });
  it('gastheer slaat op en stopt; daarna kan niemand meer iets', () => {
    const s = run(bezig(), { t: 'regie', token: 'tok-bram', actie: 'opslaan' });
    expect(s.bewaard).toBe(true);
    expect(s.gestopt).toBe(true);
    expect(() => applyCommand(s, { t: 'endTurn', token: 'tok-mus' })).toThrow('opgeslagen');
    expect(() => applyCommand(bezig(), { t: 'regie', token: 'tok-mus', actie: 'opslaan' })).toThrow('gastheer');
  });
  it('hervatten: helden wachten op een telefoon, de gastheersleutel maakt je gastheer', () => {
    const voor = run(bezig(), { t: 'regie', token: 'tok-bram', actie: 'opslaan' });
    let s = hervat(voor, { gastheer: 'sleutel', scherm: 'tv' });
    expect(s.gestopt).toBe(false);
    expect(s.settings.scherm).toBe('tv');
    expect(s.players.every(p => p.vrij && !p.host)).toBe(true);
    expect(s.units).toEqual(voor.units);
    expect(s.round).toBe(voor.round);
    // Oude telefoon kan niet zomaar verder
    expect(() => applyCommand(s, { t: 'endTurn', token: 'tok-mus' })).toThrow('Kies eerst');
    s = run(s, { t: 'join', heroId: 'mus', name: 'Lies', token: 'nieuw-mus' });
    expect(s.players.find(p => p.heroId === 'mus')).toMatchObject({ vrij: false, host: true, name: 'Lies' });
    s = run(s, { t: 'join', heroId: 'gerda', name: 'Scott', token: 'nieuw-gerda', gastheer: 'sleutel' });
    expect(s.players.filter(p => p.host).map(p => p.heroId)).toEqual(['gerda']);
    expect(() => applyCommand(s, { t: 'join', heroId: 'gerda', name: '', token: 'x' })).toThrow();
  });
  it('regelt muziek- en effectvolume in stappen van 20, tussen 0 en 100', () => {
    let s = lobby();
    s = run(s, { t: 'regie', token: 'tok-bram', actie: 'muziek-' });
    expect(s.settings.muziek).toBe(20);
    s = run(run(s, { t: 'regie', token: 'tok-bram', actie: 'muziek-' }), { t: 'regie', token: 'tok-bram', actie: 'muziek-' });
    expect(s.settings.muziek).toBe(0);
    for (let i = 0; i < 3; i++) s = run(s, { t: 'regie', token: 'tok-bram', actie: 'effecten+' });
    expect(s.settings.effecten).toBe(100);
    expect(() => applyCommand(s, { t: 'regie', token: 'tok-mus', actie: 'muziek+' })).toThrow('gastheer');
  });
});
