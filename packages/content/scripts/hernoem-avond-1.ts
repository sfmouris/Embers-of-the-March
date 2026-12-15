import { readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const map = join(dirname(fileURLToPath(import.meta.url)), "..", "data", "avond-1");

// Volgorde telt: lange vormen eerst.
const NAMEN: [RegExp, string][] = [
  [/Mus \(Merel Kortstraat\)/g, "Sparrow Shortlane"],
  [/Merel K\./g, "Merel S."],
  [/Kortstraat/g, "Shortlane"],
  [/\bMus'(?=\s)/g, "Sparrow's"],
  [/\bMus\b/g, "Sparrow"],
  [/Haverkamp/g, "Haverford"],
  [/Aambeeld/g, "Anvil"],
  [/Doornvel/g, "Thornvale"],
  [/Reinout Valk, "De Vos"/g, "The Fox"],
  [/\b[Dd]e Vos\b/g, "The Fox"],
  [/\bVos\b/g, "Fox"],
  [/\b[Dd]e Gebarsten Kroes\b/g, "The Cracked Tankard"],
  [/"Kroes"/g, '"Tankard"'],
  [/Ysolde Kaarsmaker/g, "Ysolde Chandler"],
  [/Huurling van het Gilde/g, "Guild Sellsword"],
  [/Kaarsengilde/g, "Chandlers' Guild"],
  [/\bhet Gilde\b/g, "het Guild"],
  [/Vuurnachtbrood/g, "Fire Night-brood"],
  [/Vuurnacht/g, "Fire Night"],
  [/Vuurhart/g, "Fireheart"],
  [/Eeuwige Haard/g, "Eternal Hearth"],
  [/\bHaard\b/g, "Hearth"],
  [/Magmamefiet/g, "Magma Mephit"],
  [/\b[Mm]efieten\b/g, "Mephits"],
  [/(?<!(?:monster|id): )(?<![._])\b[Aa]sflarden\b(?![_:])/g, "Ash Husks"],
  [/(?<!(?:monster|id): )(?<![._])\b[Aa]sflard\b(?![_:])/g, "Ash Husk"],
];

const OPEN = "\u201c", DICHT = "\u201d";
// Antwoorden die geen spraak zijn.
const GEEN_SPRAAK = ["Luisteren naar wat ze nog meer zegt.", "Ze kijken naar je. Zeg iets.", "Pak het Zegel."];

function citeer(t: string): string {
  if (t.includes(OPEN)) return t;                    // al gedaan
  if (/^\([^)]*\)$/.test(t)) return t;               // alleen regie, zoals (klepperend gerammel)
  const m = t.match(/^(\([^)]*\) )?([\s\S]*)$/)!;
  const voor = m[1] ?? "", rest = m[2];
  if (!rest || GEEN_SPRAAK.includes(rest)) return t;
  return `${voor}${OPEN}${rest}${DICHT}`;
}

function bestanden(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? bestanden(p) : /\.(yaml|md)$/.test(p) ? [p] : [];
  });
}

const OUD = /Haverkamp|Aambeeld|Doornvel|Kortstraat|\bMus\b|\bDe Vos\b|Gebarsten Kroes|Kaarsmaker|Kaarsengilde|Vuurhart|Vuurnacht|\bHaard\b|\u2014/;
let fouten = 0;

for (const pad of bestanden(map)) {
  const rel = relative(map, pad);
  let tekst = readFileSync(pad, "utf8");
  for (const [van, naar] of NAMEN) tekst = tekst.replace(van, naar);

  if (pad.endsWith(".yaml")) {
    // Regels: alles wat niet de verteller zegt.
    tekst = tekst.replace(/(\{ spreker: ([a-z_]+), tekst: ")((?:[^"\\]|\\.)*)"/g,
      (heel, kop, spreker, inhoud) => (spreker === "verteller" ? heel : `${kop}${citeer(inhoud)}"`));
    // Antwoorden in gesprekken: wat een held zegt.
    if (rel.startsWith("gesprekken" + sep)) {
      tekst = tekst.replace(/^(\s*- (?:\{ )?tekst: ")((?:[^"\\]|\\.)*)"/gm,
        (heel, kop, inhoud) => `${kop}${citeer(inhoud)}"`);
    }
    // Kreten in gevechten.
    if (rel.startsWith("gevechten" + sep)) {
      tekst = tekst.replace(/^(blaf:\n)((?:  .*\n)+)/m, (heel, kop, blok: string) =>
        kop + blok.replace(/"((?:[^"\\]|\\.)*)"/g, (q, inhoud) => `"${citeer(inhoud)}"`));
    }
  }
  writeFileSync(pad, tekst);

  tekst.split("\n").forEach((regel, i) => {
    if (OUD.test(regel)) { fouten += 1; console.error(`${rel}:${i + 1}: oude naam of em-dash: ${regel.trim()}`); }
  });
}
console.log(fouten ? `${fouten} regels nakijken.` : "Klaar. Geen oude namen meer.");
process.exit(fouten ? 1 : 0);
