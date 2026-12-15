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
  let isPending = false;

  /** 读取浏览器实际全屏状态，兼容 Esc 或系统手势退出 */
  const isFullscreen = (): boolean => Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);

  /** 同步按钮文案、可用性与无障碍状态 */
  const syncButton = (): void => {
    const isActive = isFullscreen();
    button.textContent = canFullscreen ? (isActive ? '退出全屏' : '进入全屏') : '当前浏览器不支持全屏';
    button.setAttribute('aria-pressed', String(isActive));
    button.disabled = !canFullscreen || isPending;
    button.title = canFullscreen ? (isActive ? '退出全屏显示' : '全屏显示游戏') : '请尝试使用支持全屏的浏览器';
  };

  /** 在用户点击内发起全屏请求，失败后允许重试 */
  const handleToggle = async (): Promise<void> => {
    if (!canFullscreen || isPending) return;
    isPending = true;
    status.hidden = true;
    syncButton();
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
    }
  };

  button.addEventListener('click', handleToggle);
  doc.addEventListener('fullscreenchange', syncButton);
  doc.addEventListener('webkitfullscreenchange', syncButton);
  menu.prepend(button, status);
  syncButton();
};
