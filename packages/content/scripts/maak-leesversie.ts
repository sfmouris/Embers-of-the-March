/**
 * Maakt een leesbare versie van het draaiboek (Markdown) uit de YAML.
 * Draai met: npx tsx packages/content/scripts/maak-leesversie.ts [uitvoer.md]
 */
import { readFileSync, readdirSync, writeFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseAllDocuments } from "yaml";

const hier = dirname(fileURLToPath(import.meta.url));
const map = join(hier, "..", "data", "avond-1");
const uit = process.argv[2] ?? join(hier, "..", "..", "..", "docs", "draaiboek-avond-1.md");

const lees = (p: string): any[] =>
  parseAllDocuments(readFileSync(p, "utf8")).flatMap((d) => { const j = d.toJS(); return j == null ? [] : Array.isArray(j) ? j : [j]; });
const alles = (sub: string): any[] => {
  const d = join(map, sub);
  return readdirSync(d).sort().filter((n) => n.endsWith(".yaml")).flatMap((n) => lees(join(d, n)));
};
const personages = Object.fromEntries(lees(join(map, "personages.yaml")).map((p) => [p.id, p.naam]));
const heldNaam: Record<string, string> = { bram: "Bram", mus: "Sparrow", gerda: "Gerda", aelwen: "Aelwen", allen: "Iedereen", aanvoerder: "Aanvoerder" };
const wie = (id: string) => personages[id] ?? heldNaam[id] ?? id;
const gesprekken = Object.fromEntries(alles("gesprekken").map((g) => [g.id, g]));
const gevechten = Object.fromEntries(alles("gevechten").map((g) => [g.id, g]));
const monsters = Object.fromEntries(alles("monsters").map((m) => [m.id, m]));
const uitleg = Object.fromEntries(alles("uitleg").map((u) => [u.id, u]));

const r: string[] = [];
const p = (s = "") => r.push(s);

function vw(v: any): string {
  if (!v) return "";
  const d: string[] = [];
  if (v.vlag) d.push(`${[v.vlag].flat().join(" + ")}`);
  if (v.niet_vlag) d.push(`niet ${[v.niet_vlag].flat().join(", niet ")}`);
  if (v.aanvoerder) d.push(`${wie(v.aanvoerder)} is aanvoerder`);
  if (v.voorwerp) d.push(`groep heeft ${v.voorwerp}`);
  if (v.klok_na) d.push(`later dan ${v.klok_na}`);
  if (v.klok_voor) d.push(`voor ${v.klok_voor}`);
  if (v.of) d.push(`een van: ${v.of.map(vw).join(" / ")}`);
  return d.join(", ");
}
function gv(gs: any[] | undefined): string {
  return (gs ?? []).map((g) => {
    if (g.vlag) return `vlag ${g.vlag}`;
    if (g.wis_vlag) return `wis ${g.wis_vlag}`;
    if (g.voorwerp) return `krijgt ${g.voorwerp}`;
    if (g.neem_voorwerp) return `kwijt: ${g.neem_voorwerp}`;
    if (g.leven) return `leven ${wie(g.leven.wie)} ${g.leven.hoeveel}`;
    if (g.naar) return `naar ${g.naar}`;
    if (g.tijd) return `+${g.tijd} min`;
    if (g.mist) return `mist +${g.mist}`;
    if (g.voordeel) return `voordeel ${wie(g.voordeel.wie)} (${g.voordeel.wanneer})`;
    if (g.rust) return `${g.rust}e rust`;
    if (g.einde) return `einde: ${g.einde}`;
    if (g.gevecht) return `gevecht ${g.gevecht}`;
    if (g.telefoon) return `telefoon ${wie(g.telefoon.aan)}: "${g.telefoon.tekst}"`;
    if (g.vfx) return `effect ${g.vfx}`;
    return JSON.stringify(g);
  }).join("; ");
}
function regels(rs: any[], ins = "") {
  for (const x of rs ?? []) p(`${ins}**${wie(x.spreker)}**${x.toon && x.toon !== "normaal" ? ` _(${x.toon})_` : ""}: ${x.tekst}  `);
}
function tel(t: Record<string, string>, ins = "") {
  for (const [k, v] of Object.entries(t)) p(`${ins}> 📱 **${wie(k)}**: ${v}`);
  p();
}
function stappen(ss: any[], ins = "") {
  for (const s of ss ?? []) {
    if (s.vertel) { regels(s.vertel, ins); p(); }
    else if (s.telefoon) tel(s.telefoon, ins);
    else if (s.uitleg) { const u = uitleg[s.uitleg]; p(`${ins}🎓 **Uitleg: ${u.titel}**  `); p(`${ins}Telefoon: ${u.telefoon}  `); p(`${ins}Beamer: ${u.beamer}`); p(); }
    else if (s.gesprek) gesprek(gesprekken[s.gesprek], ins);
    else if (s.gevecht) { const g = gevechten[s.gevecht]; p(`${ins}⚔️ **Gevecht: ${s.gevecht}** (zie Gevechten). Doel: ${g?.doel ?? ""}`); p(); }
    else if (s.gevolgen) { p(`${ins}_Gevolg: ${gv(s.gevolgen)}_`); p(); }
    else if (s.vfx) { p(`${ins}✨ _${s.vfx}_`); p(); }
    else if (s.wacht) { p(`${ins}_(stilte, ${s.wacht} sec)_`); p(); }
    else if (s.benoem) { p(`${ins}✍️ **Benoemen** (${wie(s.benoem.wie)}): ${s.benoem.vraag} Voorstellen: ${s.benoem.voorstellen.join(", ")}.`); p(); }
    else if (s.keuze) {
      const k = s.keuze; const vorm = { stemming: "groepsstemming", aanvoerder: "aanvoerder kiest", eigen: `geheime keuze van ${wie(k.wie)}` }[k.vorm as string];
      p(`${ins}🗳️ **Keuze (${vorm}, ${k.seconden ?? 60} sec): ${k.vraag}**`);
      for (const o of k.opties) {
        p(`${ins}- **${o.tekst}**${o.voorwaarde ? ` _(alleen als ${vw(o.voorwaarde)})_` : ""}${o.uitleg ? `. ${o.uitleg}` : ""}${o.gevolgen ? ` _[${gv(o.gevolgen)}]_` : ""}`);
        if (o.dan) { p(); stappen(o.dan, ins + "    "); }
      }
      p();
    } else if (s.proef) {
      const q = s.proef; p(`${ins}🎲 **Proef ${q.vaardigheid} DC ${q.dc}** (${typeof q.vorm === "string" && heldNaam[q.vorm] ? wie(q.vorm) : q.vorm}): ${q.vraag}`); p();
      p(`${ins}- **Gelukt:**`); p(); stappen(q.gelukt, ins + "    ");
      p(`${ins}- **Mislukt:**`); p(); stappen(q.mislukt, ins + "    ");
    } else if (s.raadsel) {
      const q = s.raadsel; p(`${ins}🧩 **Raadsel: ${q.id}**. ${q.uitleg} (max ${q.max_fouten} fouten, ${q.seconden} sec)`); p();
      for (const g of q.ringen) p(`${ins}- ${wie(g.held)} draait **${g.naam}** (juist: ${g.juist}). Hint: ${g.hint}`);
      p(); p(`${ins}Bij een fout:`); p(); stappen(q.fout, ins + "    ");
      p(`${ins}Te laat of te veel fouten:`); p(); stappen(q.te_laat, ins + "    ");
      p(`${ins}Opgelost:`); p(); stappen(q.gelukt, ins + "    ");
    } else if (s.als) {
      p(`${ins}❓ **Als ${vw(s.als)}:**`); p(); stappen(s.dan, ins + "    ");
      if (s.anders) { p(`${ins}**Anders:**`); p(); stappen(s.anders, ins + "    "); }
    }
  }
}
function gesprek(g: any, ins = "") {
  p(`${ins}💬 **Gesprek met ${wie(g.met)}** (aanvoerder: ${wie(g.aanvoerder === "rouleer" ? "rouleert" : g.aanvoerder)})`); p();
  for (const [kid, k] of Object.entries<any>(g.knopen)) {
    p(`${ins}*[${kid}]*  `);
    regels(k.regels, ins);
    if (k.telefoon) { p(); tel(k.telefoon, ins); }
    if (k.gevolgen) p(`${ins}_Gevolg: ${gv(k.gevolgen)}_  `);
    for (const a of k.antwoorden ?? []) {
      const doel = a.proef ? `proef ${a.proef.vaardigheid} DC ${a.proef.dc}: gelukt > ${a.proef.gelukt}, mislukt > ${a.proef.mislukt}` : `> ${a.naar}`;
      p(`${ins}- "${a.tekst}"${a.voorwaarde ? ` _(alleen als ${vw(a.voorwaarde)})_` : ""} ${doel}${a.gevolgen ? ` _[${gv(a.gevolgen)}]_` : ""}`);
    }
    if (k.naar) p(`${ins}_> ${k.naar}_`);
    p();
  }
}

p("# De Nacht van de Doofpot: draaiboek avond 1");
p();
p("Leesbare versie, gemaakt uit de YAML in `packages/content/data/avond-1`. Pas het verhaal daar aan; dit bestand wordt opnieuw gemaakt.");
p();
p("**Tekens:** vetgedrukte naam = beamer en stem. 📱 = alleen op die telefoon. 🗳️ = keuze. 🎲 = proef met de d20. 💬 = gesprek. ⚔️ = gevecht. ✨ = effect. ❓ = alleen als.");
p();
p("## Speeltijd");
p();
const scenes = alles("scenes");
p("| Scène | Deel | Minuten |"); p("|---|---|---|");
for (const s of scenes) p(`| ${s.titel} | ${s.akte} | ${s.minuten} |`);
p(`| **Totaal (alle wijken, zonder riool)** | | **${scenes.filter((s) => !["riool", "grot_ritueel"].includes(s.id)).reduce((a, s) => a + s.minuten, 0)}** |`);
p();
p("## De helden");
p();
const volg = ["bram", "mus", "gerda", "aelwen"];
for (const h of alles("helden").sort((a, b) => volg.indexOf(a.id) - volg.indexOf(b.id))) {
  p(`### ${h.naam}`); p(); p(`_${h.kort}_`); p();
  p(`**Uiterlijk:** ${h.uiterlijk}  `); p(`**Speelstijl:** ${h.speelstijl}`); p();
  p("**Intro op de telefoon:**"); p(); h.intro.forEach((x: string) => p(`> ${x}\n>`)); p();
  p(`**Band met ${wie(h.band.met)}:** ${h.band.tekst}`); p();
  p(`**Geheim:** ${h.geheim.tekst}  `); p(`**Geheim doel:** ${h.geheim.doel}  `); p(`**Beloning:** ${h.geheim.beloning}`); p();
  p("**Kaarten:**"); p(); h.kaarten.forEach((k: any) => p(`- **${k.naam}** (${k.soort}): ${k.uitleg}`)); p();
}
p("## Uitleg aan het begin"); p();
for (const u of alles("uitleg")) { p(`**${u.titel}** (${u.actie})  `); p(`📱 ${u.telefoon}  `); p(`🖥️ ${u.beamer}  `); p(`✅ ${u.gelukt}${u.hulp ? `  \n🆘 ${u.hulp}` : ""}`); p(); }
p("## Het verhaal, scène voor scène"); p();
for (const s of scenes) {
  p(`### ${s.akte}: ${s.titel}`); p();
  p(`_Kaart: ${s.kaart}. ${s.minuten} minuten.${s.klok ? ` Klok: ${s.klok}.` : ""} Aanvoerder: ${s.aanvoerder === "rouleer" ? "rouleert" : wie(s.aanvoerder)}._`); p();
  stappen(s.stappen);
}
p("## Gevechten"); p();
for (const g of alles("gevechten")) {
  p(`### ${g.id}`); p(); p(`**Doel:** ${g.doel}${g.nevendoel ? `  \n**Nevendoel:** ${g.nevendoel}` : ""}`); p();
  p("**Vijanden:**"); p();
  for (const v of g.vijanden) { const m = monsters[v.monster]; p(`- ${v.aantal}x ${v.naam ?? m?.naam ?? v.monster}${m ? ` (leven ${m.leven}, pantser ${m.pantser})` : ` (${v.monster}, uit data/monsters)`}. ${v.waar} Gedrag: ${v.gedrag.join(" ")}`); }
  p(); p("**Terrein:**"); p(); for (const t of g.terrein) p(`- **${t.naam}**: ${t.regel}`); p();
  p("**Gebeurtenissen:**"); p();
  for (const e of g.gebeurtenissen) { p(`- _${e.wanneer}${e.voorwaarde ? `, alleen als ${vw(e.voorwaarde)}` : ""}_: ${e.wat}`); if (e.regels?.length) { p(); regels(e.regels, "    "); } p(); }
  if (Object.keys(g.blaf ?? {}).length) { p("**Kreten:** " + Object.entries<any>(g.blaf).map(([k, v]) => `${k}: ${v.map((x: string) => `"${x}"`).join(", ")}`).join(". ")); p(); }
  p("**Winst:**"); p(); stappen(g.winst, "    "); p("**Verlies:**"); p(); stappen(g.verlies, "    ");
}
p("## Vijanden (SRD 5.2.1)"); p();
p("| Vijand | Bron | Leven | Pantser | Snelheid | Aanvallen | XP |"); p("|---|---|---|---|---|---|---|");
for (const m of Object.values<any>(monsters)) p(`| ${m.naam} | ${m.srd} | ${m.leven} | ${m.pantser} | ${m.snelheid_m} m | ${m.meervoudig > 1 ? `${m.meervoudig}x: ` : ""}${m.aanvallen.map((a: any) => `${a.naam} ${a.raak != null ? `+${a.raak}` : `DC ${a.dc}`}, ${a.schade}`).join("; ")} | ${m.xp} |`);
p();
for (const m of Object.values<any>(monsters)) if (m.aanpassing || m.eigenschappen?.length) { p(`**${m.naam}.** ${m.aanpassing ?? ""} ${(m.eigenschappen ?? []).join(" ")}`); p(); }
p("## Eindes"); p();
for (const e of alles("eindes")) {
  p(`### ${e.titel}`); p(); if (e.voorwaarde) { p(`_Alleen als ${vw(e.voorwaarde)}._`); p(); }
  p(`**Slotbeeld:** ${e.slotbeeld}`); p(); stappen(e.stappen);
  p("**Laatste scherm per held:**"); p(); for (const [k, v] of Object.entries(e.per_held)) p(`> 📱 **${wie(k)}**: ${v}\n>`); p();
  p(`_Vlaggen voor avond 2: ${e.vlaggen_avond_2.join(", ")}_`); p();
}
p("## Vlaggen"); p(); for (const v of lees(join(map, "vlaggen.yaml"))) p(`- \`${v.id}\`: ${v.betekenis}`); p();
p("---"); p(); p("Regels: System Reference Document 5.2.1 van Wizards of the Coast LLC, CC-BY-4.0. Namen, verhaal en personages: eigen werk.");

writeFileSync(uit, r.join("\n"));
console.log(`Geschreven: ${uit} (${r.join("\n").split(/\s+/).length} woorden)`);
