/**
 * Controle van het draaiboek. Draai met: npx tsx packages/content/scripts/controleer-verhaal.ts [map]
 * Standaardmap: packages/content/data/avond-1
 *
 * 1. Elk bestand past in het schema (Zod).
 * 2. De boom klopt: elke verwijzing bestaat, geen doodlopende gesprekken,
 *    geen vlag die gelezen maar nooit gezet wordt, elke scène is bereikbaar.
 * Fouten stoppen de bouw. Waarschuwingen niet.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseAllDocuments } from "yaml";
import { z } from "zod";
import * as S from "../src/verhaal-schema";

export const STANDAARD_MAP = join(dirname(fileURLToPath(import.meta.url)), "..", "data", "avond-1");

/** Leest en controleert het draaiboek. Gooit niets; fouten en waarschuwingen komen terug. */
export function controleerVerhaal(map: string = STANDAARD_MAP) {
const fouten: string[] = [];
const waarschuwingen: string[] = [];
const fout = (m: string) => fouten.push(m);
const let_op = (m: string) => waarschuwingen.push(m);

/** Monsters die de bouwthread al in data/monsters heeft. */
const EXTERNE_MONSTERS = new Set(["bandit", "tough", "cultist"]);
const SPECIAAL_KNOOP = "einde";

function lijstBestanden(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? lijstBestanden(p) : p.endsWith(".yaml") ? [p] : [];
  });
}

function laad<T>(bestand: string, schema: z.ZodType<T>): T[] {
  const uit: T[] = [];
  for (const doc of parseAllDocuments(readFileSync(bestand, "utf8"))) {
    if (doc.errors.length) { fout(`${bestand}: YAML-fout ${doc.errors[0].message}`); continue; }
    const js = doc.toJS();
    if (js == null) continue;
    for (const item of Array.isArray(js) ? js : [js]) {
      const r = schema.safeParse(item);
      if (!r.success) {
        for (const i of r.error.issues.slice(0, 5)) fout(`${relative(map, bestand)} [${item?.id ?? "?"}] ${i.path.join(".")}: ${i.message}`);
      } else uit.push(r.data);
    }
  }
  return uit;
}

const schemaPerMap: Record<string, z.ZodType<any>> = {
  scenes: S.Scene, gesprekken: S.Gesprek, gevechten: S.Gevechtopzet, monsters: S.Monsterverhaal,
  uitleg: S.Uitlegstap, eindes: S.Einde, helden: S.Heldverhaal,
};
const data: Record<string, any[]> = Object.fromEntries(Object.keys(schemaPerMap).map((k) => [k, []]));
data.personages = []; data.vlaggen = [];
for (const b of lijstBestanden(map)) {
  const rel = relative(map, b);
  const top = rel.split(/[\\/]/)[0];
  if (top === "personages.yaml") data.personages.push(...laad(b, S.Personage));
  else if (top === "vlaggen.yaml") data.vlaggen.push(...laad(b, S.Vlag));
  else if (schemaPerMap[top]) data[top].push(...laad(b, schemaPerMap[top]));
  else let_op(`${rel}: onbekende map, overgeslagen`);
}

const ids = (k: string) => new Set<string>(data[k].map((x) => x.id));
const dubbel = (k: string) => {
  const gezien = new Set<string>();
  for (const x of data[k]) { if (gezien.has(x.id)) fout(`${k}: id ${x.id} komt dubbel voor`); gezien.add(x.id); }
};
Object.keys(data).forEach(dubbel);

const scenes = ids("scenes"), gesprekken = ids("gesprekken"), gevechten = ids("gevechten");
const uitleg = ids("uitleg"), eindes = ids("eindes"), monsters = ids("monsters");
const sprekers = new Set([...ids("personages"), "bram", "mus", "gerda", "aelwen"]);

const vlagGezet = new Map<string, string[]>(), vlagGelezen = new Map<string, string[]>();
const voorwerpGegeven = new Set<string>(), voorwerpGelezen = new Map<string, string>();
const naamIds = new Set<string>(), naamGebruikt = new Map<string, string>();
const vfx = new Set<string>();
const naarScene = new Map<string, Set<string>>(); // scene -> scenes
const kantNaar = (van: string, naar: string) => { if (!naarScene.has(van)) naarScene.set(van, new Set()); naarScene.get(van)!.add(naar); };
const zet = (m: Map<string, string[]>, k: string, w: string) => { if (!m.has(k)) m.set(k, []); m.get(k)!.push(w); };

function tekst(t: string, waar: string) {
  for (const m of t.matchAll(/\{naam:([a-z0-9_]+)\}/g)) naamGebruikt.set(m[1], waar);
  if (t.includes("\u2014")) fout(`${waar}: em-dash gevonden`);
}
function voorwaarde(v: any, waar: string) {
  if (!v) return;
  for (const f of [v.vlag, v.niet_vlag].flat().filter(Boolean)) zet(vlagGelezen, f, waar);
  if (v.voorwerp) voorwerpGelezen.set(v.voorwerp, waar);
  (v.of ?? []).forEach((x: any) => voorwaarde(x, waar));
}
function gevolgen(gs: any[] | undefined, waar: string, scene?: string) {
  for (const g of gs ?? []) {
    if (g.vlag) zet(vlagGezet, g.vlag, waar);
    if (g.wis_vlag) zet(vlagGelezen, g.wis_vlag, waar);
    if (g.voorwerp) voorwerpGegeven.add(g.voorwerp);
    if (g.neem_voorwerp) voorwerpGelezen.set(g.neem_voorwerp, waar);
    if (g.naar) { if (!scenes.has(g.naar)) fout(`${waar}: naar onbekende scène ${g.naar}`); else if (scene) kantNaar(scene, g.naar); }
    if (g.gevecht && !gevechten.has(g.gevecht)) fout(`${waar}: onbekend gevecht ${g.gevecht}`);
    if (g.einde) { if (!eindes.has(g.einde)) fout(`${waar}: onbekend einde ${g.einde}`); else if (scene) kantNaar(scene, "afsluiting"); }
    if (g.vfx) vfx.add(g.vfx);
    if (g.telefoon) tekst(g.telefoon.tekst, waar);
  }
}
function regels(rs: any[] | undefined, waar: string) {
  for (const r of rs ?? []) {
    if (!sprekers.has(r.spreker)) fout(`${waar}: onbekende spreker ${r.spreker}`);
    if (r.vfx) vfx.add(r.vfx);
    tekst(r.tekst, waar);
  }
}
function stappen(ss: any[], waar: string, scene?: string) {
  for (const s of ss ?? []) {
    if (s.vertel) regels(s.vertel, waar);
    if (s.telefoon) Object.values(s.telefoon).forEach((t: any) => tekst(t, waar));
    if (s.uitleg && !uitleg.has(s.uitleg)) fout(`${waar}: onbekende uitleg ${s.uitleg}`);
    if (s.gesprek && !gesprekken.has(s.gesprek)) fout(`${waar}: onbekend gesprek ${s.gesprek}`);
    if (s.gevecht && !gevechten.has(s.gevecht)) fout(`${waar}: onbekend gevecht ${s.gevecht}`);
    if (s.gesprek && scene) gesprekInScene.set(s.gesprek, scene);
    if (s.gevecht && scene) gevechtInScene.set(s.gevecht, scene);
    if (s.gevolgen) gevolgen(s.gevolgen, waar, scene);
    if (s.vfx) vfx.add(s.vfx);
    if (s.benoem) naamIds.add(s.benoem.id);
    if (s.keuze) {
      if (s.keuze.vorm === "eigen" && !s.keuze.wie) fout(`${waar}: keuze ${s.keuze.id} is eigen maar heeft geen wie`);
      for (const o of s.keuze.opties) { voorwaarde(o.voorwaarde, waar); gevolgen(o.gevolgen, waar, scene); stappen(o.dan ?? [], waar, scene); }
    }
    if (s.proef) { stappen(s.proef.gelukt, waar, scene); stappen(s.proef.mislukt, waar, scene); }
    if (s.raadsel) { for (const k of ["fout", "te_laat", "gelukt"]) stappen(s.raadsel[k], waar, scene); }
    if (s.als) { voorwaarde(s.als, waar); stappen(s.dan, waar, scene); stappen(s.anders ?? [], waar, scene); }
  }
}
const gesprekInScene = new Map<string, string>(), gevechtInScene = new Map<string, string>();

for (const sc of data.scenes) { sc.sfeer.forEach((v: string) => vfx.add(v)); stappen(sc.stappen, `scene ${sc.id}`, sc.id); }
for (const m of data.monsters) for (const a of m.aanvallen) if (a.vfx) vfx.add(a.vfx);
for (const e of data.eindes) { voorwaarde(e.voorwaarde, `einde ${e.id}`); stappen(e.stappen, `einde ${e.id}`); Object.values(e.per_held).forEach((t: any) => tekst(t, `einde ${e.id}`)); }

for (const g of data.gesprekken) {
  const w = `gesprek ${g.id}`;
  const scene = gesprekInScene.get(g.id);
  if (!scene) let_op(`${w}: wordt in geen enkele scène gebruikt`);
  if (!g.knopen[g.start]) fout(`${w}: startknoop ${g.start} bestaat niet`);
  const bereikt = new Set<string>([g.start]);
  const wachtrij = [g.start];
  while (wachtrij.length) {
    const k = g.knopen[wachtrij.shift()!];
    if (!k) continue;
    const volgende: string[] = [];
    if (k.naar) volgende.push(k.naar);
    for (const a of k.antwoorden ?? []) { if (a.naar) volgende.push(a.naar); if (a.proef) volgende.push(a.proef.gelukt, a.proef.mislukt); }
    for (const v of volgende) if (v !== SPECIAAL_KNOOP && !bereikt.has(v)) { bereikt.add(v); wachtrij.push(v); }
  }
  for (const [kid, k] of Object.entries<any>(g.knopen)) {
    const wk = `${w}.${kid}`;
    if (!bereikt.has(kid)) let_op(`${wk}: knoop wordt nooit bereikt`);
    regels(k.regels, wk);
    if (k.telefoon) Object.values(k.telefoon).forEach((t: any) => tekst(t, wk));
    gevolgen(k.gevolgen, wk, scene);
    if (!k.naar && !(k.antwoorden ?? []).length) fout(`${wk}: doodlopend (geen naar en geen antwoorden)`);
    const doelen = [k.naar, ...(k.antwoorden ?? []).flatMap((a: any) => [a.naar, a.proef?.gelukt, a.proef?.mislukt])].filter(Boolean);
    for (const d of doelen) if (d !== SPECIAAL_KNOOP && !g.knopen[d]) fout(`${wk}: verwijst naar onbekende knoop ${d}`);
    for (const a of k.antwoorden ?? []) {
      voorwaarde(a.voorwaarde, wk); gevolgen(a.gevolgen, wk, scene); tekst(a.tekst, wk);
      if (!a.naar && !a.proef) fout(`${wk}: antwoord "${a.tekst}" gaat nergens heen`);
    }
    if ((k.antwoorden ?? []).length && (k.antwoorden ?? []).every((a: any) => a.voorwaarde)) let_op(`${wk}: alle antwoorden hebben een voorwaarde; kan vastlopen`);
  }
}

for (const gv of data.gevechten) {
  const w = `gevecht ${gv.id}`;
  const scene = gevechtInScene.get(gv.id);
  if (!scene) let_op(`${w}: wordt in geen enkele scène gebruikt`);
  for (const v of gv.vijanden) if (!monsters.has(v.monster) && !EXTERNE_MONSTERS.has(v.monster)) fout(`${w}: onbekend monster ${v.monster}`);
  for (const t of gv.terrein) if (t.vfx) vfx.add(t.vfx);
  for (const e of gv.gebeurtenissen) { regels(e.regels, w); voorwaarde(e.voorwaarde, w); gevolgen(e.gevolgen, w, scene); }
  stappen(gv.winst, w, scene); stappen(gv.verlies, w, scene);
}

// Vlaggen
const bekend = new Map(data.vlaggen.map((v: any) => [v.id, v]));
const avond2 = new Set(data.eindes.flatMap((e: any) => e.vlaggen_avond_2));
for (const [v, waar] of vlagGelezen) if (!vlagGezet.has(v)) fout(`vlag ${v} wordt gelezen (${waar[0]}) maar nooit gezet`);
for (const [v, waar] of vlagGezet) if (!vlagGelezen.has(v) && !avond2.has(v) && !/avond 2|logboek|regelmotor/i.test(bekend.get(v)?.betekenis ?? "")) let_op(`vlag ${v} wordt gezet (${waar[0]}) maar nergens gelezen`);
for (const v of new Set([...vlagGezet.keys(), ...vlagGelezen.keys()])) if (data.vlaggen.length && !bekend.has(v)) fout(`vlag ${v} staat niet in vlaggen.yaml`);
for (const v of bekend.keys()) if (!vlagGezet.has(v) && !vlagGelezen.has(v) && !avond2.has(v)) let_op(`vlaggen.yaml: ${v} wordt nergens gebruikt`);
for (const [v, waar] of voorwerpGelezen) if (!voorwerpGegeven.has(v)) fout(`voorwerp ${v} wordt gevraagd (${waar}) maar nooit gegeven`);
for (const [n, waar] of naamGebruikt) if (!naamIds.has(n)) fout(`${waar}: {naam:${n}} heeft geen benoem-stap`);

// Bereikbaarheid
const bereikt = new Set(["lobby"]); const rij = ["lobby"];
while (rij.length) for (const n of naarScene.get(rij.shift()!) ?? []) if (!bereikt.has(n)) { bereikt.add(n); rij.push(n); }
for (const s of scenes) if (!bereikt.has(s)) fout(`scène ${s} is niet bereikbaar vanaf lobby`);

const woorden = JSON.stringify(data).split(/\s+/).length;
const overzicht = `Scènes ${scenes.size}, gesprekken ${gesprekken.size}, gevechten ${gevechten.size}, monsters ${monsters.size}, eindes ${eindes.size}, vlaggen ${vlagGezet.size}, effecten ${vfx.size}, ~${woorden} woorden.`;
const vlaggen = [...new Set([...vlagGezet.keys(), ...vlagGelezen.keys()])].sort();
return { data, fouten, waarschuwingen, overzicht, vfx: [...vfx].sort(), vlaggen };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
const map = process.argv.slice(2).find((a) => !a.startsWith("--")) ?? STANDAARD_MAP;
const { fouten, waarschuwingen, overzicht, vfx, vlaggen } = controleerVerhaal(map);
console.log(overzicht);
waarschuwingen.forEach((w) => console.log("let op: " + w));
fouten.forEach((f) => console.error("FOUT: " + f));
if (process.argv.includes("--vfx")) console.log(vfx.join("\n"));
if (process.argv.includes("--vlaggen")) console.log(vlaggen.join("\n"));
process.exit(fouten.length ? 1 : 0);
}
