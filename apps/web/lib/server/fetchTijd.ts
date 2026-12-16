/**
 * fetch met tijdslimiet voor de database. Zonder limiet kan één haperende vraag aan Supabase
 * een serverfunctie 300 seconden laten hangen (gezien op 15 dec tijdens het spelen).
 * Na de limiet faalt de vraag snel; de telefoons halen de stand toch elke paar seconden opnieuw op.
 */
export const DB_LIMIET_MS = 10_000;

export function fetchMetLimiet(ms = DB_LIMIET_MS): typeof fetch {
  return (input, init) => {
    const limiet = AbortSignal.timeout(ms);
    const signal = init?.signal ? AbortSignal.any([init.signal, limiet]) : limiet;
    return fetch(input, { ...init, signal });
  };
}
