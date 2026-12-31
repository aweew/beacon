/** 将出征选择项呈现为可搜索的大按钮列表，保留原表单值与 change 校验
 * @param form 出征编成表单
 */
export const mountDeploymentChoices = (form: HTMLFormElement): void => {
  const doc = form.ownerDocument;
  const panel = doc.createElement('section');
  panel.className = 'deployment-picker';
  panel.hidden = true;
  panel.setAttribute('aria-label', '选择编成');
  panel.innerHTML = '<header><h2></h2><button type="button">返回编成</button></header><input type="search" aria-label="搜索选项" placeholder="搜索姓名、属性或兵装"><div class="deployment-options"></div>';
  form.after(panel);
  const search = panel.querySelector<HTMLInputElement>('input')!;
  const list = panel.querySelector<HTMLElement>('.deployment-options')!;
  let current: HTMLSelectElement | null = null;
  let trigger: HTMLButtonElement | null = null;
  const buttons = new Map<HTMLSelectElement, HTMLButtonElement>();

  /** 同步摘要，选中的武将不能重复占用其他席位 */
  const sync = (): void => {
    const seats = ['leader', 'deputy', 'advisor'].map(name => form.elements.namedItem(name) as HTMLSelectElement);
    for (const seat of seats) {
      for (const option of seat.options) option.disabled = !!option.value && seats.some(other => other !== seat && other.value === option.value);
    }
    const exit = form.elements.namedItem('exit') as HTMLSelectElement;
    form.querySelector<HTMLButtonElement>('[type=submit]')!.disabled = !seats[0].value || !exit.value || (form.elements.namedItem('troops') as HTMLInputElement).disabled;
    for (const [select, button] of buttons) {
      button.textContent = select.selectedOptions[0]?.textContent ?? '暂无可用位置';
      button.disabled = !select.options.length;
    }
  };
  /** 关闭选项面板并恢复键盘操作位置 */
  const close = (): void => {
    panel.hidden = true;
    form.hidden = false;
    trigger?.setAttribute('aria-expanded', 'false');
    trigger?.focus({ preventScroll: true });
  };
  /** 使用文字过滤现有选项，禁用项保留原因可见 */
  const render = (): void => {
    list.replaceChildren();
    if (!current) return;
    for (const option of current.options) {
      if (!option.textContent?.includes(search.value.trim())) continue;
      const button = doc.createElement('button');
      button.type = 'button';
      button.textContent = `${option.textContent}${option.disabled ? ' · 已占其他席位' : ''}`;
      button.disabled = option.disabled;
      button.setAttribute('aria-pressed', String(option.selected));
      button.addEventListener('click', () => {
        current!.value = option.value;
        current!.dispatchEvent(new doc.defaultView!.Event('change', { bubbles: true }));
        close();
      });
      list.append(button);
    }
    if (!list.childElementCount) list.textContent = '没有匹配选项';
  };
  for (const select of form.querySelectorAll<HTMLSelectElement>('select')) {
    const label = select.parentElement!;
    const title = label.firstChild?.textContent?.trim() ?? '编成';
    const button = doc.createElement('button');
    button.type = 'button';
    button.className = 'deployment-choice';
    button.setAttribute('aria-label', `选择${title}`);
    button.setAttribute('aria-expanded', 'false');
    select.hidden = true;
    label.append(button);
    buttons.set(select, button);
    button.addEventListener('click', () => {
      current = select;
      trigger = button;
      search.value = '';
      panel.querySelector('h2')!.textContent = `选择${title}`;
      button.setAttribute('aria-expanded', 'true');
      form.hidden = true;
      panel.hidden = false;
      render();
      // 不主动唤起移动键盘，先展示全部候选项
      panel.querySelector('button')!.focus({ preventScroll: true });
    });
  }
  panel.querySelector('button')!.addEventListener('click', close);
  panel.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    close();
  });
  search.addEventListener('input', render);
  form.addEventListener('change', sync);
  sync();
};
