import { applyCommand, createGame, GameError, hervat, type Command, type Scherm } from '@embers/engine';
import { installeerVerhaal } from '@embers/engine/verhaal';

// Het draaiboek van avond 1 draait alleen op de server.
// EMBERS_ALLEEN_GEVECHT=1 (alleen lokaal testen): start meteen het taverne-gevecht, zonder verhaal.
if (process.env.EMBERS_ALLEEN_GEVECHT !== '1') installeerVerhaal();
import { getStore, toPublic } from './store';
import type { StateMsg } from '../shared/net';

// Geen I, O, 0 of 1: makkelijk over te typen.
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
/** Koppel-id van een groot scherm: 16 tekens a-z0-9, anders null. */
export const normKoppel = (k: string | null | undefined) => (k && /^[a-z0-9]{16}$/.test(k) ? k : null);
export const normCode = (c: string) => c.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);

/** Nieuwe tafel. `koppel` = id van een groot scherm dat op /scherm wacht; dat springt dan naar deze tafel. */
export async function createRoom(owner?: string, scherm: Scherm = 'tafel', koppel?: string, gastheer?: string): Promise<string> {
  const store = getStore();
  for (let i = 0; i < 20; i++) {
    const code = Array.from({ length: 4 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join('');
    const game = createGame(code, Math.floor(Math.random() * 2 ** 32), undefined, owner, scherm);
    if (koppel) game.secret.koppel = koppel;
    if (gastheer) game.secret.gastheer = gastheer;
    const ok = await store.create(game);
    if (ok) return code;
  }
  throw new Error('Geen vrije tafelcode gevonden.');
}

export async function getRoom(code: string): Promise<StateMsg | null> {
  const s = await getStore().load(normCode(code));
  if (!s) return null;
  return { version: s.version, state: toPublic(s), events: [], busyMs: 0 };
}

export type CommandResult = { ok: true; msg: StateMsg } | { ok: false; error: string; status: number };

/** Laadt, voert uit, slaat op met versiecontrole (opnieuw bij botsing) en zendt uit. */
export async function runCommand(code: string, cmd: Command): Promise<CommandResult> {
  const store = getStore();
  for (let attempt = 0; attempt < 6; attempt++) {
    const s = await store.load(normCode(code));
    if (!s) return { ok: false, error: 'Deze tafel bestaat niet (meer).', status: 404 };
    let res;
    try {
      res = applyCommand(s, cmd);
    } catch (e) {
      if (e instanceof GameError) return { ok: false, error: e.message, status: 400 };
      throw e;
    }
    if (!(await store.save(res.state, s.version))) continue;
    const msg: StateMsg = { version: res.state.version, state: toPublic(res.state), events: res.events, busyMs: res.busyMs };
    // De stand is opgeslagen. Lukt het rondsturen niet, dan is de opdracht toch gelukt:
    // elk scherm haalt de stand binnen een paar tellen zelf op.
    try {
      await store.publish(s.code, msg);
    } catch (e) {
      console.error('rondsturen mislukt', s.code, e);
    }
    return { ok: true, msg };
  }
  return { ok: false, error: 'Het is even druk. Probeer het nog eens.', status: 409 };
}

/** Geheime sleutel: wie hem bij het kiezen van een held meestuurt, wordt gastheer. */
export const nieuweSleutel = () => Array.from(crypto.getRandomValues(new Uint8Array(18)), b => b.toString(16).padStart(2, '0')).join('');

export type HervatResult = { ok: true; code: string; gastheer: string } | { ok: false; error: string; status: number };

/** Een opgeslagen avond weer openen, eventueel voor een wachtend groot scherm (`koppel`). */
export async function resumeRoom(code: string, opts: { scherm?: Scherm; koppel?: string; owner?: string }): Promise<HervatResult> {
  const store = getStore();
  for (let attempt = 0; attempt < 6; attempt++) {
    const s = await store.load(normCode(code));
    if (!s || !s.bewaard) return { ok: false, error: 'Deze avond is niet (meer) bewaard.', status: 404 };
    // Een tafel die nu gespeeld wordt niet overnemen: dan moet iedereen zijn held opnieuw kiezen.
    if (!s.gestopt) return { ok: false, error: 'Deze avond wordt nu gespeeld. Sla hem eerst op met de regieknop.', status: 409 };
    // Met accounts: alleen je eigen avond, ook geen avond zonder eigenaar (uit de beta).
    if (opts.owner !== undefined && s.owner !== opts.owner) return { ok: false, error: 'Dit is niet jouw avond.', status: 403 };
    const gastheer = nieuweSleutel();
    const nieuw = hervat(s, { scherm: opts.scherm, koppel: opts.koppel, gastheer });
    if (!(await store.save(nieuw, s.version))) continue;
    await store.publish(s.code, { version: nieuw.version, state: toPublic(nieuw), events: [], busyMs: 0 });
    return { ok: true, code: s.code, gastheer };
  }
  return { ok: false, error: 'Het is even druk. Probeer het nog eens.', status: 409 };
}
