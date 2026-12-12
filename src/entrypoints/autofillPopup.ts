type PopupState = {
  allowed: boolean;
  reason: string;
  popupEnabled: boolean;
  categories: string[];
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
  let keepWindowOpen = false;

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
  card.style.overflow = 'hidden';
  card.style.display = 'flex';
  card.style.flexDirection = 'column';
  card.style.background = '#0f172a';
  card.style.color = '#F9FAFB';
  card.style.border = '1px solid rgba(255,255,255,0.10)';
  card.style.borderTop = '3px solid #8B5CF6';
  card.style.borderRadius = '16px';
  card.style.boxShadow = '0 12px 36px rgba(15,23,42,0.45), 0 0 0 1px rgba(99,102,241,0.15)';
  card.style.padding = '0';
  root.appendChild(card);

  const styleTagId = 'dux-popup-scroll-style';
  if (!document.getElementById(styleTagId)) {
    const style = document.createElement('style');
    style.id = styleTagId;
    style.textContent = `
      #dux-snippet-popup-root .dux-popup-scroll {
        scrollbar-width: thin;
        scrollbar-color: rgba(99, 102, 241, 0.55) transparent;
      }
      #dux-snippet-popup-root .dux-popup-scroll::-webkit-scrollbar {
        width: 8px;
      }
      #dux-snippet-popup-root .dux-popup-scroll::-webkit-scrollbar-track {
        background: transparent;
      }
      #dux-snippet-popup-root .dux-popup-scroll::-webkit-scrollbar-thumb {
        background: rgba(99, 102, 241, 0.55);
        border-radius: 999px;
      }
      #dux-snippet-popup-root .dux-popup-scroll::-webkit-scrollbar-thumb:hover {
        background: rgba(168, 85, 247, 0.7);
      }
    `;
    document.head.appendChild(style);
  }

  const createQuietButton = (label: string): HTMLButtonElement => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.style.fontSize = '11px';
    button.style.border = '1px solid #4B5563';
    button.style.background = '#111827';
    button.style.color = '#D1D5DB';
    button.style.borderRadius = '999px';
    button.style.padding = '3px 7px';
    button.style.height = '22px';
    button.style.cursor = 'pointer';
    button.onmousedown = (event) => event.preventDefault();
    return button;
  };

  const hide = () => {
    root.style.display = 'none';
    keepWindowOpen = false;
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
    keepWindowOpen = false;

    card.innerHTML = '';
    const sticky = document.createElement('div');
    sticky.style.position = 'sticky';
    sticky.style.top = '0';
    sticky.style.zIndex = '5';
    sticky.style.background = '#0f172a';
    sticky.style.padding = '8px 8px 6px';
    sticky.style.borderBottom = '1px solid #374151';
    sticky.style.boxShadow = '0 2px 8px rgba(0,0,0,0.22)';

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

    const actions = document.createElement('div');
    actions.style.display = 'flex';
    actions.style.gap = '6px';

    const toggle = createQuietButton('Disable popup');
    toggle.onclick = async () => {
      await chrome.runtime.sendMessage({ type: 'snippets.popupToggle', payload: { enabled: false } });
      popupEnabled = false;
      hide();
    };
    actions.appendChild(toggle);

    const close = createQuietButton('Close');
    close.onclick = () => hide();
    actions.appendChild(close);

    head.appendChild(actions);
    sticky.appendChild(head);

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

    const categories = state.categories?.length ? state.categories : ['All'];
    let activeCategory = 'All';

    const keepRow = document.createElement('label');
    keepRow.style.display = 'inline-flex';
    keepRow.style.alignItems = 'center';
    keepRow.style.gap = '6px';
    keepRow.style.fontSize = '11px';
    keepRow.style.color = '#D1D5DB';
    keepRow.style.marginBottom = '6px';
    const keepSwitch = document.createElement('button');
    keepSwitch.type = 'button';
    keepSwitch.style.width = '34px';
    keepSwitch.style.height = '20px';
    keepSwitch.style.borderRadius = '999px';
    keepSwitch.style.border = '1px solid #4B5563';
    keepSwitch.style.background = '#1F2937';
    keepSwitch.style.padding = '1px';
    keepSwitch.style.cursor = 'pointer';
    const keepDot = document.createElement('span');
    keepDot.style.display = 'block';
    keepDot.style.width = '16px';
    keepDot.style.height = '16px';
    keepDot.style.borderRadius = '999px';
    keepDot.style.background = '#E5E7EB';
    keepDot.style.transition = 'transform 120ms ease';
    keepSwitch.appendChild(keepDot);
    const paintSwitch = () => {
      keepSwitch.style.background = keepWindowOpen ? '#4338CA' : '#1F2937';
      keepSwitch.style.borderColor = keepWindowOpen ? '#6366F1' : '#4B5563';
      keepDot.style.transform = keepWindowOpen ? 'translateX(14px)' : 'translateX(0)';
    };
    keepSwitch.onclick = () => {
      keepWindowOpen = !keepWindowOpen;
      paintSwitch();
    };
    paintSwitch();
    keepRow.appendChild(keepSwitch);
    const keepText = document.createElement('span');
    keepText.textContent = 'Keep window open';
    keepRow.appendChild(keepText);
    sticky.appendChild(keepRow);

    const tabs = document.createElement('div');
    tabs.style.display = 'flex';
    tabs.style.flexWrap = 'wrap';
    tabs.style.gap = '4px';
    tabs.style.marginBottom = '0';
    sticky.appendChild(tabs);
    card.appendChild(sticky);

    const listRoot = document.createElement('div');
    listRoot.className = 'dux-popup-scroll';
    listRoot.style.padding = '8px';
    listRoot.style.overflowY = 'auto';
    listRoot.style.maxHeight = '250px';
    card.appendChild(listRoot);

    const renderRows = () => {
      listRoot.innerHTML = '';
      const visible = activeCategory === 'All' ? state.snippets : state.snippets.filter((s) => s.category === activeCategory);
      for (const snippet of visible) {
        const row = document.createElement('button');
        row.type = 'button';
        row.onmousedown = (event) => event.preventDefault();
        row.onclick = () => {
          const target = resolveTarget();
          if (!target) return;
          if (!insertTextIntoField(target, snippet.value)) return;
          void chrome.runtime.sendMessage({ type: 'snippets.markUsed', payload: { id: snippet.id } });
          hide();
        };
        row.style.width = '100%';
        row.style.textAlign = 'left';
        row.style.border = '1px solid #374151';
        row.style.background = '#1F2937';
        row.style.borderRadius = '12px';
        row.style.padding = '6px 8px';
        row.style.marginBottom = '6px';
        row.style.cursor = 'pointer';
        row.style.transition = 'background 120ms ease, border-color 120ms ease, transform 120ms ease';
        row.onmouseenter = () => {
          row.style.background = '#273548';
          row.style.borderColor = '#6366F1';
          row.style.transform = 'translateY(-1px)';
        };
        row.onmouseleave = () => {
          row.style.background = '#1F2937';
          row.style.borderColor = '#374151';
          row.style.transform = 'translateY(0)';
        };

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
          copy.textContent = 'Copied';
          copy.style.borderColor = '#4F46E5';
          copy.style.background = '#312E81';
          copy.style.color = '#E0E7FF';
          window.setTimeout(() => {
            if (!copy.isConnected) return;
            copy.textContent = 'Copy';
            copy.style.borderColor = '#4B5563';
            copy.style.background = '#111827';
            copy.style.color = '#D1D5DB';
          }, 1200);
        };
        top.appendChild(copy);
        row.appendChild(top);

        const value = document.createElement('div');
        value.textContent = snippet.sensitive ? '••••••••••' : (snippet.value || '(empty)');
        value.style.fontSize = '11px';
        value.style.color = '#D1D5DB';
        value.style.marginTop = '2px';
        row.appendChild(value);

        const category = document.createElement('div');
        category.textContent = snippet.category;
        category.style.fontSize = '10px';
        category.style.color = '#9CA3AF';
        category.style.marginTop = '2px';
        row.appendChild(category);

        listRoot.appendChild(row);
      }
    };

    const categoryTone = (category: string, active: boolean): { bg: string; text: string; border: string } => {
      const map: Record<string, { bg: string; text: string; border: string }> = {
        All: { bg: '#1F2937', text: '#D1D5DB', border: '#4B5563' },
        Contact: { bg: '#1E3A8A', text: '#BFDBFE', border: '#3B82F6' },
        Links: { bg: '#064E3B', text: '#A7F3D0', border: '#10B981' },
        Address: { bg: '#3F1D2E', text: '#FBCFE8', border: '#EC4899' },
        Answers: { bg: '#422006', text: '#FDE68A', border: '#F59E0B' },
        Other: { bg: '#312E81', text: '#C7D2FE', border: '#6366F1' },
      };
      const base = map[category] ?? { bg: '#1F2937', text: '#D1D5DB', border: '#4B5563' };
      if (!active) return base;
      return {
        bg: base.border,
        text: '#FFFFFF',
        border: base.border,
      };
    };

    const renderTabs = () => {
      tabs.innerHTML = '';
      for (const category of categories) {
        const tab = createQuietButton(category);
        const active = category === activeCategory;
        const tone = categoryTone(category, active);
        tab.style.borderRadius = '8px';
        tab.style.padding = '4px 8px';
        tab.style.height = '24px';
        tab.style.borderColor = tone.border;
        tab.style.color = tone.text;
        tab.style.background = tone.bg;
        tab.style.transition = 'filter 120ms ease, transform 120ms ease';
        tab.onmouseenter = () => {
          tab.style.filter = 'brightness(1.08)';
          tab.style.transform = 'translateY(-1px)';
        };
        tab.onmouseleave = () => {
          tab.style.filter = 'brightness(1)';
          tab.style.transform = 'translateY(0)';
        };
        tab.onclick = () => {
          activeCategory = category;
          renderTabs();
          renderRows();
        };
        tabs.appendChild(tab);
      }
    };

    renderTabs();
    renderRows();

    root.style.display = 'block';
  };

  document.addEventListener('focusin', (event) => {
    if (root.contains(event.target as Node)) return;
    focused = editableTarget(event.target);
    if (!focused) {
      if (!keepWindowOpen) hide();
      return;
    }
    if (focused instanceof HTMLInputElement && focused.type === 'password') {
      if (!keepWindowOpen) hide();
      return;
    }
    place();
    if (keepWindowOpen && root.style.display !== 'none') return;
    if (popupEnabled) void open();
  });

  window.addEventListener('resize', () => {
    if (root.style.display === 'none') return;
    place();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') hide();
  });

  document.addEventListener('mousedown', (event) => {
    if (!keepWindowOpen && !root.contains(event.target as Node) && event.target !== focused) {
      hide();
    }
  });
});

