import type { EventDef } from './types';

/** Six events. The Scum Master (not a party member) appears in two. */
export const EVENTS: EventDef[] = [
  {
    id: 'scumMasterStash',
    title: 'The Scum Master Is Open for Business',
    speaker: 'scumMaster',
    text:
      'A grinning trader perches on a crate of stolen medical stock, as if the corridor were his shop. ' +
      '"Friends! Fellow survivors! I have something special. Hardly ever used. Nobody died for it. Much."',
    choices: [
      {
        id: 'buy',
        label: 'Pay 60 scrap for the "special" item',
        minScrap: 60,
        result: 'He counts the scrap twice and hands over a lantern that is already lit.',
        effects: [
          { kind: 'scrap', amount: -60 },
          { kind: 'relic', relic: 'emberLantern' },
        ],
      },
      {
        id: 'haggle',
        label: 'Haggle (Nine does the talking)',
        result:
          'Nine shouts until the trader flinches. The price drops, and so does your composure.',
        effects: [
          { kind: 'scrap', amount: -25 },
          { kind: 'cardChoice', rarity: 'uncommon', offered: 3 },
          { kind: 'dread', amount: 8 },
        ],
        minScrap: 25,
      },
      {
        id: 'leave',
        label: 'Walk away',
        result:
          '"Your loss! It is always somebody\'s loss." He is still smiling when you turn the corner.',
        effects: [],
      },
    ],
  },
  {
    id: 'scumMasterDice',
    title: 'Loaded Dice',
    speaker: 'scumMaster',
    text:
      'The Scum Master rattles a cup of bone dice on an upturned ammo box. "One roll. Win and I pay double. ' +
      'Lose and, well. You will not be here to complain."',
    choices: [
      {
        id: 'bet',
        label: 'Bet 30 scrap',
        minScrap: 30,
        result: 'The dice are loaded, but they are loaded in your favour. He looks genuinely ill.',
        effects: [{ kind: 'scrap', amount: 30 }],
      },
      {
        id: 'cheat',
        label: 'Let Nine "inspect" the dice',
        result:
          'Nine finds three different weights and a small knife. The Scum Master pays up, sweating.',
        effects: [
          { kind: 'scrap', amount: 35 },
          { kind: 'dread', amount: 5 },
        ],
      },
      {
        id: 'walk',
        label: 'Decline politely',
        result: '"Wise," he says, pocketing the dice. "Cowardly, but wise."',
        effects: [],
      },
    ],
  },
  {
    id: 'brokenMedbay',
    title: 'Broken Med-Bay',
    text:
      'A medical pod hums in the dark, half its casing missing. A faint green light pulses inside. ' +
      'The readout says "ACCEPTING PATIENTS", over and over, in many languages.',
    choices: [
      {
        id: 'rest',
        label: 'Use the pod (heal 25% of everyone; Dread +10)',
        result: 'The pod works. It also watches you while it does.',
        effects: [
          { kind: 'hpPct', hero: 'all', pct: 25 },
          { kind: 'dread', amount: 10 },
        ],
      },
      {
        id: 'strip',
        label: 'Strip it for parts (+40 scrap)',
        result:
          'Ferrum catalogues every bolt. The pod makes a sound like a sigh when the last one comes out.',
        effects: [{ kind: 'scrap', amount: 40 }],
      },
    ],
  },
  {
    id: 'whisperingVent',
    title: 'The Whispering Vent',
    text:
      'Something is talking in the ventilation. It sounds like a crewman reading a duty roster. ' +
      'Some of the names on it are yours.',
    choices: [
      {
        id: 'listen',
        label: 'Listen closely (Dread +15, gain a relic)',
        result: 'You write down what it says. By the end you are not sure who was speaking.',
        effects: [
          { kind: 'dread', amount: 15 },
          { kind: 'relic', relic: 'candleStub' },
        ],
      },
      {
        id: 'seal',
        label: 'Weld the grate shut (lose 15 scrap)',
        minScrap: 15,
        result: 'The whispering stops. Then it starts again, from inside your own helmet.',
        effects: [{ kind: 'scrap', amount: -15 }],
      },
    ],
  },
  {
    id: 'sealedBerth',
    title: 'Sealed Crew Berth',
    text:
      'The door is welded from the outside. Scratching comes from the inside, patient and rhythmic. ' +
      'The weld has a plaque: "DO NOT OPEN. SIGNED, THE CAPTAIN."',
    choices: [
      {
        id: 'open',
        label: 'Cut it open (fight; extra card reward)',
        result: 'The scratching stops. For a second, there is perfect silence.',
        effects: [
          { kind: 'fight', encounter: 'swarmPack' },
          { kind: 'cardChoice', rarity: 'uncommon', offered: 3 },
        ],
      },
      {
        id: 'leave',
        label: 'Leave it sealed',
        result: 'Behind you, the scratching resumes.',
        effects: [{ kind: 'dread', amount: 3 }],
      },
    ],
  },
  {
    id: 'maintenanceCradle',
    title: 'Maintenance Cradle',
    text:
      'A working repair cradle, bolted to the deck. A paint-flaked sign: "ONE UNIT AT A TIME. NO EXCEPTIONS. ' +
      'THE CRADLE IS NOT RESPONSIBLE."',
    choices: [
      {
        id: 'bastion',
        label: 'Reinforce Bastion (+8 max Integrity)',
        result: 'The cradle hums. Bastion stands up taller than it went in.',
        effects: [{ kind: 'maxHp', hero: 'bastion', amount: 8 }],
      },
      {
        id: 'tune',
        label: 'Re-tune a card (upgrade one)',
        result: 'Ferrum adjusts the dials with the focus of a priest. Something clicks into place.',
        effects: [{ kind: 'upgradeCard', count: 1 }],
      },
      {
        id: 'strip',
        label: 'Strip a card from the deck (remove one)',
        result: 'Nine yells that nobody asked him. It was the right call anyway.',
        effects: [{ kind: 'removeCard', count: 1 }],
      },
    ],
  },
];
