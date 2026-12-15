import { EventEmitter } from 'node:events';
import type { GameState } from '@embers/engine';
import { MAX_BEWAARD, samenvatting, type RoomStore } from './store';

/**
 * Alles in het geheugen van één Node-proces. Werkt met `pnpm dev` of `pnpm start` op een laptop
 * in hetzelfde wifi-netwerk als de telefoons. Niet geschikt voor Vercel (meerdere processen).
 */
interface Mem {
  rooms: Map<string, GameState>;
  /** Laatst opgeslagen per tafel (ISO) */
  tijd: Map<string, string>;
  bus: EventEmitter;
}
const g = globalThis as unknown as { __embersMem?: Mem };

export function mem(): Mem {
  if (!g.__embersMem) {
    const bus = new EventEmitter();
    bus.setMaxListeners(200);
    g.__embersMem = { rooms: new Map(), tijd: new Map(), bus };
  }
  return g.__embersMem;
}

export function memoryStore(): RoomStore {
  const m = mem();
  return {
    mode: 'lokaal',
    async load(code) {
      const s = m.rooms.get(code);
      return s ? structuredClone(s) : null;
    },
    async create(state) {
      if (m.rooms.has(state.code)) return false;
      m.rooms.set(state.code, structuredClone(state));
      m.tijd.set(state.code, new Date().toISOString());
      return true;
    },
    async save(state, expected) {
      const cur = m.rooms.get(state.code);
      if (!cur || cur.version !== expected) return false;
      m.rooms.set(state.code, structuredClone(state));
      m.tijd.set(state.code, new Date().toISOString());
      return true;
    },
    async publish(code, msg) {
      m.bus.emit(`state:${code}`, msg);
    },
    async publishCursor(code, msg) {
      m.bus.emit(`cursor:${code}`, msg);
    },
    async findByKoppel(koppel) {
      for (const s of m.rooms.values()) if (s.secret.koppel === koppel) return s.code;
      return null;
    },
    async listBewaard(owner) {
      return [...m.rooms.values()]
        .filter(s => s.bewaard && s.gestopt && (!owner || s.owner === owner))
        .map(s => samenvatting(s, m.tijd.get(s.code) ?? ''))
        .sort((a, b) => b.op.localeCompare(a.op))
        .slice(0, MAX_BEWAARD);
    },
  };
}
