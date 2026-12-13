import { describe, expect, it } from 'vitest';
import { attackRoll, parseDice, rollD20, rollDice, savingThrow, averageDice, gridDistance } from './index';

const seq = (...vals: number[]) => { let i = 0; return () => vals[i++ % vals.length]; };

describe('dobbelstenen', () => {
  it('leest uitdrukkingen', () => {
    expect(parseDice('2d6+3')).toEqual({ count: 2, sides: 6, bonus: 3 });
    expect(parseDice('d20')).toEqual({ count: 1, sides: 20, bonus: 0 });
    expect(parseDice('3d8-1')).toEqual({ count: 3, sides: 8, bonus: -1 });
    expect(parseDice('4')).toEqual({ count: 0, sides: 6, bonus: 4 });
    expect(() => parseDice('1d7')).toThrow();
  });
  it('verdubbelt stenen bij kritiek, niet de bonus', () => {
    const r = rollDice('1d8+3', seq(0.99), { crit: true });
    expect(r.dice.length).toBe(2);
    expect(r.total).toBe(8 + 8 + 3);
  });
  it('voegt extra stenen toe (sluipaanval)', () => {
    const r = rollDice('1d6+3', seq(0), { extra: ['2d6'] });
    expect(r.dice.length).toBe(3);
    expect(r.total).toBe(3 + 3);
  });
  it('gemiddelde', () => expect(averageDice('2d6+3')).toBe(10));
});

describe('d20', () => {
  it('voordeel houdt de hoogste', () => {
    const r = rollD20(seq(0.1, 0.9), 'voordeel');
    expect(r.natural).toBe(19);
    expect(r.dice.filter(d => d.dropped).length).toBe(1);
  });
  it('nadeel houdt de laagste', () => expect(rollD20(seq(0.1, 0.9), 'nadeel').natural).toBe(3));
  it('halfling gooit een 1 opnieuw', () => expect(rollD20(seq(0, 0.5), null, true).natural).toBe(11));
  it('1 mist altijd, 20 raakt altijd', () => {
    expect(attackRoll(seq(0), 99, 5).outcome).toBe('blunder');
    expect(attackRoll(seq(0.99), -10, 30).outcome).toBe('kritiek');
  });
  it('kampioen raakt kritiek vanaf 19', () => expect(attackRoll(seq(0.9), 5, 30, { critFrom: 19 }).outcome).toBe('kritiek'));
  it('reddingsworp', () => expect(savingThrow(seq(0.5), 2, 13).success).toBe(true));
  it('afstand telt schuin als 1,5 m', () => expect(gridDistance({ x: 0, y: 0 }, { x: 3, y: 2 })).toBe(4.5));
});
