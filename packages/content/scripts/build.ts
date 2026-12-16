/**
 * Leest alle YAML in data/, controleert ze met het Zod-schema en een boomcheck,
 * en schrijft src/generated/content.json. Met --check faalt hij als de JSON niet klopt met de YAML.
 */
import { readFileSync, readdirSync, statSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { parseDice } from '@embers/rules-5e';
import { Content, Held, Monster, Scene, Vaardigheid, Verhaal } from '../src/schema';
import { controleerVerhaal } from './controleer-verhaal';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = join(root, 'data');
const outFile = join(root, 'src/generated/content.json');
/** Geheimen staan los: alleen de server leest ze, nooit de telefoonbundel. */
const geheimFile = join(root, 'src/generated/geheimen.json');
/** Verhaal staat ook los: het bevat geheime telefoonteksten per held. */
const verhaalFile = join(root, 'src/generated/verhaal.json');

function yamlFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap(f => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return yamlFiles(p);
    return /\.ya?ml$/.test(f) ? [p] : [];
  });
}

const errors: string[] = [];
function load<T>(sub: string, schema: { safeParse(v: unknown): { success: boolean; data?: T; error?: { issues: { path: PropertyKey[]; message: string }[] } } }): T[] {
  const out: T[] = [];
  for (const file of yamlFiles(join(dataDir, sub))) {
    let raw: unknown;
    try { raw = parse(readFileSync(file, 'utf8')); } catch (e) { errors.push(`${relative(root, file)}: YAML klopt niet: ${(e as Error).message.split('\n')[0]}`); continue; }
    const items = Array.isArray(raw) ? raw : [raw];
    items.forEach((item, i) => {
      const r = schema.safeParse(item);
      if (r.success) out.push(r.data as T);
      else for (const iss of r.error!.issues) errors.push(`${relative(root, file)}[${i}] ${iss.path.join('.')}: ${iss.message}`);
    });
  }
  return out;
}

// ---- verhaal (data/avond-1): schema plus boomcheck uit controleer-verhaal.ts ----
const verhaalCheck = controleerVerhaal(join(dataDir, 'avond-1'));
for (const f of verhaalCheck.fouten) errors.push(`verhaal: ${f}`);
const v = verhaalCheck.data;
const verhaalRuw = {
  scenes: v.scenes, gesprekken: v.gesprekken, gevechten: v.gevechten, uitleg: v.uitleg,
  eindes: v.eindes, personages: v.personages, vlaggen: v.vlaggen,
};
const verhaalParse = Verhaal.safeParse(verhaalRuw);
if (!verhaalParse.success) for (const iss of verhaalParse.error.issues.slice(0, 10)) errors.push(`verhaal ${iss.path.join('.')}: ${iss.message}`);

const content = {
  helden: load('helden', Held),
  monsters: load('monsters', Monster),
  vaardigheden: load('vaardigheden', Vaardigheid),
  scenes: load('scenes', Scene),
  verhaal: verhaalRuw,
};

// ---- boomcheck ----
const ids = (xs: { id: string }[], soort: string) => {
  const seen = new Set<string>();
  for (const x of xs) {
    if (seen.has(x.id)) errors.push(`${soort} ${x.id} bestaat twee keer`);
    seen.add(x.id);
  }
  return seen;
};
const vIds = ids(content.vaardigheden, 'vaardigheid');
const mIds = ids(content.monsters, 'monster');
const hIds = ids(content.helden, 'held');
ids(content.scenes, 'scene');

for (const h of content.helden) {
  for (const v of h.vaardigheden) if (!vIds.has(v)) errors.push(`held ${h.id}: onbekende vaardigheid ${v}`);
  if (h.sluipaanval) parseDice(h.sluipaanval);
}
for (const v of content.vaardigheden) {
  if ((v.doel === 'vijand') && !v.aanval && !v.redding) errors.push(`vaardigheid ${v.id}: vijand als doel maar geen aanval of redding`);
  if (v.doel === 'gebied' && !v.vorm) errors.push(`vaardigheid ${v.id}: gebied zonder vorm`);
  if (v.schade) parseDice(v.schade.dobbel);
}

for (const s of content.scenes) {
  const rows = s.kaart.terrein.replace(/\n$/, '').split('\n');
  if (rows.length !== s.kaart.rijen) errors.push(`scene ${s.id}: terrein heeft ${rows.length} rijen, verwacht ${s.kaart.rijen}`);
  rows.forEach((r, y) => {
    if (r.length !== s.kaart.kolommen) errors.push(`scene ${s.id}: rij ${y} heeft ${r.length} vakken, verwacht ${s.kaart.kolommen}`);
    for (const ch of r) if (!s.kaart.legenda[ch]) errors.push(`scene ${s.id}: teken '${ch}' in rij ${y} staat niet in de legenda`);
  });
  const walk = (c: [number, number], wat: string) => {
    const ch = rows[c[1]]?.[c[0]];
    if (!ch || !s.kaart.legenda[ch]?.begaanbaar) errors.push(`scene ${s.id}: ${wat} staat op ${c} en daar kun je niet staan`);
  };
  for (const [h, c] of Object.entries(s.helden)) { if (!hIds.has(h)) errors.push(`scene ${s.id}: onbekende held ${h}`); walk(c, `held ${h}`); }
  for (const b of s.bondgenoten) walk(b.cel, `bondgenoot ${b.id}`);
  for (const v of s.vijanden) { if (!mIds.has(v.monster)) errors.push(`scene ${s.id}: onbekend monster ${v.monster}`); walk(v.cel, `vijand ${v.id ?? v.monster}`); }
  for (const n of s.npc) walk(n.cel, `npc ${n.id}`);
  for (const g of s.gebeurtenissen) for (const v of g.versterking) { if (!mIds.has(v.monster)) errors.push(`scene ${s.id}: onbekend monster ${v.monster}`); walk(v.cel, `versterking ${v.monster}`); }
  for (const c of s.vuur?.start ?? []) walk(c, 'vuur');
}

// Elk monster en elke npc op een kaart heeft een poppetje (apps/web/lib/client/tokens.ts).
const tokenFile = join(root, '../../apps/web/lib/client/tokens.ts');
if (existsSync(tokenFile)) {
  const tokenSrc = readFileSync(tokenFile, 'utf8');
  const heeftToken = (id: string) => new RegExp(`^\\s+${id}: '`, 'm').test(tokenSrc);
  for (const s of content.scenes) {
    const ids = [...s.vijanden.map(v => v.monster), ...s.gebeurtenissen.flatMap(g => g.versterking.map(v => v.monster)), ...s.npc.map(n => n.id)];
    for (const id of new Set(ids)) if (!heeftToken(id)) errors.push(`scene ${s.id}: ${id} heeft geen poppetje in TOKEN_TEX (apps/web/lib/client/tokens.ts)`);
  }
}

// Huisstijl (Scott): wat een personage zegt staat tussen aanhalingstekens.
const checkSpraak = (t: unknown, waar: string) => {
  if (!t || typeof t !== 'object') return;
  if (Array.isArray(t)) return t.forEach((x, i) => checkSpraak(x, `${waar}[${i}]`));
  const o = t as Record<string, unknown>;
  if (typeof o.spreker === 'string' && o.spreker !== 'verteller' && typeof o.tekst === 'string' && !/^(\([^)]*\) )?“[\s\S]*”$/.test(o.tekst)) {
    errors.push(`${waar}: ${o.spreker} spreekt, zet de tekst tussen “ en ”.`);
  }
  for (const [k, v] of Object.entries(o)) checkSpraak(v, `${waar}.${k}`);
};
checkSpraak(content.scenes, 'scenes');
checkSpraak(content.monsters, 'monsters');
checkSpraak(content.verhaal, 'verhaal');
// Huisstijl: geen em-dash in spelteksten.
const allText = JSON.stringify(content);
if (allText.includes('—')) errors.push('Er staat een em-dash (—) in de teksten. Gebruik een punt, komma of dubbele punt.');

if (errors.length) {
  console.error(`Content heeft ${errors.length} fout(en):\n- ` + errors.join('\n- '));
  process.exit(1);
}

const parsed = Content.parse(content);
const geheimen: Record<string, { geheim: string; band: string; doel?: string; beloning?: string; onthoud?: string[] }> = {};
const { verhaal, ...rest } = parsed;
const publiek = {
  ...rest,
  helden: parsed.helden.map(({ geheim, band, doel, beloning, onthoud, ...h }) => {
    geheimen[h.id] = { geheim, band, ...(doel ? { doel } : {}), ...(beloning ? { beloning } : {}), ...(onthoud.length ? { onthoud } : {}) };
    return h;
  }),
};
const json = JSON.stringify(publiek, null, 1) + '\n';
const geheimJson = JSON.stringify(geheimen, null, 1) + '\n';
const verhaalJson = JSON.stringify(verhaal, null, 1) + '\n';
const read = (f: string) => (existsSync(f) ? readFileSync(f, 'utf8') : '');
if (process.argv.includes('--check')) {
  if (read(outFile) !== json || read(geheimFile) !== geheimJson || read(verhaalFile) !== verhaalJson) {
    console.error('src/generated loopt achter op de YAML. Draai: pnpm content');
    process.exit(1);
  }
  console.log('Content klopt.');
} else {
  mkdirSync(dirname(outFile), { recursive: true });
  writeFileSync(outFile, json);
  writeFileSync(geheimFile, geheimJson);
  writeFileSync(verhaalFile, verhaalJson);
  console.log(`Content gebouwd: ${parsed.helden.length} helden, ${parsed.monsters.length} monsters, ${parsed.vaardigheden.length} vaardigheden, ${parsed.scenes.length} scenes.`);
  console.log(`Verhaal: ${verhaalCheck.overzicht}`);
}
