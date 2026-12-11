import type { SiteAdapter } from './adapters/types';
import { genericAdapter } from './adapters/generic';
import { linkedinJobAdapter } from './adapters/linkedinJob';
import { linkedinCompanyAdapter } from './adapters/linkedinCompany';
import { linkedinProfileAdapter } from './adapters/linkedinProfile';

/**
 * The one list of site adapters (spec section 4). To support a new site (Indeed, Glassdoor, ...),
 * add an adapter module and register it here; nothing else changes.
 */
export const ADAPTERS: SiteAdapter[] = [linkedinJobAdapter, linkedinProfileAdapter, linkedinCompanyAdapter, genericAdapter];

export const adapterFor = (id: string) => ADAPTERS.find((a) => a.id === id);


