import './styles.css';
import { TacticalController } from './ui/tactical/game';
import './ui/tactical/styles.css';
import './ui/tactical/realm.css';
import './ui/highlights.css';
import './ui/action-dialog.css';
import './ui/event-banner.css';
import './ui/art/tokens.css';
import './ui/tactical/navigation.css';
import { mountArtFallback } from './ui/art/manifest';
import { mountActionArtFallback, preloadActionArt } from './ui/art/action-art';
import { mountFullscreen } from './ui/fullscreen';
import type { ScenarioId } from './core/types';

const app = document.getElementById('app');
if (app) {
  mountArtFallback(app);
  mountActionArtFallback(app);
  // 菜单阶段空闲预取场景画，军令弹窗打开即有图可用
  if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(() => preloadActionArt(), { timeout: 5000 });
  else window.setTimeout(preloadActionArt, 1000);
  const params = new URLSearchParams(window.location.search);
  const scenario: ScenarioId = params.get('scenario') === 'heroes' || params.get('heroes') === '1' ? 'heroes' : 'classic';
  new TacticalController(app, scenario, 'choose');
  const menu = app.querySelector<HTMLElement>('.tac-menu > div, .top-menu');
  if (menu) mountFullscreen(menu);
}
