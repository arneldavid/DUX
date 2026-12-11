import { useCallback, useEffect, useState } from 'react';
import { send } from '../../messaging/client';
import type { PageType } from '../../features/capture/types';

export interface PageInfo {
  url: string;
  domain: string;
  pageType: PageType;
  companyWebsite: string;
}

/**
 * Tracks the active tab. LinkedIn is a single-page app, so clicking another job changes the URL
 * without a reload; chrome.tabs.onUpdated reports those changes too (spec section 7).
 */
export function usePageInfo(): PageInfo | null {
  const [info, setInfo] = useState<PageInfo | null>(null);
  const refresh = useCallback(() => {
    void send('tab.active').then(setInfo).catch(() => {});
  }, []);
  useEffect(() => {
    refresh();
    const onUpdated = (_id: number, change: { url?: string; status?: string }) => {
      if (change.url || change.status === 'complete') refresh();
    };
    chrome.tabs.onActivated.addListener(refresh);
    chrome.tabs.onUpdated.addListener(onUpdated);
    chrome.windows.onFocusChanged.addListener(refresh);
    return () => {
      chrome.tabs.onActivated.removeListener(refresh);
      chrome.tabs.onUpdated.removeListener(onUpdated);
      chrome.windows.onFocusChanged.removeListener(refresh);
    };
  }, [refresh]);
  return info;
}
