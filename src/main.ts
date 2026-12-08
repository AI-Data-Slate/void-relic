import './ui/theme/theme.css';
import './style.css';
import './ui/combat/combat.css';
import { GAME_DATA } from './data';
import { newCombat } from './ui/combat/controller';
import { mountCombat, type CombatScreen } from './ui/combat/screen';
import { titleScreen } from './ui/title';

const app = document.querySelector<HTMLDivElement>('#app');
if (!app) throw new Error('Missing #app mount point');
const mount = app;

const params = new URLSearchParams(window.location.search);
const fight = params.get('fight');

if (fight) {
  // Debug entry until the map lands: /?fight=<encounterId>&seed=<seed>
  const seed = params.get('seed') ?? 'debug';
  let screen: CombatScreen | undefined;
  const start = (): void => {
    screen?.destroy();
    const ctl = newCombat(GAME_DATA.content, GAME_DATA.encounters, fight, seed);
    screen = mountCombat(mount, ctl, start);
  };
  start();
} else {
  mount.append(titleScreen());
}
