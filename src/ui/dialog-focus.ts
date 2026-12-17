/** 将初始焦点放在标题或弹窗容器上，避免默认突出关闭或确认按钮
 * @param dialog 已挂载的弹窗容器
 */
export const focusDialog = (dialog: HTMLElement): void => {
  const target = dialog.querySelector<HTMLElement>('h1, h2, [role=heading]') ?? dialog;
  target.tabIndex = -1;
  target.classList.add('dialog-focus-root');
  target.focus({ preventScroll: true });
};

/** 点击遮罩时执行原有关闭流程；从弹窗内部拖到遮罩不算关闭
 * @param surface 原生对话框或包裹弹窗的遮罩
 * @param dismiss 关闭或取消回调，负责清理并完成等待流程
 */
export const bindBackdropDismiss = (surface: HTMLElement, dismiss: () => void): void => {
  /** 原生遮罩以 dialog 为目标，需按边界排除弹窗自身的留白 */
  const isBackdrop = (event: MouseEvent): boolean => {
    if (event.target !== surface) return false;
    if (surface.tagName !== 'DIALOG') return true;
    const rect = surface.getBoundingClientRect();
    return event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom;
  };
  let startedOnBackdrop = true;
  surface.addEventListener('pointerdown', event => { startedOnBackdrop = isBackdrop(event); });
  surface.addEventListener('pointercancel', () => { startedOnBackdrop = false; });
  surface.addEventListener('click', event => {
    const clickedBackdrop = isBackdrop(event);
    const canDismiss = startedOnBackdrop && clickedBackdrop;
    startedOnBackdrop = true;
    if (!clickedBackdrop) return;
    event.stopPropagation();
    if (canDismiss) dismiss();
  });
};

const dismissibleDialogs = new WeakSet<HTMLDialogElement>();

/** 打开原生模态并保留焦点隔离，初始焦点不落入内部控件
 * @param dialog 已挂载的原生对话框
 */
export const openDialog = (dialog: HTMLDialogElement): void => {
  if (!dismissibleDialogs.has(dialog)) {
    bindBackdropDismiss(dialog, () => {
      if (!dialog.open) return;
      // 沿用 Esc 的取消处理，保留演出保护、音效清理与 Promise 收尾
      const EventClass = dialog.ownerDocument.defaultView!.Event;
      if (!dialog.dispatchEvent(new EventClass('cancel', { cancelable: true }))) return;
      if (typeof dialog.close === 'function') dialog.close();
      else dialog.removeAttribute('open');
    });
    dismissibleDialogs.add(dialog);
  }
  dialog.tabIndex = -1;
  const target = dialog.querySelector<HTMLElement>('h1, h2, [role=heading]') ?? dialog;
  dialog.querySelectorAll('[autofocus]').forEach(element => element.removeAttribute('autofocus'));
  dialog.autofocus = target === dialog;
  target.tabIndex = -1;
  target.autofocus = true;
  if (typeof dialog.showModal === 'function') dialog.showModal();
  else dialog.setAttribute('open', '');
  focusDialog(dialog);
};
