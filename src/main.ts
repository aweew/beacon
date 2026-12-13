import './styles.css';
import { GameController } from './ui/game';
import { TacticalController } from './ui/tactical/game';
import './ui/tactical/styles.css';

const app = document.getElementById('app');
if (app) {
  if (new URLSearchParams(window.location.search).get('mode') === 'classic') new GameController(app);
  else new TacticalController(app);
}
