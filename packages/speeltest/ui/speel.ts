/**
 * Speelt het spel in echte browsers: één groot scherm (1920 x 1080) en telefoons (390 x 844).
 * De bots uit src/bot.ts kiezen; dit script voert de keuze uit met echte tikken en vegen.
 * Onderweg: schermafbeeldingen, automatische controles (te kleine knoppen, tekst buiten beeld,
 * te kleine letters), wachttijden en fouten uit de browser.
 *
 * Start eerst de app:  pnpm --filter @embers/web build && pnpm --filter @embers/web start -p 3100
 * Dan:                 pnpm --filter @embers/speeltest ui -- --helden=4 --scherm=tv --uit=/pad/naar/map
 *
 * Opties: --helden=1..4  --scherm=tv|tafel  --solo (alle helden op één telefoon)  --poort=3100
 *         --max=45 (minuten)  --start=gevecht:riool of scene:kapel (spring na de lobby)  --snel (sla tekst over)
 *         --film=30 (seconden tussen filmbeelden van het grote scherm)
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getHeld, getVaardigheid } from '@embers/content';
import { distM, doelenVoor, ongelezen, unkey, type GameState } from '@embers/engine';
import { gevechtZet, nieuweBeurt, PERSONAS, verhaalZetten, type BeurtGeheugen, type Zet } from '../src/bot';

import { chromium, type Page } from 'playwright';

const arg = (naam: string, std?: string) => process.argv.find(a => a.startsWith(`--${naam}=`))?.split('=').slice(1).join('=') ?? (process.argv.includes(`--${naam}`) ? '1' : std);
const AANTAL = Number(arg('helden', '4'));
const SCHERM = arg('scherm', 'tv') as 'tv' | 'tafel';
const SOLO = !!arg('solo');
const SNEL = !!arg('snel');
/** Om de hoeveel seconden een beeld van het grote scherm (--film=1 voor een trage film van een overgang). */
const FILM = Number(arg('film', '30'));
/** Meet op het grote scherm welke code de eerste proefworp ophoudt (--profiel). */
const PROFIEL = !!arg('profiel');
let profielKlaar = false;
const MAX_MIN = Number(arg('max', '45'));
const START = arg('start');
const BASE = `http://localhost:${arg('poort', '3100')}`;
const UIT = arg('uit', join(process.cwd(), 'rapport', 'ui'))!;
const HELDEN = ['bram', 'mus', 'gerda', 'aelwen'].slice(0, AANTAL);
mkdirSync(UIT, { recursive: true });

interface Bevinding { soort: string; waar: string; wat: string; foto?: string }
const bevindingen: Bevinding[] = [];
const tijden: { wat: string; ms: number; scene: string }[] = [];
const fotos: { bestand: string; label: string; scene: string }[] = [];
const tellers: Record<string, number> = {};
const tel = (k: string, n = 1) => (tellers[k] = (tellers[k] ?? 0) + n);
const t0 = Date.now();
const log = (...a: unknown[]) => console.log(`[${((Date.now() - t0) / 1000).toFixed(0).padStart(4)}s]`, ...a);
const slaap = (ms: number) => new Promise(r => setTimeout(r, ms));

let code = '';
let scherm: Page;
/** Telefoon per held (solo: dezelfde pagina voor iedereen) */
const telefoon: Record<string, Page> = {};
const tokens: Record<string, string> = {};
let stand: GameState;
let sceneNu = 'start';

async function haal(): Promise<GameState> {
  for (let i = 0; i < 5; i++) {
    try {
      const r = await fetch(`${BASE}/api/rooms/${code}`);
      const j = await r.json();
      stand = j.state;
      sceneNu = stand.phase === 'lobby' ? 'lobby' : stand.phase === 'verhaal' ? stand.verhaal?.scene ?? '?' : `gevecht-${stand.sceneId}`;
      return stand;
    } catch {
      await slaap(500);
    }
  }
  throw new Error('Server geeft geen stand.');
}
async function stuur(cmd: Record<string, unknown>) {
  const r = await fetch(`${BASE}/api/rooms/${code}/command`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(cmd) });
  return r.ok;
}
/** Wacht tot de server een nieuwere stand heeft dan `versie`. */
async function wachtOpVersie(versie: number, ms = 15000): Promise<boolean> {
  const tot = Date.now() + ms;
  while (Date.now() < tot) {
    if ((await haal()).version > versie) return true;
    await slaap(200);
  }
  return false;
}

// ---------------------------------------------------------------- foto's en controles

const fotoTeller: Record<string, number> = {};
async function kiek(p: Page, label: string, max = 1): Promise<string | undefined> {
  const k = `${sceneNu}:${label}`;
  if ((fotoTeller[k] ?? 0) >= max) return;
  fotoTeller[k] = (fotoTeller[k] ?? 0) + 1;
  const bestand = `${String(fotos.length + 1).padStart(3, '0')}-${sceneNu}-${label}${fotoTeller[k] > 1 ? `-${fotoTeller[k]}` : ''}.png`.replace(/[^a-z0-9.\-_]/gi, '_');
  try {
    await p.screenshot({ path: join(UIT, bestand) });
    fotos.push({ bestand, label, scene: sceneNu });
    if (p !== scherm) await controleer(p, label, bestand);
    else await controleerScherm(p, label, bestand);
    return bestand;
  } catch (e) {
    log('foto mislukt', label, (e as Error).message.split('\n')[0]);
  }
}

const CONTROLES = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'controles.js'), 'utf8');

/** Controles op een telefoonscherm: wat een duim of oog niet haalt. */
async function controleer(p: Page, label: string, foto: string) {
  const uit = (await p.evaluate(`(${CONTROLES}).telefoon()`)) as { soort: string; wat: string }[];
  for (const u of uit) bevindingen.push({ ...u, waar: `telefoon ${sceneNu} ${label}`, foto });
}

/** Controles op het grote scherm: leesbaar vanaf de bank? */
async function controleerScherm(p: Page, label: string, foto: string) {
  const uit = (await p.evaluate(`(${CONTROLES}).scherm()`)) as { soort: string; wat: string }[];
  for (const u of uit) bevindingen.push({ ...u, waar: `scherm ${sceneNu} ${label}`, foto });
}

function luister(p: Page, wie: string) {
  p.on('console', m => {
    if (m.type() === 'error' && !/favicon|Failed to load resource|Wake Lock/.test(m.text())) bevindingen.push({ soort: 'console', waar: `${wie} ${sceneNu}`, wat: m.text().slice(0, 300) });
  });
  p.on('pageerror', e => bevindingen.push({ soort: 'crash', waar: `${wie} ${sceneNu}`, wat: e.message.slice(0, 300) }));
  p.on('response', r => {
    const u = r.url();
    if (r.status() >= 400 && !/\/command$/.test(u)) bevindingen.push({ soort: 'http', waar: `${wie} ${sceneNu}`, wat: `${r.status()} ${u.replace(BASE, '')}` });
    else if (r.status() >= 400) void r.json().then(j => bevindingen.push({ soort: 'geweigerd', waar: `${wie} ${sceneNu}`, wat: j.error ?? String(r.status()) })).catch(() => {});
  });
}

// ---------------------------------------------------------------- handelingen op de telefoon

/** Tik op iets zodra het er is. Geeft terug hoe lang het wachten duurde. */
async function tik(p: Page, sel: string, wat: string, ms = 90000): Promise<number> {
  const begin = Date.now();
  const l = p.locator(sel).first();
  await l.waitFor({ state: 'visible', timeout: ms });
  await l.click({ timeout: Math.max(5000, ms - (Date.now() - begin)) });
  const duur = Date.now() - begin;
  tijden.push({ wat, ms: duur, scene: sceneNu });
  tel('tikken');
  return duur;
}

/** Veeg de steen omhoog. */
async function veeg(p: Page, ms = 90000) {
  const vlak = p.locator('.gooivlak').first();
  await vlak.waitFor({ state: 'visible', timeout: ms });
  const b = (await vlak.boundingBox())!;
  const x = b.x + b.width / 2, y = b.y + b.height * 0.6;
  await p.mouse.move(x, y);
  await p.mouse.down();
  for (let i = 1; i <= 6; i++) {
    await p.mouse.move(x + i * 2, y - i * 32);
    await slaap(18);
  }
  await p.mouse.up();
  tel('vegen');
}

/** Solo: zet de juiste held voor op de telefoon. */
async function kiesHeld(held: string) {
  const p = telefoon[held];
  const knop = p.locator('.solo-wissel button', { hasText: getHeld(held).roepnaam });
  if (await knop.count()) {
    if (!(await knop.first().getAttribute('class'))?.includes('actief')) {
      await knop.first().click();
      tel('solo-wissels');
      await slaap(150);
    }
  }
  return p;
}

/** Privéberichten wegtikken, zoals een speler doet. */
async function leesPost() {
  for (const p of new Set(Object.values(telefoon))) {
    for (let i = 0; i < 6; i++) {
      const knop = p.locator('.vt-post .keuze-knop').first();
      if (!(await knop.isVisible().catch(() => false))) break;
      await kiek(p, 'tel-prive-bericht', 1);
      await knop.click().catch(() => {});
      tel('berichten-weggetikt');
      await slaap(120);
    }
  }
}

const gastheer = () => stand.players.find(p => p.host)!.heroId;

/** Gastheer tikt de verteltekst door. Meet hoe lang de knop op zich laat wachten. */
async function verder() {
  const p = await kiesHeld(gastheer());
  const n = ongelezen(stand).length;
  const versie = stand.version;
  await kiek(scherm, 'scherm-vertel', 2);
  await kiek(p, 'tel-gastheer-verder', 1);
  const anders = Object.entries(telefoon).find(([h, x]) => h !== gastheer() && x !== p)?.[1];
  if (anders) await kiek(anders, 'tel-speler-luistert', 1);
  if (SNEL && n > 2) {
    const alles = p.locator('.vb-knoppen .link');
    await p.locator('.verder-knop:not([disabled])').first().waitFor({ state: 'visible', timeout: 60000 });
    if (await alles.isVisible().catch(() => false)) {
      await alles.click();
      tel('tekst-overgeslagen');
      await wachtOpVersie(versie);
      return;
    }
  }
  const ms = await tik(p, '.verder-knop:not([disabled])', 'verder', 60000);
  tel('verder-tikken');
  if (ms > 8000) {
    const regel = ongelezen(stand)[0];
    const ervoor = stand.events.filter(e => e.seq < (regel?.seq ?? 0)).slice(-4).map(e => e.t).join(',');
    bevindingen.push({ soort: 'traag', waar: `telefoon ${sceneNu}`, wat: `Verder kwam pas na ${(ms / 1000).toFixed(1)} s vrij voor een regel van ${regel?.tekst.length} tekens (ervoor: ${ervoor}; ${n} regels in de wachtrij)` });
  }
  await wachtOpVersie(versie);
}

/** Voert één zet in het gevecht uit op de telefoon. */
async function speelZet(held: string, zet: Zet) {
  const p = await kiesHeld(held);
  const me = stand.units.find(u => u.id === held)!;
  const kaarten = getHeld(held).vaardigheden;
  // Het grote scherm speelt soms nog: de kaarten verschijnen als het klaar is.
  const wacht0 = Date.now();
  await p.locator('.hand2, .einde2').first().waitFor({ state: 'visible', timeout: 120000 });
  await p.locator('.status2.aan').waitFor({ state: 'visible', timeout: 120000 });
  tijden.push({ wat: 'wacht-op-kaarten', ms: Date.now() - wacht0, scene: sceneNu });

  const openKaart = async (i: number) => {
    const rij = p.locator('.hand2 .rij').nth(i);
    if (!((await rij.getAttribute('class')) ?? '').includes('open')) await rij.locator('.rij-kop').click();
    tel('tikken');
    await kiek(p, 'tel-kaart-open', 1);
    const speel = rij.locator('.speel');
    if (!(await speel.isVisible().catch(() => false))) {
      const reden = await rij.locator('.reden').innerText().catch(() => '?');
      throw new Error(`Kaart ${i} is dicht op de telefoon: ${reden}`);
    }
    await speel.click();
    tel('tikken');
  };

  if (zet.t === 'endTurn') {
    await kiek(p, 'tel-hand', 1);
    await tik(p, '.einde2', 'einde-beurt', 20000);
    const vraag = p.locator('.eind-vraag button', { hasText: 'Toch eindigen' });
    if (await vraag.isVisible({ timeout: 400 }).catch(() => false)) {
      await kiek(p, 'tel-eind-vraag', 1);
      await vraag.click();
      tel('tikken');
      tel('eind-vraag');
    }
    return;
  }
  if (zet.t === 'move') {
    await kiek(p, 'tel-hand', 1);
    await openKaart(0);
    const svg = p.locator('.minikaart svg');
    await svg.waitFor({ state: 'visible', timeout: 10000 });
    const vb = ((await svg.getAttribute('viewBox')) ?? '0 0 1 1').split(' ').map(Number);
    const om = ((await p.locator('.minikaart').getAttribute('class')) ?? '').includes('om');
    const b = (await svg.boundingBox())!;
    let fx = (zet.to.x - vb[0] + 0.5) / vb[2], fy = (zet.to.y - vb[1] + 0.5) / vb[3];
    if (om) { fx = 1 - fx; fy = 1 - fy; }
    if (fx < 0 || fx > 1 || fy < 0 || fy > 1) throw new Error(`Vak ${zet.to.x},${zet.to.y} staat niet op het kaartje (uitsnede ${vb.join(' ')})`);
    // Vakgrootte: is een vak met een duim te raken?
    const vak = b.width / vb[2];
    if (vak < 28) bevindingen.push({ soort: 'klein', waar: `telefoon ${sceneNu} lopen`, wat: `Vakken op het kaartje zijn ${Math.round(vak)} px (uitsnede ${vb[2]} x ${vb[3]})` });
    await p.mouse.click(b.x + fx * b.width, b.y + fy * b.height);
    tel('tikken');
    await slaap(150);
    await kiek(p, 'tel-lopen', 2);
    await kiek(scherm, 'scherm-lopen-route', 1);
    await tik(p, '.modus-knoppen .ga:not([disabled])', 'loop-hierheen', 8000);
    return;
  }
  if (zet.t !== 'ability') return;
  const v = getVaardigheid(zet.abilityId);
  await kiek(p, 'tel-hand', 1);
  const i = kaarten.indexOf(v.id) + 1;
  if (v.doel === 'vijand' || (v.doel === 'bondgenoot' && v.doelen === 1)) {
    await openKaart(i);
    const lijst = doelenVoor(stand, me, v);
    const n = lijst.findIndex(d => d.unit.id === zet.targetId);
    const knop = p.locator('.doelen2 .doel2').nth(n);
    await knop.waitFor({ state: 'visible', timeout: 10000 });
    if (await knop.isDisabled()) throw new Error(`Doel ${zet.targetId} is uitgeschakeld op de telefoon (${await knop.innerText()})`);
    await knop.click();
    tel('tikken');
    await kiek(p, `tel-doel-${v.aanval ? 'aanval' : v.genezing ? 'genezen' : 'spreuk'}`, 1);
    await kiek(scherm, 'scherm-mikken', 1);
    await tik(p, '.modus-knoppen .ga:not([disabled])', 'kies-doel', 8000);
    if (v.gooien) {
      await p.locator('.gooivlak').waitFor({ state: 'visible', timeout: 8000 });
      await kiek(p, 'tel-gooi', 1);
      await veeg(p);
    }
  } else if (v.doel === 'gebied' || v.doel === 'plek') {
    await openKaart(i);
    await p.locator('.touchpad').waitFor({ state: 'visible', timeout: 10000 });
    // Zelfde beginpunt als de telefoon: dichtstbijzijnde vijand binnen bereik (gebied), anders jezelf.
    let start = { x: me.x, y: me.y };
    if (v.doel === 'gebied') {
      const f = stand.units.filter(u => u.side === 'vijand' && !u.dead).sort((a, b) => distM(me, a) - distM(me, b))[0];
      if (f && distM(me, f) <= v.bereik) start = { x: f.x, y: f.y };
    }
    const om = stand.settings.scherm !== 'tv' && /boven/.test(stand.players.find(x => x.heroId === held)?.corner ?? '');
    const r = om ? -1 : 1;
    const dx = (zet.point!.x - start.x) * r, dy = (zet.point!.y - start.y) * r;
    const druk = async (label: string, keer: number) => {
      for (let k = 0; k < keer; k++) {
        await p.locator(`.pijlen button[aria-label="${label}"]`).click();
        tel('tikken');
        tel('pijl-tikken');
      }
    };
    await druk(dx > 0 ? 'Naar rechts' : 'Naar links', Math.abs(dx));
    await druk(dy > 0 ? 'Naar achteren' : 'Naar voren', Math.abs(dy));
    await slaap(250);
    await kiek(p, `tel-mikken-${v.doel}`, 2);
    await kiek(scherm, `scherm-mikken-${v.doel}`, 2);
    const ga = p.locator('.modus-knoppen .ga');
    if (await ga.isDisabled()) throw new Error(`Mikken op ${zet.point!.x},${zet.point!.y} kan niet op de telefoon: ${await p.locator('.modus-uitleg').innerText()}`);
    await ga.click();
    tel('tikken');
    if (v.gooien) {
      await p.locator('.gooivlak').waitFor({ state: 'visible', timeout: 8000 });
      await veeg(p);
    }
  } else if (v.doel === 'vuur') {
    const dichtbij = stand.fire.map(unkey).filter(c => distM(me, c) <= v.bereik);
    await openKaart(i);
    if (dichtbij.length > 1) {
      await p.locator('.doelen2').waitFor({ state: 'visible', timeout: 8000 });
      await kiek(p, 'tel-blussen', 1);
      await tik(p, '.modus-knoppen .ga:not([disabled])', 'blussen', 8000);
    }
  } else {
    await openKaart(i);
    if (v.gooien) {
      await p.locator('.gooivlak').waitFor({ state: 'visible', timeout: 8000 });
      await veeg(p);
    }
  }
}

// ---------------------------------------------------------------- opzet: scherm, tafel maken, helden kiezen

async function nieuweTelefoon(browser: import('playwright').Browser, wie: string): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
  });
  const p = await ctx.newPage();
  luister(p, `telefoon-${wie}`);
  return p;
}

async function kiesHeldInLobby(p: Page, held: string, naam: string, eerste: boolean) {
  await p.locator('.kiezen').waitFor({ state: 'visible', timeout: 30000 });
  if (eerste) await kiek(p, 'tel-kies-held', 1);
  const invoer = p.locator('.naam input');
  if (await invoer.isVisible().catch(() => false)) await invoer.fill(naam);
  const kaart = p.locator('.heldkaart', { hasText: getHeld(held).naam });
  await kaart.locator('.heldkaart-kop').click();
  await slaap(300);
  if (eerste) await kiek(p, 'tel-held-open', 1);
  const knop = kaart.locator('.groot');
  const b = await knop.boundingBox();
  if (b && b.y + b.height > 844) bevindingen.push({ soort: 'onder-de-vouw', waar: 'telefoon lobby kiezen', wat: `"Speel als ${held}" staat op ${Math.round(b.y)} px, onder de rand (844)` });
  await knop.click();
  tel('tikken', 2);
}

async function leesIntro(p: Page, held: string, fotos_: boolean) {
  await p.locator('.held-intro').waitFor({ state: 'visible', timeout: 20000 });
  for (let i = 0; i < 5; i++) {
    if (fotos_) await kiek(p, `tel-intro-${i + 1}`, 1);
    if (i === 3 && fotos_) {
      // Het geheim openen, zoals een speler doet
      await p.locator('.geheim > button').click().catch(() => {});
      await slaap(500);
      await kiek(p, 'tel-intro-geheim-open', 1);
    }
    const knop = p.locator('.intro-knoppen .groot');
    const b = await knop.boundingBox();
    // De langste introkaart (Gerda's kaarten): blijft de knop in beeld?
    if (held === 'gerda' && i === 2) await kiek(p, 'tel-intro-lang', 1);
    if (b && b.y + b.height > 844) bevindingen.push({ soort: 'onder-de-vouw', waar: `telefoon lobby intro ${i + 1} (${held})`, wat: `Knop Volgende staat op ${Math.round(b.y)} px, onder de rand` });
    await knop.click();
    tel('tikken');
    await slaap(120);
  }
}

async function opzet(browser: import('playwright').Browser) {
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  scherm = await ctx.newPage();
  luister(scherm, 'scherm');
  await scherm.goto(`${BASE}/?als=scherm`);
  await scherm.locator('.scherm-url b').waitFor({ timeout: 30000 });
  await slaap(600);
  await kiek(scherm, 'scherm-start-qr');
  const adres = await scherm.locator('.scherm-url b').innerText();
  const pad = adres.slice(adres.indexOf('/maak'));

  // Gastheer: scant de QR en maakt de tafel in drie stappen.
  const gast = await nieuweTelefoon(browser, HELDEN[0]);
  await gast.goto(`${BASE}/?als=telefoon`);
  await gast.locator('.home-blokken').waitFor({ timeout: 20000 });
  await kiek(gast, 'tel-startpagina');
  await gast.goto(`${BASE}${pad}`);
  await gast.locator('.maak-keuzes').waitFor({ timeout: 20000 });
  await kiek(gast, 'tel-maak-1');
  await gast.locator('.maak-keuzes .keuze-knop').nth(SCHERM === 'tv' ? 1 : 0).click();
  await kiek(gast, 'tel-maak-2');
  await gast.locator('.maak-knoppen .groot').click();
  await kiek(gast, 'tel-maak-3');
  await gast.locator('.maak-knoppen .groot').click();
  await gast.waitForURL(/\/speel\/[A-Z]{4}/, { timeout: 20000 });
  code = /\/speel\/([A-Z]{4})/.exec(gast.url())![1];
  tel('tikken', 3);
  log('tafel', code);
  const t1 = Date.now();
  await scherm.waitForURL(/\/tafel\//, { timeout: 15000 }).catch(() => bevindingen.push({ soort: 'koppeling', waar: 'scherm start', wat: 'Het grote scherm sprong niet binnen 15 s naar de tafel' }));
  tijden.push({ wat: 'scherm-springt-naar-tafel', ms: Date.now() - t1, scene: 'lobby' });
  await haal();
  await slaap(1500);
  await kiek(scherm, 'scherm-lobby-leeg');

  telefoon[HELDEN[0]] = gast;
  await kiesHeldInLobby(gast, HELDEN[0], 'Scott', true);
  await leesIntro(gast, HELDEN[0], true);
  for (let i = 1; i < HELDEN.length; i++) {
    const h = HELDEN[i];
    if (SOLO) {
      // Solo: dezelfde telefoon speelt er een held bij.
      await gast.locator('.wachten-meer summary').click();
      await kiek(gast, 'tel-lobby-opties', 1);
      await gast.locator('.wachten-meer .keuze-knop', { hasText: 'Nog een held' }).click();
      telefoon[h] = gast;
      await kiesHeldInLobby(gast, h, 'Scott', false);
      await leesIntro(gast, h, false);
    } else {
      const p = await nieuweTelefoon(browser, h);
      telefoon[h] = p;
      await p.goto(`${BASE}/speel/${code}`);
      await kiesHeldInLobby(p, h, ['Scott', 'Mila', 'Joris', 'Fenna'][i], i === 1);
      if (i === 1) await kiek(gast, 'tel-lobby-gastheer-wacht', 1);
      await leesIntro(p, h, false);
    }
  }
  await slaap(800);
  await haal();
  await kiek(scherm, 'scherm-lobby-vol');
  await kiek(gast, 'tel-lobby-klaar');
  if (!SOLO && HELDEN.length > 1) await kiek(telefoon[HELDEN[1]], 'tel-lobby-speler-wacht');
  for (const h of HELDEN) {
    const lijst = JSON.parse((await telefoon[h].evaluate(c => localStorage.getItem(`embers:${c}:helden`), code)) ?? '[]') as { heroId: string; token: string }[];
    for (const m of lijst) tokens[m.heroId] = m.token;
  }
  if (!stand.players.find(p => p.heroId === HELDEN[0])?.host) bevindingen.push({ soort: 'gastheer', waar: 'lobby', wat: 'Wie de tafel maakte is geen gastheer' });
  // Uitleg en woordenlijst één keer openen
  await gast.locator('.uitleg-knop').first().click();
  await slaap(300);
  await kiek(gast, 'tel-woordenlijst');
  await gast.locator('.wl-sluit').click();
  await gast.locator('.wachten .start').click();
  tel('tikken');
  await wachtOpVersie(stand.version);
  if (START) {
    await slaap(500);
    await stuur({ t: 'regie', token: tokens[HELDEN[0]], actie: `naar:${START}` });
    await haal();
  }
}

// ---------------------------------------------------------------- de avond

async function eenmalig(naam: string, f: () => Promise<void>) {
  if (tellers[`eens:${naam}`]) return;
  tel(`eens:${naam}`);
  try {
    await f();
  } catch (e) {
    log('eenmalig mislukt', naam, (e as Error).message.split('\n')[0]);
  }
}

async function speel() {
  const personas = Object.fromEntries(HELDEN.map(h => [h, PERSONAS.slim]));
  let rnd = 12345;
  const rand = () => ((rnd = (rnd * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  let mem: BeurtGeheugen | null = null;
  let beurtVan = '';
  let stil = Date.now();
  let vorigeVersie = -1;
  let vorigeScene = '';
  let gevechtBegin = 0;
  const film = setInterval(() => void scherm.screenshot({ path: join(UIT, `film-${String(Math.floor((Date.now() - t0) / 1000)).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 55 }).catch(() => {}), FILM * 1000);

  try {
    for (;;) {
      if (Date.now() - t0 > MAX_MIN * 60000) { log('tijd op'); break; }
      const s = await haal();
      if (s.version !== vorigeVersie) { vorigeVersie = s.version; stil = Date.now(); }
      if (sceneNu !== vorigeScene) {
        log('scène', sceneNu);
        vorigeScene = sceneNu;
        if (s.phase === 'gevecht') gevechtBegin = Date.now();
      }
      if (s.verhaal?.klaar && !ongelezen(s).length) { log('avond klaar:', s.verhaal.einde); break; }
      if (Date.now() - stil > 100000) {
        const f = await kiek(telefoon[gastheer()], 'vast-telefoon', 5);
        await kiek(scherm, 'vast-scherm', 5);
        bevindingen.push({ soort: 'vast', waar: sceneNu, wat: `100 s geen voortgang (fase ${s.phase}, wacht ${s.verhaal?.wacht?.t ?? '-'}, aan zet ${s.activeId ?? '-'}). Opgelost met de regieknop.`, foto: f });
        await stuur({ t: 'regie', token: tokens[gastheer()], actie: s.phase === 'gevecht' ? (s.initWacht ? 'initiatief' : 'vijandbeurt') : 'overslaan' });
        stil = Date.now();
        continue;
      }
      try {
        if (s.phase === 'verhaal') await leesPost();
        if (ongelezen(s).length) { await verder(); continue; }

        if (s.phase === 'verhaal') {
          const w = s.verhaal!.wacht;
          if (!w) { await slaap(300); continue; }
          await eenmalig('boek', async () => {
            const p = telefoon[HELDEN[HELDEN.length - 1]];
            await p.locator('.boek-knop').click();
            await slaap(400);
            await kiek(p, 'tel-notities', 3);
            await p.locator('.regie.boek .link', { hasText: 'Sluiten' }).click();
          });
          if (w.t === 'verder') {
            const p = await kiesHeld(gastheer());
            await kiek(p, 'tel-verder-kaart', 1);
            await kiek(scherm, 'scherm-einde', 2);
            const versie = s.version;
            await tik(p, '.vt-kaart .groot', 'verhaal-verder', 30000);
            await wachtOpVersie(versie);
            continue;
          }
          const zetten = verhaalZetten(s, personas, rand);
          const versie = s.version;
          await kiek(scherm, `scherm-${w.t}`, 1);
          for (const z of zetten) {
            const p = await kiesHeld(z.held);
            const a = z.actie;
            if (a.soort === 'kies' && w.t === 'keuze') {
              const n = w.opties.findIndex(o => o.id === a.optie);
              await p.locator('.vt-opties .keuze-knop').nth(n).waitFor({ state: 'visible', timeout: 60000 });
              await kiek(p, `tel-keuze-${w.vorm}`, 1);
              const wachter = Object.entries(telefoon).find(([h, x]) => x !== p && h !== z.held && w.vorm !== 'stemming');
              if (wachter) await kiek(wachter[1], `tel-ander-kiest-${w.vorm}`, 1);
              await p.locator('.vt-opties .keuze-knop').nth(n).click();
              tel('tikken');
            } else if (a.soort === 'gooi') {
              await p.locator('.vt-proef .gooivlak').waitFor({ state: 'visible', timeout: 60000 });
              await kiek(p, 'tel-proef', 1);
              const profiel = PROFIEL && !profielKlaar ? await scherm.context().newCDPSession(scherm) : null;
              if (profiel) {
                profielKlaar = true;
                await profiel.send('Profiler.enable');
                await profiel.send('Profiler.start');
              }
              await veeg(p);
              if (profiel) {
                await slaap(27000);
                const { profile } = await profiel.send('Profiler.stop');
                // Eigen tijd per functie: het aantal monsters maal de tijd per monster.
                const dt = (profile.endTime - profile.startTime) / Math.max(1, profile.samples?.length ?? 1) / 1000;
                const tel_: Record<number, number> = {};
                for (const id of profile.samples ?? []) tel_[id] = (tel_[id] ?? 0) + dt;
                const top = profile.nodes.map(n => ({ ms: Math.round(tel_[n.id] ?? 0), f: `${n.callFrame.functionName || '(anoniem)'} ${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber}` })).sort((x, y) => y.ms - x.ms).slice(0, 14);
                log('profiel eerste proefworp', JSON.stringify(top));
              }
              await slaap(1200);
              await kiek(scherm, 'scherm-proef-worp', 4);
              // Ligt de steen er nog als het scherm al verder wil (een proef vlak voor een gevecht)?
              await slaap(900);
              await kiek(scherm, 'scherm-proef-uitslag', 4);
            } else if (a.soort === 'noem') {
              await p.locator('.vt-opties .keuze-knop', { hasText: a.naam }).first().waitFor({ state: 'visible', timeout: 60000 });
              await kiek(p, 'tel-benoem', 1);
              await p.locator('.vt-opties .keuze-knop', { hasText: a.naam }).first().click();
              tel('tikken');
            } else if (a.soort === 'ring') {
              const knop = p.locator('.vt-opties.rij .keuze-knop', { hasText: a.stand }).first();
              await knop.waitFor({ state: 'visible', timeout: 60000 });
              await kiek(p, 'tel-raadsel', 2);
              await knop.click();
              tel('tikken');
            } else if (a.soort === 'antwoord' && w.t === 'gesprek') {
              const n = w.antwoorden.findIndex(x => x.i === a.i);
              await p.locator('.vt-opties .keuze-knop').nth(n).waitFor({ state: 'visible', timeout: 60000 });
              await kiek(p, 'tel-gesprek', 1);
              const wachter = Object.entries(telefoon).find(([, x]) => x !== p);
              if (wachter) await kiek(wachter[1], 'tel-ander-praat', 1);
              await p.locator('.vt-opties .keuze-knop').nth(n).click();
              tel('tikken');
            }
            await slaap(250);
            await haal();
            if (stand.verhaal?.wacht?.t !== w.t) break;
          }
          if (!(await wachtOpVersie(versie, 8000))) throw new Error(`Keuze (${w.t}) kwam niet aan`);
          continue;
        }

        if (s.phase === 'gevecht') {
          if (s.initWacht) {
            const versie = s.version;
            await kiek(scherm, 'scherm-initiative', 1);
            for (const u of s.units.filter(x => x.side === 'held' && s.init?.[x.id] === undefined)) {
              const p = await kiesHeld(u.id);
              await p.locator('.init-tel .gooivlak').waitFor({ state: 'visible', timeout: 90000 });
              await kiek(p, 'tel-initiative', 1);
              await veeg(p);
              await slaap(SOLO ? 2600 : 300);
            }
            await wachtOpVersie(versie);
            const p0 = telefoon[HELDEN[0]];
            await kiek(p0, 'tel-initiative-gegooid', 1);
            continue;
          }
          const h = s.activeHeroId;
          if (!h) { await slaap(400); continue; }
          if (beurtVan !== `${s.round}:${h}:${s.beurt}`) {
            beurtVan = `${s.round}:${h}:${s.beurt}`;
            mem = nieuweBeurt(PERSONAS.slim, rand);
            const begin = Date.now();
            const p = await kiesHeld(h);
            await p.locator('.status2.aan').waitFor({ state: 'visible', timeout: 150000 });
            tijden.push({ wat: 'wacht-tot-mijn-beurt-zichtbaar', ms: Date.now() - begin, scene: sceneNu });
            await kiek(scherm, 'scherm-held-aan-zet', 2);
            const ander = Object.entries(telefoon).find(([x, q]) => x !== h && q !== p);
            if (ander) await kiek(ander[1], 'tel-niet-aan-de-beurt', 1);
            await eenmalig(`heldtab-${AANTAL}`, async () => {
              await p.locator('.tabs button', { hasText: 'Held' }).click();
              await slaap(250);
              await kiek(p, 'tel-held-tab', 3);
              await p.locator('.tabs button', { hasText: 'Acties' }).click();
            });
            await haal();
          }
          const zet = gevechtZet(stand, h, PERSONAS.slim, rand, mem!);
          const versie = stand.version;
          const begin = Date.now();
          await speelZet(h, zet);
          if (!(await wachtOpVersie(versie, 12000))) throw new Error(`Zet ${JSON.stringify(zet)} van ${h} kwam niet aan`);
          tijden.push({ wat: `zet-${zet.t}${zet.t === 'ability' ? `-${getVaardigheid(zet.abilityId).doel}` : ''}`, ms: Date.now() - begin, scene: sceneNu });
          if (zet.t !== 'endTurn') {
            await slaap(900);
            await kiek(scherm, `scherm-na-${zet.t === 'ability' ? getVaardigheid(zet.abilityId).doel : 'lopen'}`, 1);
            await kiek(telefoon[h], 'tel-kijk-naar-scherm', 1);
          } else {
            await slaap(1500);
            await kiek(scherm, 'scherm-vijandbeurt', 2);
          }
          continue;
        }

        if (s.phase === 'afloop') {
          const p = await kiesHeld(gastheer());
          const begin = Date.now();
          await p.locator('.afloop-verder').waitFor({ state: 'visible', timeout: 120000 });
          tijden.push({ wat: 'gevecht-echte-duur', ms: Date.now() - gevechtBegin, scene: sceneNu });
          tijden.push({ wat: 'wacht-op-afloop', ms: Date.now() - begin, scene: sceneNu });
          await kiek(scherm, 'scherm-afloop', 1);
          await kiek(p, 'tel-afloop-gastheer', 1);
          const ander = Object.entries(telefoon).find(([, q]) => q !== p);
          if (ander) await kiek(ander[1], 'tel-afloop-speler', 1);
          const versie = s.version;
          await p.locator('.afloop-verder').click();
          tel('tikken');
          await wachtOpVersie(versie);
          continue;
        }
        await slaap(300);
      } catch (e) {
        const fout = (e as Error).message.split('\n')[0];
        log('MISLUKT', sceneNu, fout);
        const p = telefoon[stand.activeHeroId ?? gastheer()];
        const f = await kiek(p, 'fout-telefoon', 8);
        await kiek(scherm, 'fout-scherm', 8);
        bevindingen.push({ soort: 'handeling-mislukt', waar: sceneNu, wat: fout, foto: f });
        tel('handelingen-mislukt');
        // Door met de regieknop, zodat de avond niet vastloopt op één fout.
        await haal();
        if (stand.phase === 'gevecht' && stand.activeHeroId) await stuur({ t: 'endTurn', token: tokens[stand.activeHeroId] });
        else if (stand.phase === 'gevecht' && stand.initWacht) await stuur({ t: 'regie', token: tokens[gastheer()], actie: 'initiatief' });
        else if (ongelezen(stand).length) await stuur({ t: 'gelezen', token: tokens[gastheer()], alles: true });
        else if (stand.phase === 'afloop') await stuur({ t: 'verhaal', token: tokens[gastheer()], actie: { soort: 'verder' } });
        else await stuur({ t: 'regie', token: tokens[gastheer()], actie: 'overslaan' });
        // Open schermen sluiten
        for (const q of new Set(Object.values(telefoon))) await q.locator('.modus-knoppen button', { hasText: 'Terug' }).click({ timeout: 500 }).catch(() => {});
        await slaap(500);
      }
    }
  } finally {
    clearInterval(film);
  }
}

async function main() {
  const browser = await chromium.launch();
  let fout: string | undefined;
  try {
    await opzet(browser);
    await speel();
    await slaap(1500);
    await kiek(scherm, 'scherm-slot', 3);
    for (const p of new Set(Object.values(telefoon))) await kiek(p, 'tel-slot', 4);
  } catch (e) {
    fout = (e as Error).stack;
    log('GESTOPT', fout);
    if (scherm) await scherm.screenshot({ path: join(UIT, 'gestopt-scherm.png') }).catch(() => {});
    for (const [h, p] of Object.entries(telefoon)) await p.screenshot({ path: join(UIT, `gestopt-${h}.png`) }).catch(() => {});
  }
  const som: Record<string, { n: number; mediaan: number; p90: number; max: number }> = {};
  for (const k of new Set(tijden.map(t => t.wat))) {
    const l = tijden.filter(t => t.wat === k).map(t => t.ms).sort((a, b) => a - b);
    som[k] = { n: l.length, mediaan: l[Math.floor(l.length / 2)], p90: l[Math.floor(l.length * 0.9)], max: l[l.length - 1] };
  }
  const rapport = {
    opzet: { helden: HELDEN, scherm: SCHERM, solo: SOLO, start: START, snel: SNEL }, code, duurMin: +((Date.now() - t0) / 60000).toFixed(1),
    einde: stand?.verhaal?.einde, klaar: !!stand?.verhaal?.klaar, laatsteScene: sceneNu, fout, tellers, tijden: som, bevindingen, fotos,
  };
  writeFileSync(join(UIT, 'rapport.json'), JSON.stringify(rapport, null, 1));
  log(`klaar in ${rapport.duurMin} min, ${bevindingen.length} bevindingen, ${fotos.length} foto's, rapport in ${UIT}`);
  await browser.close();
}
void main();
