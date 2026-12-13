'use client';
import { useState } from 'react';
import { authClient } from '@/lib/client/auth';

/**
 * Inloggen zonder wachtwoord: je krijgt een mail met een code (en een link).
 * Nieuwe spelers kiezen daarna hun naam.
 */
export function Inloggen({ titel = 'Log in om mee te spelen' }: { titel?: string }) {
  const [stap, setStap] = useState<'mail' | 'code'>('mail');
  const [mail, setMail] = useState('');
  const [code, setCode] = useState('');
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState('');

  const stuur = async () => {
    setBezig(true);
    setFout('');
    const sb = await authClient();
    const { error } = await sb!.auth.signInWithOtp({ email: mail.trim(), options: { shouldCreateUser: true, emailRedirectTo: location.href } });
    setBezig(false);
    if (error) return setFout(error.message.includes('rate') ? 'Even wachten, je vroeg net al een mail aan.' : 'Dat lukte niet. Klopt je mailadres?');
    setStap('code');
  };
  const check = async () => {
    setBezig(true);
    setFout('');
    const sb = await authClient();
    const { error } = await sb!.auth.verifyOtp({ email: mail.trim(), token: code.trim(), type: 'email' });
    setBezig(false);
    if (error) setFout('Die code klopt niet of is verlopen.');
  };

  return (
    <div className="inloggen stap">
      <h1 className="stap-titel">{titel}</h1>
      {stap === 'mail' ? (
        <form onSubmit={e => { e.preventDefault(); stuur(); }}>
          <p className="stap-tekst">Je krijgt een mail met een code. Geen wachtwoord nodig.</p>
          <input type="email" autoComplete="email" inputMode="email" value={mail} onChange={e => setMail(e.target.value)} placeholder="jij@voorbeeld.nl" aria-label="Mailadres" />
          <button className="groot" disabled={bezig || !mail.includes('@')}>Stuur de code</button>
        </form>
      ) : (
        <form onSubmit={e => { e.preventDefault(); check(); }}>
          <p className="stap-tekst">Kijk in je mail ({mail}). Typ de code, of tik op de link in de mail.</p>
          <input inputMode="numeric" autoComplete="one-time-code" value={code} onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 8))} placeholder="123456" aria-label="Code" />
          <button className="groot" disabled={bezig || code.length < 6}>Inloggen</button>
          <button type="button" className="link" onClick={() => setStap('mail')}>Ander mailadres</button>
        </form>
      )}
      {fout && <p className="fout">{fout}</p>}
    </div>
  );
}

/** Eenmalig: hoe heet je aan tafel? */
export function KiesNaam() {
  const [naam, setNaam] = useState('');
  const [bezig, setBezig] = useState(false);
  const opslaan = async () => {
    setBezig(true);
    const sb = await authClient();
    await sb!.auth.updateUser({ data: { naam: naam.trim().slice(0, 20) } });
    setBezig(false);
  };
  return (
    <div className="inloggen stap">
      <h1 className="stap-titel">Hoe heet je aan tafel?</h1>
      <form onSubmit={e => { e.preventDefault(); opslaan(); }}>
        <input value={naam} maxLength={20} onChange={e => setNaam(e.target.value)} placeholder="Bijvoorbeeld Scott" aria-label="Naam" />
        <button className="groot" disabled={bezig || !naam.trim()}>Verder</button>
      </form>
    </div>
  );
}
