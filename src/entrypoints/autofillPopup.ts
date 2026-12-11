type PopupState = {
  allowed: boolean;
  reason: string;
  popupEnabled: boolean;
  snippets: Array<{ id: string; label: string; icon: string; value: string; category: string; sensitive: boolean }>;
};

function copyText(text: string): void {
  void navigator.clipboard.writeText(text).catch(() => {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  });
}

function insertTextIntoField(target: HTMLElement, text: string): boolean {
  if (target instanceof HTMLInputElement) {
    if (['password', 'file', 'hidden'].includes(target.type)) return false;
    if (target.readOnly || target.disabled) return false;
    target.focus();
    const start = target.selectionStart ?? target.value.length;
    const end = target.selectionEnd ?? target.value.length;
    target.setRangeText(text, start, end, 'end');
    target.dispatchEvent(new Event('beforeinput', { bubbles: true }));
    target.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
    target.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }
  if (target instanceof HTMLTextAreaElement) {
    if (target.readOnly || target.disabled) return false;
    target.focus();
    const start = target.selectionStart ?? target.value.length;
    const end = target.selectionEnd ?? target.value.length;
    target.setRangeText(text, start, end, 'end');
    target.dispatchEvent(new Event('beforeinput', { bubbles: true }));
    target.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
    target.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }
  if (target.isContentEditable) {
    target.focus();
    const ok = document.execCommand('insertText', false, text);
    if (!ok) target.textContent = `${target.textContent ?? ''}${text}`;
    target.dispatchEvent(new Event('beforeinput', { bubbles: true }));
    target.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
    target.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }
  return false;
}

function editableTarget(node: EventTarget | null): HTMLElement | null {
  if (!(node instanceof HTMLElement)) return null;
  if (node instanceof HTMLInputElement) return node;
  if (node instanceof HTMLTextAreaElement) return node;
  if (node.isContentEditable) return node;
  return null;
}

export default defineUnlistedScript(() => {
  const g = globalThis as unknown as { __duxPopupMounted?: boolean };
  if (g.__duxPopupMounted) return;
  g.__duxPopupMounted = true;

  let focused: HTMLElement | null = null;
  let popupEnabled = true;

  const resolveTarget = (): HTMLElement | null => {
    if (focused && focused.isConnected) return focused;
    return editableTarget(document.activeElement);
  };

  const root = document.createElement('div');
  root.id = 'dux-snippet-popup-root';
  root.style.position = 'fixed';
  root.style.zIndex = '2147483647';
  root.style.display = 'none';
  root.style.fontFamily = 'Inter, system-ui, sans-serif';
  document.documentElement.appendChild(root);

  const card = document.createElement('div');
  card.style.width = '320px';
  card.style.maxHeight = '340px';
  card.style.overflow = 'auto';
  card.style.background = '#111827';
  card.style.color = '#F9FAFB';
  card.style.border = '1px solid #374151';
  card.style.borderRadius = '12px';
  card.style.boxShadow = '0 10px 30px rgba(0,0,0,0.3)';
  card.style.padding = '8px';
  root.appendChild(card);

  const createQuietButton = (label: string): HTMLButtonElement => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.style.fontSize = '11px';
    button.style.border = '1px solid #4B5563';
    button.style.background = '#111827';
    button.style.color = '#D1D5DB';
    button.style.borderRadius = '8px';
    button.style.padding = '3px 7px';
    button.style.height = '22px';
    button.style.cursor = 'pointer';
    button.onmousedown = (event) => event.preventDefault();
    return button;
  };

  const place = () => {
    const x = Math.max(8, window.innerWidth - 340);
    const y = Math.max(8, window.innerHeight - 360);
    root.style.left = `${x}px`;
    root.style.top = `${y}px`;
  };

  const open = async () => {
    const reply = await chrome.runtime.sendMessage({ type: 'snippets.popupState', payload: { url: location.href } }) as { ok: boolean; data?: PopupState; error?: { message: string } };
    if (!reply.ok || !reply.data) {
      card.textContent = reply.error?.message ?? 'Unable to open DUX snippets.';
      root.style.display = 'block';
      return;
    }

    const state = reply.data;
    popupEnabled = state.popupEnabled;
    if (!popupEnabled) {
      root.style.display = 'none';
      return;
    }

    card.innerHTML = '';
    const head = document.createElement('div');
    head.style.display = 'flex';
    head.style.alignItems = 'center';
    head.style.justifyContent = 'space-between';
    head.style.marginBottom = '6px';

    const title = document.createElement('div');
    title.textContent = 'DUX snippets';
    title.style.fontSize = '12px';
    title.style.fontWeight = '600';
    head.appendChild(title);

    const toggle = createQuietButton('Disable popup');
    toggle.onclick = async () => {
      await chrome.runtime.sendMessage({ type: 'snippets.popupToggle', payload: { enabled: false } });
      popupEnabled = false;
      root.style.display = 'none';
    };
    head.appendChild(toggle);
    card.appendChild(head);

    if (!state.allowed) {
      const msg = document.createElement('p');
      msg.textContent = state.reason || 'Autofill is not available on this site.';
      msg.style.fontSize = '12px';
      msg.style.color = '#D1D5DB';
      card.appendChild(msg);
      root.style.display = 'block';
      return;
    }

    if (!state.snippets.length) {
      const empty = document.createElement('p');
      empty.textContent = 'No snippets yet. Add snippets in the DUX side panel first.';
      empty.style.fontSize = '12px';
      empty.style.color = '#D1D5DB';
      card.appendChild(empty);
      root.style.display = 'block';
      return;
    }

    for (const snippet of state.snippets) {
      const row = document.createElement('button');
      row.type = 'button';
      row.onmousedown = (event) => event.preventDefault();
      row.onclick = () => {
        const target = resolveTarget();
        if (!target) return;
        if (!insertTextIntoField(target, snippet.value)) return;
        void chrome.runtime.sendMessage({ type: 'snippets.markUsed', payload: { id: snippet.id } });
        root.style.display = 'none';
      };
      row.style.width = '100%';
      row.style.textAlign = 'left';
      row.style.border = '1px solid #374151';
      row.style.background = '#1F2937';
      row.style.borderRadius = '10px';
      row.style.padding = '6px 8px';
      row.style.marginBottom = '6px';
      row.style.cursor = 'pointer';
      row.onmouseenter = () => { row.style.background = '#243042'; };
      row.onmouseleave = () => { row.style.background = '#1F2937'; };

      const top = document.createElement('div');
      top.style.display = 'flex';
      top.style.alignItems = 'center';
      top.style.justifyContent = 'space-between';

      const label = document.createElement('div');
      label.textContent = `${snippet.icon} ${snippet.label}`;
      label.style.fontSize = '12px';
      label.style.fontWeight = '600';
      top.appendChild(label);

      const copy = createQuietButton('Copy');
      copy.onclick = (event) => {
        event.stopPropagation();
        copyText(snippet.value);
        void chrome.runtime.sendMessage({ type: 'snippets.markUsed', payload: { id: snippet.id } });
      };
      top.appendChild(copy);
      row.appendChild(top);

      const value = document.createElement('div');
      value.textContent = snippet.sensitive ? '••••••••••' : (snippet.value || '(empty)');
      value.style.fontSize = '11px';
      value.style.color = '#D1D5DB';
      value.style.marginTop = '2px';
      row.appendChild(value);

      const hint = document.createElement('div');
      hint.textContent = 'Click card to insert';
      hint.style.fontSize = '10px';
      hint.style.color = '#9CA3AF';
      hint.style.marginTop = '4px';
      row.appendChild(hint);

      card.appendChild(row);
    }

    root.style.display = 'block';
  };

  document.addEventListener('focusin', (event) => {
    focused = editableTarget(event.target);
    if (!focused) {
      root.style.display = 'none';
      return;
    }
    if (focused instanceof HTMLInputElement && focused.type === 'password') {
      root.style.display = 'none';
      return;
    }
    place();
    if (popupEnabled) void open();
  });

  window.addEventListener('resize', () => {
    if (root.style.display === 'none') return;
    place();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') root.style.display = 'none';
  });

  document.addEventListener('mousedown', (event) => {
    if (!root.contains(event.target as Node) && event.target !== focused) {
      root.style.display = 'none';
    }
  });
});

