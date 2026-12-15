import { describe, expect, it } from 'vitest';
import { getVaardigheid } from '@embers/content';
import { applyCommand, createGame, doelenVoor, doelInfo, type Command, type GameState } from './index';

const run = (s: GameState, cmd: Command) => applyCommand(s, cmd).state;
function start() {
  let s = createGame('TEST', 42);
  for (const h of ['bram', 'mus', 'gerda', 'aelwen']) s = run(s, { t: 'join', heroId: h, name: '', token: `tok-${h}` });
  return run(s, { t: 'start', token: 'tok-bram' });
}
const unit = (s: GameState, id: string) => s.units.find(u => u.id === id)!;

describe('doelkeuze (telefoon en beamer rekenen zoals de server)', () => {
  it('K2 ligt binnen het bereik van de handbijl, ook al is het 5 vakken schuin', () => {
    const s = start();
    const bram = unit(s, 'bram');
    const k2 = unit(s, 'kleerkast_2');
    expect([bram.x, bram.y, k2.x, k2.y]).toEqual([14, 14, 10, 11]);
    const info = doelInfo(s, bram, getVaardigheid('handbijl'), k2);
    expect(info.afstand).toBe(6);
    expect(info.reden).toBeNull();
    expect(info.pantser).toBe(12);
    // De server rekent met dezelfde dekking als de telefoon toont.
    const r = applyCommand(s, { t: 'ability', token: 'tok-bram', abilityId: 'handbijl', targetId: 'kleerkast_2', throw: { dx: 0, dy: -1, power: 0.6 } });
    const roll = r.state.events.find(e => e.t === 'roll' && e.kind === 'aanval');
    expect(roll && roll.t === 'roll' ? roll.vs : undefined).toBe(info.pantser + info.dekking);
  });
  it('elk doel dat de telefoon als geldig toont, neemt de server aan', () => {
    const s = start();
    for (const [hero, abil] of [['bram', 'handbijl'], ['mus', 'korte_boog'], ['aelwen', 'vuurschicht']] as const) {
      const u = unit(s, hero);
      for (const d of doelenVoor(s, u, getVaardigheid(abil))) {
        const cmd: Command = { t: 'ability', token: `tok-${hero}`, abilityId: abil, targetId: d.unit.id, throw: { dx: 0, dy: -1, power: 0.6 } };
        if (d.reden) expect(() => applyCommand(s, cmd)).toThrow();
        else expect(() => applyCommand(s, cmd)).not.toThrow();
      }
    }
  });
});
