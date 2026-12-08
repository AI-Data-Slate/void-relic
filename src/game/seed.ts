const WORDS = [
  'ash',
  'brass',
  'candle',
  'drift',
  'ember',
  'furnace',
  'gantry',
  'hollow',
  'iron',
  'jetty',
];

/** A readable random seed for a new run (UI only; the engine never calls this). */
export function chooseRandomSeed(): string {
  const pick = (): string => WORDS[Math.floor(Math.random() * WORDS.length)];
  return `${pick()}-${pick()}-${Math.floor(Math.random() * 9000 + 1000)}`;
}
