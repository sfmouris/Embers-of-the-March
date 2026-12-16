import { describe, expect, it } from 'vitest';
import { getScene } from '@embers/content';
import { applyCommand, createGame } from './index';
import { extraLeven, gewicht, schaalGroep, VOL } from './schaal';

function start(helden: string[], scene = 'taverne') {
  let s = createGame('T', 7, scene);
  for (const h of helden) s = applyCommand(s, { t: 'join', heroId: h, name: h, token: `t-${h}` }).state;
  return applyCommand(s, { t: 'start', token: `t-${helden[0]}` }).state;
}
const vijanden = (helden: string[], scene = 'taverne') => start(helden, scene).units.filter(u => u.side === 'vijand');

describe('schalen naar het aantal helden', () => {
  it('vier helden krijgen het gevecht zoals het geschreven is', () => {
    const v = vijanden(['bram', 'mus', 'gerda', 'aelwen']);
    expect(v.map(u => u.id).sort()).toEqual(getScene('taverne').vijanden.map(x => x.id).sort());
    expect(v.every(u => u.kracht === undefined && !u.minder)).toBe(true);
  });

  it('een held alleen staat in de taverne tegenover twee Sellswords, zonder Thug', () => {
    expect(vijanden(['aelwen']).map(u => u.defId).sort()).toEqual(['huurling', 'huurling_devos']);
  });

  it('het gewicht per held blijft bij elk aantal helden in de buurt van dat van vier', () => {
    for (const id of ['taverne', 'riool', 'knekelhof', 'smidswijk', 'sterrentoren', 'grot_voorhal', 'grot_ysolde']) {
      const lijst = getScene(id).vijanden.filter(v => v.als.length === 0);
      const perHeld = lijst.reduce((a, v) => a + gewicht(v.monster), 0) / VOL;
      for (let n = 1; n < VOL; n++) {
        const g = schaalGroep(lijst, n);
        // Gewicht na verzwakken: leven maal het deel van de aanvallen dat overblijft.
        const som = g.reduce((a, x) => a + gewicht(x.v.monster) * x.leven * (x.minder ? 0.5 : 1), 0);
        expect(som / n / perHeld, `${id} met ${n}`).toBeLessThanOrEqual(1.35);
        expect(g.length, `${id} met ${n}`).toBeGreaterThan(0);
      }
    }
  });

  it('een zware vijand met een naam blijft staan, maar zwakker', () => {
    const roet = vijanden(['bram'], 'smidswijk').find(u => u.id === 'roet')!;
    expect(roet.maxHp).toBeLessThan(52);
    expect(roet.meervoudig).toBe(1);
  });

  it('een kleine groep krijgt extra leven, een volle niet', () => {
    expect(extraLeven(1)).toBeGreaterThan(extraLeven(2));
    expect(extraLeven(4)).toBe(0);
    expect(start(['aelwen']).units.find(u => u.id === 'aelwen')!.maxHp).toBe(17 + extraLeven(1));
  });
});
