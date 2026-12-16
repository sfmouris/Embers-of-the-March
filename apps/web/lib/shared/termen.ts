/**
 * Woordenlijst voor de telefoon. Spelregeltermen zijn Engels (officiële D&D-termen), de uitleg is Nederlands.
 */
export const TERMEN: { term: string; uitleg: string }[] = [
  { term: 'HP (Hit Points)', uitleg: 'Je leven. Schade haalt HP weg, genezen geeft het terug. Op 0 val je neer.' },
  { term: 'AC (Armor Class)', uitleg: 'Hoe moeilijk je te raken bent. Een aanval raakt als de worp plus bonus minstens jouw AC is.' },
  { term: 'd20', uitleg: 'De twintigzijdige dobbelsteen. Je gooit hem door hem op je telefoon omhoog te vegen. Hoog is goed.' },
  { term: 'Initiative', uitleg: 'Aan het begin van een gevecht gooit iedereen tegelijk een d20. Wie hoog gooit, is eerder aan de beurt.' },
  { term: 'Ronde', uitleg: 'Eén ronde: iedereen, vriend en vijand, is één keer aan de beurt geweest.' },
  { term: 'Move', uitleg: 'Lopen. Je mag per beurt zo ver lopen als je Speed. Eén vakje is 1,5 meter.' },
  { term: 'Action', uitleg: 'Het belangrijkste wat je in je beurt doet: aanvallen, een spreuk, een drankje. Eén per beurt.' },
  { term: 'Bonus Action', uitleg: 'Een klein extraatje naast je Action. Alleen als een kaart zegt dat het een Bonus Action is.' },
  { term: 'Reaction', uitleg: 'Iets wat je buiten je eigen beurt doet, als reactie op een ander. Eén per ronde.' },
  { term: 'Critical hit (voltreffer)', uitleg: 'Je gooit een natuurlijke 20 (Bram ook 19): de aanval raakt altijd en je gooit de schadedobbelstenen dubbel. Een 20 geeft ook Heroic Inspiration. Een natuurlijke 1 mist altijd (flater).' },
  { term: 'Heroic Inspiration', uitleg: 'Gooi je een 20 op de d20, dan krijg je Heroic Inspiration (het sterretje bij je naam). Je eerstvolgende mislukte d20-worp gooit het spel vanzelf opnieuw. Je kunt er één hebben: een tweede gaat naar een maat.' },
  { term: 'Advantage', uitleg: 'Je gooit twee d20 en neemt de hoogste. Disadvantage: de laagste.' },
  { term: 'Saving throw', uitleg: 'Een worp om een effect te weerstaan, zoals vuur of een vloek. Haal je de DC, dan valt het mee.' },
  { term: 'DC (Difficulty Class)', uitleg: 'Het getal dat je moet halen. DC 12 betekent: worp plus bonus minstens 12.' },
  { term: 'Spell Slot', uitleg: 'Brandstof voor sterkere spreuken. Op is op, tot je rust. Een Cantrip kost niets.' },
  { term: 'Sneak Attack', uitleg: 'Sparrow doet extra schade als ze Advantage heeft, of als een vriend naast het doel staat.' },
  { term: 'Steady Aim', uitleg: 'Sparrow blijft staan en mikt: haar volgende aanval krijgt Advantage.' },
  { term: 'Unconscious', uitleg: 'Op 0 HP val je neer. Een vriend kan je genezen; dan sta je weer op.' },
  { term: 'Potion of Healing', uitleg: 'Een drankje dat HP teruggeeft. Je kunt het ook aan een ander geven die naast je staat.' },
];

export const ZO_SPEEL_JE: string[] = [
  'Het spel vertelt het verhaal op het grote scherm. De gastheer tikt op Verder.',
  'Je telefoon is je held: wat jij weet, wat jij kunt en wat alleen jij ziet.',
  'Moet de groep kiezen? Iedereen stemt op de eigen telefoon.',
  'Gevecht: iedereen gooit tegelijk Initiative. Daarna is iedereen om de beurt. Je telefoon trilt als jij aan de beurt bent.',
  'Jouw beurt: lopen (Move), één Action en soms een Bonus Action. Daarna tik je op Einde beurt.',
  'Gooien: veeg de d20 op je telefoon omhoog. Hoe hard je veegt, bepaalt hoe wild hij rolt.',
];

/** Vaardigheden heten in het draaiboek Nederlands; aan tafel gebruiken we de officiële Engelse naam. */
const VAARDIGHEID: Record<string, string> = {
  atletiek: 'Athletics', vingervlugheid: 'Sleight of Hand', sluipen: 'Stealth', religie: 'Religion',
  arcana: 'Arcana', overtuigen: 'Persuasion', intimideren: 'Intimidation', misleiden: 'Deception',
};
export const vaardigheidEn = (v: string) => VAARDIGHEID[v] ?? v;
