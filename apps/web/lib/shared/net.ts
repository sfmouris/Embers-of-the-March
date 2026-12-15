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
  mode: 'move' | 'aim' | 'none';
  abilityId?: string;
  x: number;
  y: number;
}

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
