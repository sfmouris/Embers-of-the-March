/**
 * Speelt 100 avonden (of een ander aantal) met speelbots en schrijft een rapport.
 * Gebruik: pnpm --filter @embers/speeltest potjes [aantal] [map voor potjes.json]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { speelPotje, type GevechtRapport, type PotjeRapport } from './potje';
import type { Persona } from './bot';

const HELDEN = ['bram', 'mus', 'gerda', 'aelwen'];
type P = Persona['naam'];

/** Vaste mix: grootte van de groep, wie er speelt en hoe ze spelen. Zelfde nummer = zelfde potje. */
export function opzet(i: number): { seed: number; helden: string[]; personas: P[] } {
  // Van elke 10 potjes: 1 solo, 2 duo, 3 trio, 4 voltallig.
  const n = [1, 2, 2, 3, 3, 3, 4, 4, 4, 4][i % 10];
  const begin = Math.floor(i / 10) + i;
  const helden = n === 4 ? HELDEN : Array.from({ length: n }, (_, k) => HELDEN[(begin + k * (n === 2 && i % 20 >= 10 ? 2 : 1)) % 4]);
  const stijl = Math.floor(i / 10) % 4;
  const mix: P[] = ['slim', 'beginner', 'haastig', 'voorzichtig'];
  const personas: P[] = helden.map((_, k) => (stijl === 0 ? 'slim' : stijl === 1 ? 'beginner' : mix[(i + k) % 4]));
  return { seed: 1000 + i * 7919, helden: [...new Set(helden)], personas };
}

const med = (l: number[], q = 0.5) => {
  if (!l.length) return 0;
  const s = [...l].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
};
const gem = (l: number[]) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : 0);
const min = (ms: number) => (ms / 60000).toFixed(1);
const sec = (ms: number) => Math.round(ms / 1000);
const pct = (a: number, b: number) => (b ? `${Math.round((100 * a) / b)}%` : '-');

export function rapport(potjes: PotjeRapport[]): string {
  const uit: string[] = [];
  const regel = (t = '') => uit.push(t);
  const klaar = potjes.filter(p => p.klaar);
  regel(`# Speeltest: ${potjes.length} avonden`);
  regel();
  regel(`Uitgespeeld: ${klaar.length} van ${potjes.length}. Commando's: ${potjes.reduce((a, p) => a + p.commandos, 0)}.`);
  const afw = potjes.flatMap(p => p.afwijkingen.map(a => `${a} (potje met seed ${p.seed}, ${p.helden.join('+')})`));
  regel(`Afwijkingen: ${afw.length}.`);
  for (const a of [...new Set(afw)].slice(0, 25)) regel(`- ${a}`);
  const gew = new Map<string, number>();
  for (const p of potjes) for (const g of p.geweigerd) gew.set(`${g.fout} [${g.scene}]`, (gew.get(`${g.fout} [${g.scene}]`) ?? 0) + 1);
  regel();
  regel(`Zetten die de telefoon toeliet en de server weigerde: ${[...gew.values()].reduce((a, b) => a + b, 0)}.`);
  for (const [k, n] of [...gew].sort((a, b) => b[1] - a[1]).slice(0, 20)) regel(`- ${n}x ${k}`);

  regel();
  regel('## Duur van de avond (model)');
  regel('| Helden | Potjes | Mediaan | Snelste | Langste | Scherm | Lezen | Denken | Verder-tikken | Vertelregels |');
  regel('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
  for (let n = 1; n <= 4; n++) {
    const l = klaar.filter(p => p.helden.length === n);
    if (!l.length) continue;
    regel(`| ${n} | ${l.length} | ${min(med(l.map(p => p.duurMs)))} min | ${min(Math.min(...l.map(p => p.duurMs)))} | ${min(Math.max(...l.map(p => p.duurMs)))} | ${min(med(l.map(p => p.schermMs)))} | ${min(med(l.map(p => p.leesMs)))} | ${min(med(l.map(p => p.denkMs)))} | ${Math.round(gem(l.map(p => p.verderTikken)))} | ${Math.round(gem(l.map(p => p.vertelRegels)))} |`);
  }
  const reeks = [...potjes].sort((a, b) => b.langsteReeks.regels - a.langsteReeks.regels)[0]?.langsteReeks;
  if (reeks) regel(`\nLangste stuk verteltekst zonder dat iemand iets doet: ${reeks.regels} regels (${reeks.tekens} tekens) in ${reeks.scene}.`);
  const perScene = new Map<string, number[]>();
  for (const p of potjes) {
    const tel = new Map<string, number>();
    for (const s of p.scenes) tel.set(s.id, Math.max(tel.get(s.id) ?? 0, 0) + s.regels);
    void tel;
  }
  void perScene;

  regel();
  regel('## Gevechten');
  regel('| Gevecht | Helden | Keer | Gewonnen | Rondes | Duur | Wacht tussen beurten (mediaan / p90) | Na Einde beurt kijken (mediaan / p90) | Lege beurten | Eerst lopen | Keer neer per held | Gemiste beurten | Raak | 3+ missers op rij |');
  regel('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
  const alle = potjes.flatMap(p => p.gevechten);
  const ids = [...new Set(alle.map(g => g.id))];
  for (const id of ids) {
    for (let n = 1; n <= 4; n++) {
      const l = alle.filter(g => g.id === id && g.helden === n);
      if (!l.length) continue;
      const b = l.reduce((a, g) => a + g.beurten, 0);
      regel(`| ${id} | ${n} | ${l.length} | ${pct(l.filter(g => g.uitslag === 'gewonnen').length, l.length)} | ${med(l.map(g => g.rondes))} | ${min(med(l.map(g => g.duurMs)))} min | ${sec(med(l.flatMap(g => g.wachtMs)))} s / ${sec(med(l.flatMap(g => g.wachtMs), 0.9))} s | ${sec(med(l.flatMap(g => g.tussenMs)))} s / ${sec(med(l.flatMap(g => g.tussenMs), 0.9))} s | ${pct(l.reduce((a, g) => a + g.legeBeurten, 0), b)} | ${pct(l.reduce((a, g) => a + g.startZonderDoel, 0), b)} | ${(gem(l.map(g => g.neer)) / n).toFixed(2)} | ${pct(l.reduce((a, g) => a + g.gemisteBeurten, 0), b + l.reduce((a, g) => a + g.gemisteBeurten, 0))} | ${pct(l.reduce((a, g) => a + g.raak, 0), l.reduce((a, g) => a + g.aanvallen, 0))} | ${pct(l.filter(g => g.misReeks >= 3).length, l.length)} |`);
    }
  }

  regel();
  regel('## Hoe de groep speelt');
  regel('| Stijl | Potjes | Gevechten gewonnen | Lege beurten | Keer neer per gevecht | Duur avond |');
  regel('| --- | --- | --- | --- | --- | --- |');
  const stijlVan = (p: PotjeRapport) => (new Set(p.personas).size === 1 ? p.personas[0] : 'gemengd');
  for (const st of ['slim', 'beginner', 'gemengd']) {
    const l = potjes.filter(p => stijlVan(p) === st);
    const g = l.flatMap(p => p.gevechten);
    if (!l.length) continue;
    regel(`| ${st} | ${l.length} | ${pct(g.filter(x => x.uitslag === 'gewonnen').length, g.length)} | ${pct(g.reduce((a, x) => a + x.legeBeurten, 0), g.reduce((a, x) => a + x.beurten, 0))} | ${gem(g.map(x => x.neer)).toFixed(2)} | ${min(med(l.filter(p => p.klaar).map(p => p.duurMs)))} min |`);
  }

  regel();
  regel('## Inbreng per held in het verhaal (gemiddeld per avond, groep van 4)');
  regel('| Held | Eigen keuzes | Stemmen | Worpen | Gesprekken | Namen | Berichten | waarvan voor iedereen | Tekens |');
  regel('| --- | --- | --- | --- | --- | --- | --- | --- | --- |');
  const vier = klaar.filter(p => p.helden.length === 4);
  for (const h of HELDEN) {
    const i = vier.map(p => p.inbreng[h]);
    regel(`| ${h} | ${gem(i.map(x => x.keuze)).toFixed(1)} | ${gem(i.map(x => x.stem)).toFixed(1)} | ${gem(i.map(x => x.proef)).toFixed(1)} | ${gem(i.map(x => x.gesprek)).toFixed(1)} | ${gem(i.map(x => x.benoem)).toFixed(1)} | ${gem(vier.map(p => p.berichten[h]?.n ?? 0)).toFixed(0)} | ${gem(vier.map(p => p.berichten[h]?.groep ?? 0)).toFixed(0)} | ${gem(vier.map(p => p.berichten[h]?.tekens ?? 0)).toFixed(0)} |`);
  }

  regel();
  regel('## Proeven');
  const pr = new Map<string, { n: number; ok: number }>();
  for (const p of potjes) for (const x of p.proeven) {
    const k = `${x.vaardigheid} DC ${x.dc}${x.groep ? ' (groep)' : ''}`;
    const v = pr.get(k) ?? { n: 0, ok: 0 };
    v.n++;
    if (x.gelukt) v.ok++;
    pr.set(k, v);
  }
  for (const [k, v] of [...pr].sort()) regel(`- ${k}: ${pct(v.ok, v.n)} gelukt (${v.n} worpen)`);
  regel(`- Raadsel: gemiddeld ${gem(klaar.map(p => p.raadselFouten)).toFixed(2)} foute pogingen per avond.`);
  regel(`- Heroic Inspiration: gemiddeld ${gem(klaar.map(p => p.inspiratie)).toFixed(1)} keer per avond.`);

  regel();
  regel('## Eindes');
  const ein = new Map<string, number>();
  for (const p of klaar) ein.set(p.einde ?? 'geen', (ein.get(p.einde ?? 'geen') ?? 0) + 1);
  for (const [k, v] of ein) regel(`- ${k}: ${v}`);
  const routes = new Map<string, number>();
  for (const p of klaar) for (const id of new Set(p.gevechten.map(g => g.id))) routes.set(id, (routes.get(id) ?? 0) + 1);
  regel(`\nGevechten per avond: ${gem(klaar.map(p => p.gevechten.length)).toFixed(1)}. Hoe vaak een gevecht voorkwam: ${[...routes].map(([k, v]) => `${k} ${v}`).join(', ')}.`);
  return uit.join('\n');
}

const isMain = process.argv[1]?.endsWith('honderd.ts');
if (isMain) {
  const aantal = Number(process.argv[2] ?? 100);
  const map = process.argv[3] ?? join(process.cwd(), 'rapport');
  const potjes: PotjeRapport[] = [];
  const t0 = Date.now();
  for (let i = 0; i < aantal; i++) potjes.push(speelPotje(opzet(i)));
  mkdirSync(map, { recursive: true });
  writeFileSync(join(map, 'potjes.json'), JSON.stringify(potjes));
  const md = rapport(potjes);
  writeFileSync(join(map, 'potjes.md'), md);
  console.log(md);
  console.log(`\n(${aantal} avonden in ${((Date.now() - t0) / 1000).toFixed(1)} s, rapport in ${map})`);
}
export type { GevechtRapport };
