type PopupState = {
  allowed: boolean;
  reason: string;
  host: string;
  snippets: Array<{ id: string; label: string; value: string; category: string; sensitive: boolean }>;
};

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
  let state: PopupState | null = null;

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
  card.style.width = '280px';
  card.style.maxHeight = '300px';
  card.style.overflow = 'auto';
  card.style.background = '#111827';
  card.style.color = '#F9FAFB';
  card.style.border = '1px solid #374151';
  card.style.borderRadius = '12px';
  card.style.boxShadow = '0 10px 30px rgba(0,0,0,0.3)';
  card.style.padding = '8px';
  root.appendChild(card);

  const open = async () => {
    const reply = await chrome.runtime.sendMessage({ type: 'snippets.popupState', payload: { url: location.href } }) as { ok: boolean; data?: PopupState; error?: { message: string } };
    if (!reply.ok || !reply.data) {
      card.textContent = reply.error?.message ?? 'Unable to open DUX snippets.';
      root.style.display = 'block';
      return;
    }
    state = reply.data;
    card.innerHTML = '';

    const title = document.createElement('div');
    title.textContent = 'DUX snippets';
    title.style.fontSize = '12px';
    title.style.fontWeight = '600';
    title.style.marginBottom = '6px';
    card.appendChild(title);

    if (!state.allowed) {
      const msg = document.createElement('p');
      msg.textContent = state.reason || 'Autofill is not available on this site.';
      msg.style.fontSize = '12px';
      msg.style.color = '#D1D5DB';
      card.appendChild(msg);
    } else if (!state.snippets.length) {
      const empty = document.createElement('p');
      empty.textContent = 'No snippets yet. Add snippets in the DUX side panel first.';
      empty.style.fontSize = '12px';
      empty.style.color = '#D1D5DB';
      card.appendChild(empty);
    } else {
      for (const snippet of state.snippets) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = `${snippet.label} · ${snippet.category}`;
        btn.style.width = '100%';
        btn.style.textAlign = 'left';
        btn.style.background = '#1F2937';
        btn.style.color = '#F9FAFB';
        btn.style.border = '1px solid #374151';
        btn.style.borderRadius = '10px';
        btn.style.padding = '6px 8px';
        btn.style.marginBottom = '6px';
        btn.onmousedown = (event) => {
          event.preventDefault();
        };
        btn.onclick = () => {
          const target = resolveTarget();
          if (!target) return;
          if (!insertTextIntoField(target, snippet.value)) return;
          void chrome.runtime.sendMessage({ type: 'snippets.markUsed', payload: { id: snippet.id } });
          root.style.display = 'none';
        };
        card.appendChild(btn);
      }
    }

    const controls = document.createElement('div');
    controls.style.display = 'flex';
    controls.style.gap = '6px';
    controls.style.marginTop = '6px';
    card.appendChild(controls);

    const block = document.createElement('button');
    block.type = 'button';
    block.textContent = 'Block this site';
    block.style.flex = '1';
    block.style.fontSize = '11px';
    block.style.borderRadius = '8px';
    block.style.padding = '6px 8px';
    block.style.border = '1px solid #4B5563';
    block.style.background = '#111827';
    block.style.color = '#D1D5DB';
    block.onclick = async () => {
      if (!state?.host) return;
      await chrome.runtime.sendMessage({ type: 'snippets.sitePolicy', payload: { host: state.host, mode: 'block' } });
      root.style.display = 'none';
    };
    controls.appendChild(block);

    const allow = document.createElement('button');
    allow.type = 'button';
    allow.textContent = 'Always allow';
    allow.style.flex = '1';
    allow.style.fontSize = '11px';
    allow.style.borderRadius = '8px';
    allow.style.padding = '6px 8px';
    allow.style.border = '1px solid #4B5563';
    allow.style.background = '#111827';
    allow.style.color = '#D1D5DB';
    allow.onclick = async () => {
      if (!state?.host) return;
      await chrome.runtime.sendMessage({ type: 'snippets.sitePolicy', payload: { host: state.host, mode: 'allow' } });
      root.style.display = 'none';
    };
    controls.appendChild(allow);

    root.style.display = 'block';
  };

  const place = () => {
    // Keep away from browser/native autofill dropdowns that usually appear below inputs.
    const x = Math.max(8, window.innerWidth - 300);
    const y = Math.max(8, window.innerHeight - 320);
    root.style.left = `${x}px`;
    root.style.top = `${y}px`;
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
    void open();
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

