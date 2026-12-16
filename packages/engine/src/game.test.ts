import { describe, expect, it } from 'vitest';
import { applyCommand, createGame, GameError, hervat, ongelezen, publicState, reachable, sluipKans, type GameState, type Command } from './index';
import { getVaardigheid } from '@embers/content';

const run = (s: GameState, cmd: Command) => applyCommand(s, cmd).state;

function lobby(heroes = ['bram', 'mus', 'gerda', 'aelwen']) {
  let s = createGame('TEST', 42);
  heroes.forEach((h, i) => (s = run(s, { t: 'join', heroId: h, name: '', token: `tok-${h}` })));
  return s;
}

/** Gevecht gestart en iedereen heeft Initiative gegooid. Wie aan zet is hangt van de worpen af. */
function vecht(heroes?: string[]) {
  let s = run(lobby(heroes), { t: 'start', token: 'tok-bram' });
  for (const h of s.units.filter(u => u.side === 'held')) s = run(s, { t: 'initiatief', token: `tok-${h.id}` });
  return s;
}

/** Gevecht waarin de helden vóór alle vijanden gaan (Bram, Mus, Gerda, Aelwen): vaste posities. */
function vechtHeldenEerst(): GameState {
  const s = structuredClone(run(lobby(), { t: 'start', token: 'tok-bram' }));
  s.init = { ...s.init, bram: 40, mus: 39, gerda: 38, aelwen: 37 };
  return run(s, { t: 'regie', token: 'tok-bram', actie: 'initiatief' });
}

/** Zet een held aan zet (voor tests die één held iets laten doen). */
function aanZet(s: GameState, id: string): GameState {
  const t = structuredClone(s);
  t.activeHeroId = id;
  t.activeId = id;
  t.beurt = t.order!.indexOf(id);
  t.side = 'helden';
  return t;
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
  it('casten zet alleen de gastheer aan en uit', () => {
    let s = lobby(['bram', 'mus']);
    expect(() => applyCommand(s, { t: 'regie', token: 'tok-mus', actie: 'casten' })).toThrow('gastheer');
    s = run(s, { t: 'regie', token: 'tok-bram', actie: 'casten' });
    expect(s.settings.casten).toBe(true);
    s = run(s, { t: 'regie', token: 'tok-bram', actie: 'casten' });
    expect(s.settings.casten).toBe(false);
  });
});

describe('gevecht', () => {
  it('start met helden, vijanden, De Vos en vuur, en wacht op Initiative', () => {
    const s = run(lobby(), { t: 'start', token: 'tok-bram' });
    expect(s.phase).toBe('gevecht');
    expect(s.units.filter(u => u.side === 'held')).toHaveLength(4);
    expect(s.units.filter(u => u.side === 'vijand')).toHaveLength(6);
    expect(s.units.find(u => u.id === 'devos')).toBeTruthy();
    expect(s.fire.length).toBe(2);
    expect(s.initWacht).toBe(true);
    expect(s.round).toBe(0);
    expect(() => applyCommand(s, { t: 'endTurn', token: 'tok-mus' })).toThrow('Initiative');
  });
  it('minder helden, minder vijanden (twee helden: twee Sellswords en een Thug)', () => {
    const s = run(lobby(['bram', 'mus']), { t: 'start', token: 'tok-bram' });
    expect(s.units.filter(u => u.side === 'vijand')).toHaveLength(3);
  });
  it('na alle Initiative-worpen: één volgorde, helden en vijanden door elkaar, precies één aan zet', () => {
    const s = vecht();
    expect(s.initWacht).toBe(false);
    expect(s.round).toBe(1);
    expect(s.order).toHaveLength(10);
    const init = s.init!;
    for (let i = 1; i < s.order!.length; i++) expect(init[s.order![i - 1]]).toBeGreaterThanOrEqual(init[s.order![i]]);
    // Zelfde soort vijand, zelfde worp
    const h = s.units.filter(u => u.defId === 'huurling').map(u => init[u.id]);
    expect(new Set(h).size).toBe(1);
    expect(s.activeHeroId).toBeTruthy();
    const ander = s.units.find(u => u.side === 'held' && u.id !== s.activeHeroId)!;
    expect(() => applyCommand(s, { t: 'endTurn', token: `tok-${ander.id}` })).toThrow('beurt van');
  });
  it('twee keer Initiative gooien kan niet; gastheer kan de rest laten gooien', () => {
    let s = run(lobby(), { t: 'start', token: 'tok-bram' });
    s = run(s, { t: 'initiatief', token: 'tok-mus', throw: { dx: 0, dy: -1, power: 1 } });
    expect(() => applyCommand(s, { t: 'initiatief', token: 'tok-mus' })).toThrow('al gegooid');
    s = run(s, { t: 'regie', token: 'tok-bram', actie: 'initiatief' });
    expect(s.initWacht).toBe(false);
    expect(Object.keys(s.init!).length).toBe(10);
  });
  it('vijanden voor de eerste held spelen meteen hun beurt', () => {
    const s = vecht();
    const eerste = s.order!.indexOf(s.activeHeroId!);
    const ervoor = s.order!.slice(0, eerste).filter(id => !id.startsWith('devos'));
    for (const id of ervoor) expect(s.events.some(e => e.t === 'turn' && e.unitId === id)).toBe(true);
  });
  it('bewegen kost meters', () => {
    let s = aanZet(vechtHeldenEerst(), 'bram');
    s = run(s, { t: 'move', token: 'tok-bram', to: { x: 11, y: 14 } });
    const b = s.units.find(u => u.id === 'bram')!;
    expect([b.x, b.y]).toEqual([11, 14]);
    expect(b.turn.move).toBe(4.5);
    expect(() => applyCommand(s, { t: 'move', token: 'tok-mus', to: { x: 12, y: 13 } })).toThrow('beurt van Bram');
  });
  it('door de haard lopen kan niet', () => {
    const s = vechtHeldenEerst();
    const b = s.units.find(u => u.id === 'bram')!;
    expect(reachable(s, b, 9).has('14,9')).toBe(false);
  });
  it('vuurschicht gooit een d20 en raakt of mist met halve schade', () => {
    let s = aanZet(vechtHeldenEerst(), 'aelwen');
    const r = applyCommand(s, { t: 'ability', token: 'tok-aelwen', abilityId: 'vuurschicht', targetId: 'kleerkast_1', throw: { dx: 0, dy: -1, power: 0.8 } });
    const roll = r.events.find(e => e.t === 'roll');
    expect(roll && roll.t === 'roll' && roll.dice[0].sides).toBe(20);
    expect(r.events.some(e => e.t === 'damage')).toBe(true);
    expect(r.busyMs).toBeGreaterThan(1000);
    s = r.state;
    expect(() => applyCommand(s, { t: 'ability', token: 'tok-aelwen', abilityId: 'vuurschicht', targetId: 'kleerkast_1' })).toThrow('actie is op');
  });
  it('na de laatste in de volgorde begint ronde 2', () => {
    let s = vecht();
    for (let i = 0; i < 4 && s.round === 1 && s.phase === 'gevecht'; i++) s = run(s, { t: 'endTurn', token: `tok-${s.activeHeroId}` });
    expect(s.round).toBe(2);
    expect(s.events.some(e => e.t === 'move' && e.unitId.startsWith('huurling'))).toBe(true);
  });
  it('Wacht even schuift je één plek op, maar alleen aan het begin van je beurt', () => {
    let s = vecht();
    const wie = s.activeHeroId!;
    const plek = s.order!.indexOf(wie);
    s = run(s, { t: 'wacht', token: `tok-${wie}` });
    expect(s.order!.indexOf(wie)).toBeGreaterThan(plek);
    let t = aanZet(vechtHeldenEerst(), 'bram');
    t = run(t, { t: 'move', token: 'tok-bram', to: { x: 11, y: 14 } });
    expect(() => applyCommand(t, { t: 'wacht', token: 'tok-bram' })).toThrow('begin van je beurt');
  });
  it('gastheer kan de held die aan zet is overslaan', () => {
    let s = vecht();
    const wie = s.activeHeroId!;
    s = run(s, { t: 'regie', token: 'tok-bram', actie: 'vijandbeurt' });
    expect(s.activeHeroId).not.toBe(wie);
  });
  it('Potion of Healing: ook voor The Fox, als Bonus Action, twee per gevecht', () => {
    let s = aanZet(vechtHeldenEerst(), 'bram');
    const fox = s.units.find(u => u.id === 'devos')!;
    const b = s.units.find(u => u.id === 'bram')!;
    b.x = fox.x; b.y = fox.y + 1;
    fox.hp = 1;
    s = run(s, { t: 'ability', token: 'tok-bram', abilityId: 'drankje', targetId: 'devos' });
    expect(s.units.find(u => u.id === 'devos')!.hp).toBeGreaterThan(1);
    expect(s.units.find(u => u.id === 'bram')!.turn.bonus).toBe(0);
  });
  it('wie opstaat voor zijn plek in de volgorde, speelt die beurt nog', () => {
    let s = aanZet(vechtHeldenEerst(), 'bram');
    const b = s.units.find(u => u.id === 'bram')!;
    const m = s.units.find(u => u.id === 'mus')!;
    m.x = b.x + 1; m.y = b.y;
    m.hp = 0; m.down = true; m.turn.done = true;
    s = run(s, { t: 'ability', token: 'tok-bram', abilityId: 'drankje', targetId: 'mus' });
    const m2 = s.units.find(u => u.id === 'mus')!;
    expect(m2.down).toBe(false);
    expect(m2.turn.done).toBe(false);
  });
  it('blussen haalt vuur weg', () => {
    let s = aanZet(vechtHeldenEerst(), 'bram');
    const b = s.units.find(u => u.id === 'bram')!;
    b.x = 5; b.y = 12; // naast het vuur in de voorraadkamer
    s = run(s, { t: 'ability', token: 'tok-bram', abilityId: 'blussen', point: { x: 4, y: 12 } });
    expect(s.fire.length).toBe(0);
    expect(s.flags.brand_geblust).toBe(true);
  });
  it('inkortknop wint het gevecht met de juiste afloop', () => {
    let s = vecht();
    s = run(s, { t: 'regie', token: 'tok-bram', actie: 'winnen' });
    expect(s.phase).toBe('afloop');
    expect(s.afloop?.result).toBe('gewonnen');
    expect(s.afloop?.tekst[0].tekst).toContain('Was onder de nagels');
  });
  it('dezelfde seed geeft dezelfde worpen', () => {
    const a = run(aanZet(vechtHeldenEerst(), 'aelwen'), { t: 'ability', token: 'tok-aelwen', abilityId: 'vuurschicht', targetId: 'kleerkast_1' });
    const b = run(aanZet(vechtHeldenEerst(), 'aelwen'), { t: 'ability', token: 'tok-aelwen', abilityId: 'vuurschicht', targetId: 'kleerkast_1' });
    expect(a.units).toEqual(b.units);
  });
  it('oude stand zonder volgorde krijgt er een zodra iemand iets doet', () => {
    const s = vecht();
    const oud = structuredClone(s);
    delete oud.order;
    oud.activeHeroId = null;
    const n = run(oud, { t: 'regie', token: 'tok-bram', actie: 'vijandbeurt' });
    expect(n.order?.length).toBe(10);
  });
});

describe('verteltekst wacht op de gastheer', () => {
  it('Verder klikt één tekst door, alles slaat de rest over; alleen de gastheer', () => {
    let s = run(lobby(), { t: 'start', token: 'tok-bram' });
    const wacht = ongelezen(s);
    expect(wacht.length).toBeGreaterThan(0);
    expect(() => applyCommand(s, { t: 'gelezen', token: 'tok-mus' })).toThrow('gastheer');
    s = run(s, { t: 'gelezen', token: 'tok-bram' });
    expect(ongelezen(s).length).toBe(wacht.length - 1);
    s = run(s, { t: 'gelezen', token: 'tok-bram', alles: true });
    expect(ongelezen(s).length).toBe(0);
  });
  it('oude stand zonder gelezen: oude tekst telt als gelezen', () => {
    const s = run(lobby(), { t: 'start', token: 'tok-bram' });
    const oud = structuredClone(s);
    delete oud.gelezen;
    const n = run(oud, { t: 'regie', token: 'tok-bram', actie: 'muziek+' });
    expect(ongelezen(n).length).toBe(0);
  });
});

describe('opslaan en verder spelen', () => {
  const bezig = () => vecht();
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

describe('Sparrow: Steady Aim', () => {
  it('alleen zonder te bewegen; daarna Speed 0 en Advantage met Sneak Attack op de boog', () => {
    let s = aanZet(vechtHeldenEerst(), 'mus');
    const mus = () => s.units.find(u => u.id === 'mus')!;
    const doel = s.units.find(u => u.side === 'vijand' && !u.dead)!;
    // Niemand naast het doel en Sparrow ver weg: zonder mikken geen Sneak Attack.
    s = structuredClone(s);
    for (const u of s.units) if (u.side !== 'vijand' && u.id !== 'mus') { u.x = 0; u.y = 0; }
    expect(sluipKans(s, mus(), getVaardigheid('korte_boog'), doel)).toBe(false);
    s = run(s, { t: 'ability', token: 'tok-mus', abilityId: 'gericht_mikken' });
    expect(mus().turn.move).toBe(0);
    expect(mus().turn.mikken).toBe(true);
    expect(sluipKans(s, mus(), getVaardigheid('korte_boog'), doel)).toBe(adjacentFoe(s) ? false : true);
    expect(() => applyCommand(s, { t: 'ability', token: 'tok-mus', abilityId: 'gericht_mikken' })).toThrow();
  });
  it('na lopen kan mikken niet meer', () => {
    let s = aanZet(vechtHeldenEerst(), 'mus');
    const mus = s.units.find(u => u.id === 'mus')!;
    const plek = [...reachable(s, mus, mus.turn.move).keys()].find(k => k !== `${mus.x},${mus.y}`)!;
    const [x, y] = plek.split(',').map(Number);
    s = run(s, { t: 'move', token: 'tok-mus', to: { x, y } });
    expect(() => applyCommand(s, { t: 'ability', token: 'tok-mus', abilityId: 'gericht_mikken' })).toThrow('bewogen');
  });
});

function adjacentFoe(s: GameState) {
  const m = s.units.find(u => u.id === 'mus')!;
  return s.units.some(u => u.side === 'vijand' && !u.dead && Math.max(Math.abs(u.x - m.x), Math.abs(u.y - m.y)) === 1);
}

describe('Heroic Inspiration', () => {
  const schiet = (s: GameState, seed: number) => {
    const t = structuredClone(s);
    t.rng = seed;
    return applyCommand(t, { t: 'ability', token: 'tok-aelwen', abilityId: 'vuurschicht', targetId: 'kleerkast_1' });
  };
  const worpen = (r: ReturnType<typeof applyCommand>) => r.events.filter(e => e.t === 'roll' && e.kind === 'aanval').map(e => (e.t === 'roll' ? e : null)!);
  const zoek = (s: GameState, past: (r: ReturnType<typeof applyCommand>) => boolean) => {
    for (let seed = 1; seed < 4000; seed++) {
      const r = schiet(s, seed);
      if (past(r)) return r;
    }
    throw new Error('geen passende worp gevonden');
  };

  it('een 20 op de d20 geeft Heroic Inspiration', () => {
    const s = aanZet(vechtHeldenEerst(), 'aelwen');
    const r = zoek(s, x => worpen(x)[0].dice[0].value === 20);
    expect(r.state.inspiratie).toEqual(['aelwen']);
    expect(r.events.some(e => e.t === 'toast' && e.kop === 'Heroic Inspiration')).toBe(true);
  });
  it('heb je het al, dan gaat het naar een maat', () => {
    const s = aanZet(vechtHeldenEerst(), 'aelwen');
    s.inspiratie = ['aelwen'];
    const r = zoek(s, x => worpen(x)[0].dice[0].value === 20);
    expect(r.state.inspiratie).toEqual(['aelwen', 'bram']);
  });
  it('een misser gaat één keer over en dan is het op', () => {
    const s = aanZet(vechtHeldenEerst(), 'aelwen');
    s.inspiratie = ['aelwen'];
    const r = zoek(s, x => ['mis', 'blunder'].includes(worpen(x)[0].outcome ?? ''));
    const w = worpen(r);
    expect(w).toHaveLength(2);
    // Alleen de tweede worp telt: de held houdt het niet over, tenzij die tweede worp zelf een 20 is.
    expect(r.state.inspiratie).toEqual(w[1].dice[0].value === 20 ? ['aelwen'] : []);
    expect(r.state.units.find(u => u.id === 'aelwen')!.lastRoll?.outcome).toBe(w[1].outcome);
  });
  it('zonder Heroic Inspiration blijft een misser een misser', () => {
    const s = aanZet(vechtHeldenEerst(), 'aelwen');
    const r = zoek(s, x => ['mis', 'blunder'].includes(worpen(x)[0].outcome ?? ''));
    expect(worpen(r)).toHaveLength(1);
  });
});
