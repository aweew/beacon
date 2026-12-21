import { openDialog } from './dialog-focus';
import { icon, type IconName } from './icons';

type FullscreenDocument = Document & {
  webkitFullscreenEnabled?: boolean;
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
};

type FullscreenElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

/** 在游戏菜单挂载全屏开关，兼容使用 WebKit 前缀的浏览器
 * @param menu 当前模式的更多菜单
 */
export const mountFullscreen = (menu: HTMLElement): void => {
  const doc = menu.ownerDocument as FullscreenDocument;
  // 全屏整个文档，使游戏弹窗与提示同样保留在全屏内。
  const target = doc.documentElement as FullscreenElement;
  const hasStandardApi = typeof target.requestFullscreen === 'function';
  const canFullscreen = hasStandardApi
    ? doc.fullscreenEnabled !== false && typeof doc.exitFullscreen === 'function'
    : typeof target.webkitRequestFullscreen === 'function'
      && typeof doc.webkitExitFullscreen === 'function' && doc.webkitFullscreenEnabled !== false;
  const button = doc.createElement('button');
  button.type = 'button';
  button.dataset.fullscreen = '';
  const status = doc.createElement('p');
  status.className = 'fullscreen-status';
  status.setAttribute('role', 'status');
  status.hidden = true;
  const win = doc.defaultView!;
  const orientation = win.screen.orientation as (ScreenOrientation & {
    lock?: (orientation: 'landscape') => Promise<void>;
  }) | undefined;
  const landscapeButton = doc.createElement('button');
  landscapeButton.type = 'button';
  landscapeButton.dataset.landscape = '';
  let isLandscapePending = false;
  let hasOrientationLock = false;
  let lockUsesFullscreen = false;
  let isPending = false;

  /** 展示移动端使用指引
   * @param kind 使用指引类型
   */
  const showHelp = (kind: 'fullscreen' | 'landscape'): void => {
    const dialog = doc.createElement('dialog');
    dialog.className = 'display-help';
    dialog.setAttribute('aria-labelledby', 'display-help-title');
    dialog.innerHTML = kind === 'fullscreen'
      ? `<h2 id="display-help-title">全屏使用方法</h2><p>当前浏览器未开放网页全屏。iPhone 可尝试添加到主屏幕后独立打开，减少浏览器工具栏占用。</p><ol><li>打开浏览器的分享菜单，查找“添加到主屏幕”。</li><li>若 Edge 没有该选项，用 Safari 打开相同网址，再选择“分享 → 添加到主屏幕”；若有“作为网页 App 打开”选项，请开启。</li><li>从主屏幕图标启动游戏。显示效果取决于 iOS 版本。</li></ol><p>切换浏览器或独立窗口前，请先导出存档；新窗口可能不共享当前存档，需手动导入。</p><button type="button">知道了</button>`
      : `<h2 id="display-help-title">横屏使用方法</h2><p>当前浏览器未能自动切换方向，请手动横放手机。</p><ol><li>iPhone：打开控制中心，关闭“竖排方向锁定”（带圆箭头的锁图标）。</li><li>将手机横过来，游戏会自动切换为横屏布局。</li></ol><p>如果已横放但页面仍为竖屏，请检查系统方向锁定，或尝试在 Safari 中打开。</p><button type="button">知道了</button>`;
    // 独立挂载，避免游戏点击与快捷键处理干扰指引。
    dialog.addEventListener('keydown', event => event.stopPropagation());
    dialog.querySelector('button')!.addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => dialog.remove(), { once: true });
    doc.body.append(dialog);
    doc.querySelector('details.tac-menu, details.top-more')?.removeAttribute('open');
    openDialog(dialog);
  };

  /** 读取浏览器实际全屏状态，兼容 Esc 或系统手势退出 */
  const isFullscreen = (): boolean => Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);

  /** 菜单按钮保留图标，只替换可见文案 */
  const setMenuLabel = (target: HTMLButtonElement, name: IconName, label: string): void => {
    target.innerHTML = `${icon(name)}<span>${label}</span>`;
  };

  /** 同步按钮文案、可用性与无障碍状态 */
  const syncButton = (): void => {
    const isActive = isFullscreen();
    setMenuLabel(button, 'expand', canFullscreen ? (isActive ? '退出全屏' : '进入全屏') : '全屏使用方法');
    button.setAttribute('aria-pressed', String(isActive));
    button.disabled = isPending || isLandscapePending;
    button.title = canFullscreen ? (isActive ? '退出全屏显示' : '全屏显示游戏') : '查看手机全屏使用方法';
    if (hasOrientationLock && lockUsesFullscreen && !isActive) {
      orientation?.unlock();
      hasOrientationLock = false;
    }
  };

  /** 根据窗口实际方向更新横屏入口 */
  const syncLandscapeButton = (): void => {
    const isLandscape = win.innerWidth > win.innerHeight;
    setMenuLabel(landscapeButton, 'landscape', hasOrientationLock ? '取消横屏锁定' : (isLandscape ? '横屏使用中' : '横屏'));
    landscapeButton.setAttribute('aria-pressed', String(isLandscape));
    landscapeButton.disabled = isLandscapePending || isPending;
  };

  /** 尝试原生横屏锁定；浏览器限制时提供手动旋转指引 */
  const handleLandscape = async (): Promise<void> => {
    if (isLandscapePending || isPending) return;
    if (hasOrientationLock) {
      orientation?.unlock();
      hasOrientationLock = false;
      syncLandscapeButton();
      return;
    }
    if (win.innerWidth > win.innerHeight) return;
    if (!orientation?.lock) { showHelp('landscape'); return; }
    isLandscapePending = true;
    syncButton();
    syncLandscapeButton();
    try {
      // 多数移动浏览器仅在原生全屏下允许锁定方向。
      if (!isFullscreen() && canFullscreen) {
        if (hasStandardApi) await target.requestFullscreen();
        else await target.webkitRequestFullscreen!();
      }
      await orientation.lock('landscape');
      hasOrientationLock = true;
      lockUsesFullscreen = isFullscreen();
    } catch {
      showHelp('landscape');
    } finally {
      isLandscapePending = false;
      syncButton();
      syncLandscapeButton();
    }
  };

  /** 在用户点击内发起全屏请求，失败后允许重试 */
  const handleToggle = async (): Promise<void> => {
    if (isPending || isLandscapePending) return;
    if (!canFullscreen) { showHelp('fullscreen'); return; }
    isPending = true;
    status.hidden = true;
    syncButton();
    syncLandscapeButton();
    try {
      if (isFullscreen()) {
        if (hasStandardApi) await doc.exitFullscreen();
        else await doc.webkitExitFullscreen!();
      } else {
        if (hasStandardApi) await target.requestFullscreen();
        else await target.webkitRequestFullscreen!();
      }
    } catch {
      status.textContent = isFullscreen()
        ? '未能退出全屏，请使用浏览器的退出全屏操作。'
        : '未能进入全屏，请重试或检查浏览器的全屏权限。';
      status.hidden = false;
    } finally {
      isPending = false;
      syncButton();
      syncLandscapeButton();
    }
  };

  button.addEventListener('click', handleToggle);
  landscapeButton.addEventListener('click', handleLandscape);
  doc.addEventListener('fullscreenchange', syncButton);
  doc.addEventListener('webkitfullscreenchange', syncButton);
  doc.addEventListener('fullscreenchange', syncLandscapeButton);
  doc.addEventListener('webkitfullscreenchange', syncLandscapeButton);
  win.addEventListener('resize', syncLandscapeButton);
  menu.prepend(button, landscapeButton, status);
  syncButton();
  syncLandscapeButton();
};
