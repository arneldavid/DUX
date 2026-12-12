import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';

// WXT docs: https://wxt.dev/api/config.html
export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-react'],
  vite: () => ({ plugins: [tailwindcss()] }),
  manifest: {
    name: 'DUX',
    description: 'Personal job application assistant: cover letters, tracker and snippets.',
    // Spec section 4 permissions. "tabs" is added for page detection (spec section 7) and
    // "notifications" for the optional "result ready" desktop alert; see docs/DECISIONS.md.
    permissions: ['sidePanel', 'storage', 'unlimitedStorage', 'activeTab', 'scripting', 'contextMenus', 'tabs', 'notifications'],
    // AI providers (Claude, OpenAI, OpenRouter) and Airtable. See docs/DECISIONS.md.
    host_permissions: ['https://api.anthropic.com/*', 'https://api.openai.com/*', 'https://openrouter.ai/*', 'https://api.airtable.com/*'],
    // Autofill (milestone 6) and the local LM Studio server ask for access at runtime, not at install.
    optional_host_permissions: ['https://*/*', 'http://*/*'],
    action: { default_title: 'Open DUX' },
    commands: {
      'open-panel': {
        suggested_key: { default: 'Alt+Shift+D' },
        description: 'Open the DUX side panel',
      },
      'snippet-popup': {
        suggested_key: { default: 'Alt+Shift+S' },
        description: 'Show DUX snippet popup on the current page',
      },
    },
  },
});
