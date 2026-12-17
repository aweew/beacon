/** 将初始焦点放在弹窗容器上，避免默认突出关闭或确认按钮
 * @param dialog 已挂载的弹窗容器
 */
export const focusDialog = (dialog: HTMLElement): void => {
  dialog.tabIndex = -1;
  dialog.classList.add('dialog-focus-root');
  dialog.focus({ preventScroll: true });
};

/** 打开原生模态并保留焦点隔离，初始焦点不落入内部控件
 * @param dialog 已挂载的原生对话框
 */
export const openDialog = (dialog: HTMLDialogElement): void => {
  dialog.tabIndex = -1;
  dialog.autofocus = true;
  if (typeof dialog.showModal === 'function') dialog.showModal();
  else dialog.setAttribute('open', '');
  focusDialog(dialog);
};
