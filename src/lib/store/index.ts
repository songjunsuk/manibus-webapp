import { isSupabaseConfigured } from '../supabase';
import { createLocalStore } from './localStore';
import { createSupabaseStore } from './supabaseStore';
import type { ManibusStore, StoreMode } from './types';

/** `.env.local` 에 Supabase 키가 있으면 supabase, 없으면 local(데모) */
export const storeMode: StoreMode = isSupabaseConfigured ? 'supabase' : 'local';

let singleton: ManibusStore | null = null;

export function getStore(): ManibusStore {
  if (!singleton) {
    singleton = isSupabaseConfigured ? createSupabaseStore() : createLocalStore();
  }
  return singleton;
}

export type { ManibusStore, StoreMode, AppSnapshot } from './types';
