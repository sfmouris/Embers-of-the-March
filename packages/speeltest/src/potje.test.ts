import { describe, expect, it } from 'vitest';
import { opzet } from './honderd';
import { speelPotje } from './potje';

/**
 * Rooktest: twintig hele avonden met speelbots (elke groepsgrootte, elke speelstijl).
 * De volle ronde van 100 avonden met cijfers draai je met `pnpm --filter @embers/speeltest potjes`.
 */
describe('speelbots spelen de avond uit', () => {
  const potjes = Array.from({ length: 20 }, (_, i) => speelPotje(opzet(i * 5)));

  it('elke avond haalt een einde', () => {
    for (const p of potjes) {
      expect(p.klaar, `seed ${p.seed} (${p.helden.join(', ')})`).toBe(true);
      expect(p.einde, `seed ${p.seed}`).toBeTruthy();
    }
  });

  it('de server weigert geen zet die de telefoon aanbiedt', () => {
    for (const p of potjes) expect(p.geweigerd, `seed ${p.seed}`).toEqual([]);
  });

  it('de stand blijft heel: geen dubbele vakken, leven in bereik, geen kapotte tekst', () => {
    for (const p of potjes) expect(p.afwijkingen, `seed ${p.seed}`).toEqual([]);
  });

  it('zelfde nummer geeft hetzelfde potje', () => {
    const a = speelPotje(opzet(3)), b = speelPotje(opzet(3));
    expect(a.commandos).toBe(b.commandos);
    expect(a.einde).toBe(b.einde);
    expect(a.duurMs).toBe(b.duurMs);
  });

  it('elke held krijgt in een volle groep iets te beslissen', () => {
    for (const p of potjes.filter(x => x.helden.length === 4)) {
      for (const h of p.helden) {
        const i = p.inbreng[h];
        expect(i.keuze + i.stem + i.proef + i.gesprek + i.benoem + i.ring, `seed ${p.seed}, ${h}`).toBeGreaterThan(0);
      }
    }
  });
});
