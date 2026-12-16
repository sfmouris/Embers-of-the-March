import type { GameEvent, GameState } from '@embers/engine';

export type PublicState = Omit<GameState, 'secret'>;

/** Wat de server na elk commando naar alle schermen stuurt. */
export interface StateMsg {
  version: number;
  state: PublicState;
  /** Alleen de nieuwe gebeurtenissen van dit commando, voor de animaties */
  events: GameEvent[];
  busyMs: number;
}

/** Vluchtig bericht: waar een speler met het touchpad naar wijst. Gaat niet via de database. */
export interface CursorMsg {
  heroId: string;
  mode: 'move' | 'aim' | 'none' | 'geluidtest';
  abilityId?: string;
  x: number;
  y: number;
}

/**
 * Vluchtig bericht van het grote scherm aan de telefoons: welke verteltekst staat er helemaal,
 * en speelt de tafel nog animaties af. Zo lopen telefoons niet voor op de tv.
 */
export interface TafelMsg {
  heroId: '@tafel';
  mode: 'tafel';
  /** seq van de laatste verteltekst die volledig in beeld staat */
  getoond: number;
  /** De tafel speelt nog animaties af */
  bezig: boolean;
  /** seq van de verteltekst die nu in beeld staat, ook als die nog uittypt. Ontbreekt bij oudere schermen. */
  toont?: number;
  /** De browser van het grote scherm laat geluid door (na één klik of toets daar). Ontbreekt bij oudere schermen. */
  geluid?: boolean;
}
export type KanaalMsg = CursorMsg | TafelMsg;
export const isTafelMsg = (m: KanaalMsg): m is TafelMsg => m.mode === 'tafel';

export interface InfoMsg {
  mode: 'lokaal' | 'supabase';
  /** Adres voor de QR-code. Op de laptop thuis is dat het wifi-adres, niet localhost. */
  joinOrigin: string;
  supabaseUrl?: string;
  supabaseKey?: string;
  /** Inloggen verplicht (Supabase ingesteld) */
  accounts: boolean;
  /** Gesloten beta: tafel maken vraagt een toegangscode */
  beta: boolean;
  warning?: string;
}

export const MAX_PUBLIC_EVENTS = 40;

/** Een opgeslagen avond in de lijst "Verder spelen". */
export interface BewaardeAvond {
  code: string;
  sceneId: string;
  phase: string;
  round: number;
  /** Wie er speelde: held en naam van de speler */
  helden: { heroId: string; name: string }[];
  /** Laatst gespeeld (ISO) */
  op: string;
  gestopt: boolean;
}
