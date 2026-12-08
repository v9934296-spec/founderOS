import 'server-only';

import { createClient } from '@supabase/supabase-js';
import { supabaseConfig } from '@/lib/config';
import type { Database, IntegrationHealth } from '@/types/database';

export function integrationAdmin() {
  const config = supabaseConfig();
  const key = process.env.SUPABASE_SECRET_KEY;
  return config && key ? createClient<Database>(config.url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  }) : null;
}

export async function recordHealth(admin: NonNullable<ReturnType<typeof integrationAdmin>>, owner: string,
  provider: IntegrationHealth['provider'], status: IntegrationHealth['status'], message: string) {
  const at = new Date().toISOString();
  return admin.from('integration_health').upsert({ owner_id: owner, provider, status, message, checked_at: at,
    ...(status === 'verified' ? { verified_at: at } : {}) }, { onConflict: 'owner_id,provider', defaultToNull: false });
}
