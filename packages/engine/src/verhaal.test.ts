import { afterAll, describe, expect, it } from 'vitest';
import { applyCommand, createGame, type Command, type GameState } from './index';
import { setVerhaalHook } from './game';
import { installeerVerhaal } from './verhaal';

installeerVerhaal();
afterAll(() => setVerhaalHook(null));

const HELDEN = ['bram', 'mus', 'gerda', 'aelwen'];
const run = (s: GameState, cmd: Command) => applyCommand(s, cmd).state;

function lobby(heroes = HELDEN, seed = 7) {
  let s = createGame('TEST', seed);
  for (const h of heroes) s = run(s, { t: 'join', heroId: h, name: '', token: `tok-${h}` });
  return s;
}
const host = (s: GameState) => `tok-${s.players.find(p => p.host)!.heroId}`;

/** Speelt de avond uit met een eenvoudige kiezer. Geeft het einde en het aantal stappen terug. */
function speel(seed: number, opts: { heroes?: string[]; verlies?: number; kiezer?: (opties: string[], id: string) => string } = {}) {
  let rnd = seed;
  const rand = () => ((rnd = (rnd * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  let s = lobby(opts.heroes ?? HELDEN, seed);
  s = run(s, { t: 'start', token: host(s) });
  const kies = opts.kiezer ?? ((o: string[]) => o[Math.floor(rand() * o.length)]);
  const gevechten: string[] = [];
  for (let n = 0; n < 3000; n++) {
    const st = s.verhaal!;
    if (st.klaar) return { s, einde: st.einde, gevechten, n };
    if (s.phase === 'gevecht') {
      gevechten.push(s.sceneId);
      if (rand() < (opts.verlies ?? 0)) {
        s = structuredClone(s);
        s.phase = 'afloop';
        s.afloop = { result: 'verloren', tekst: [] };
      } else s = run(s, { t: 'regie', token: host(s), actie: 'winnen' });
      continue;
    }
    if (s.phase === 'afloop') {
      s = run(s, { t: 'verhaal', token: host(s), actie: { soort: 'verder' } });
      continue;
    }
    const w = st.wacht;
    if (!w) throw new Error(`Verhaal staat stil in ${st.scene}`);
    const tok = (h: string) => `tok-${h}`;
    switch (w.t) {
      case 'keuze': {
        const o = kies(w.opties.map(x => x.id), w.id);
        if (w.vorm === 'stemming') for (const p of s.players) s = run(s, { t: 'verhaal', token: tok(p.heroId), actie: { soort: 'kies', optie: o } });
        else s = run(s, { t: 'verhaal', token: tok(w.wie), actie: { soort: 'kies', optie: o } });
        break;
      }
      case 'proef': {
        const wie = w.wie === 'iemand' ? [s.players[0].heroId] : w.wie;
        for (const h of wie) s = run(s, { t: 'verhaal', token: tok(h), actie: { soort: 'gooi' } });
        break;
      }
      case 'benoem':
        s = run(s, { t: 'verhaal', token: tok(w.wie), actie: { soort: 'noem', naam: w.voorstellen[0] } });
        break;
      case 'raadsel':
        // Eerst fout, daarna overslaan (= goed).
        if (w.fouten < 1) for (const r of w.ringen.filter(r => !w.standen[r.held])) s = run(s, { t: 'verhaal', token: tok(r.held), actie: { soort: 'ring', stand: r.standen[0] } });
        else s = run(s, { t: 'regie', token: host(s), actie: 'overslaan' });
        break;
      case 'gesprek': {
        const i = Number(kies(w.antwoorden.map(a => String(a.i)), w.id));
        s = run(s, { t: 'verhaal', token: tok(w.wie), actie: { soort: 'antwoord', i } });
        break;
      }
      case 'verder':
        s = run(s, { t: 'verhaal', token: host(s), actie: { soort: 'verder' } });
        break;
    }
  }
  throw new Error('Avond eindigt niet');
}

describe('verhaal avond 1', () => {
  it('start in de lobby-scène en gaat door naar de proloog', () => {
    let s = lobby();
    s = run(s, { t: 'start', token: host(s) });
    expect(s.phase).toBe('verhaal');
    expect(s.verhaal!.scene).toBe('proloog');
    expect(s.verhaal!.telefoon.bram?.length).toBeGreaterThan(0);
  });

  it('elke avond eindigt, ook met verloren gevechten en met twee helden', () => {
    const eindes = new Set<string>();
    for (let seed = 1; seed <= 60; seed++) {
      const r = speel(seed, { verlies: seed % 3 === 0 ? 0.4 : 0, heroes: seed % 5 === 0 ? ['gerda', 'mus'] : HELDEN });
      expect(r.einde).toBeTruthy();
      expect(r.gevechten).toContain('taverne');
      eindes.add(r.einde!);
    }
    expect([...eindes].sort()).toEqual(['einde_breek', 'einde_herstel', 'einde_rust']);
  });

  it('opslaan midden in het verhaal: de stand is gewone JSON', () => {
    const r = speel(3);
    expect(JSON.parse(JSON.stringify(r.s))).toEqual(r.s);
  });
});

describe('gastheer kiest een scène', () => {
  it('springt naar een gevecht en daarna verder met het verhaal', () => {
    let s = lobby();
    s = run(s, { t: 'start', token: host(s) });
    s = run(s, { t: 'regie', token: host(s), actie: 'naar:gevecht:smidswijk' });
    expect(s.phase).toBe('gevecht');
    expect(s.sceneId).toBe('smidswijk');
    s = run(s, { t: 'regie', token: host(s), actie: 'winnen' });
    s = run(s, { t: 'verhaal', token: host(s), actie: { soort: 'verder' } });
    expect(s.phase).toBe('verhaal');
    expect(s.verhaal!.scene).not.toBe('lobby');
  });
  it('springt naar een verhaalscène', () => {
    let s = lobby();
    s = run(s, { t: 'start', token: host(s) });
    s = run(s, { t: 'regie', token: host(s), actie: 'naar:scene:knekelhof' });
    expect(s.phase).toBe('verhaal');
    expect(s.verhaal!.scene).toBe('knekelhof');
  });
  it('gevecht diep in een tak (sterrentoren): daarna niet opnieuw vanaf het begin', () => {
    let s = lobby();
    s = run(s, { t: 'start', token: host(s) });
    s = run(s, { t: 'regie', token: host(s), actie: 'naar:gevecht:sterrentoren' });
    expect(s.phase).toBe('gevecht');
    expect(s.verhaal!.stack[0].i).toBeGreaterThan(0);
  });
  it('weg uit een lopend gevecht: speelveld leeg, leven blijft zoals het was', () => {
    let s = lobby();
    s = run(s, { t: 'start', token: host(s) });
    s = run(s, { t: 'regie', token: host(s), actie: 'naar:gevecht:smidswijk' });
    const bram = s.units.find(u => u.id === 'bram')!;
    bram.hp = 3;
    s = run(s, { t: 'regie', token: host(s), actie: 'naar:scene:knekelhof' });
    expect(s.phase).toBe('verhaal');
    expect(s.units).toEqual([]);
    expect(s.fire).toEqual([]);
    expect(s.activeHeroId).toBeNull();
    expect(s.verhaal!.hp.bram).toBe(3);
  });
});

describe('notitieboekje', () => {
  it('een bericht met een korte notitie komt zonder die notitie op de telefoon en de notitie in het boekje', () => {
    let s = createGame('TEST', 7);
    for (const h of ['bram', 'mus', 'gerda', 'aelwen']) s = applyCommand(s, { t: 'join', heroId: h, name: '', token: `tok-${h}` }).state;
    s = applyCommand(s, { t: 'start', token: 'tok-bram' }).state;
    s = applyCommand(s, { t: 'regie', token: 'tok-bram', actie: 'naar:scene:taverne_aankomst' }).state;
    const st = s.verhaal!;
    const alle = Object.values(st.telefoon).flat();
    expect(alle.length).toBeGreaterThan(0);
    expect(alle.every(b => !b.tekst.includes('>>'))).toBe(true);
    expect(st.notities?.bram).toContain('Fireheart gestolen. The Fox weet meer: The Cracked Tankard.');
  });
});
