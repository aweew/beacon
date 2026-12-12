import './styles.css';
import { GameController } from './ui/game';

const app = document.getElementById('app');
if (app) {
  new GameController(app);
}