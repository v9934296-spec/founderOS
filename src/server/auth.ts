import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { supabaseConfig } from '@/lib/config';
import { founderId } from '@/lib/authorization';
import type { Database } from '@/types/database';

export async function serverClient() {
  const config = supabaseConfig();
  if (!config) redirect('/login');
  const jar = await cookies();
  return createServerClient<Database>(config.url, config.key, {
    cookieOptions: { httpOnly: true, sameSite: 'lax' },
    cookies: {
      getAll: () => jar.getAll(),
      setAll(values) {
        try {
          values.forEach(({ name, value, options }) => jar.set(name, value, { ...options, secure: process.env.NODE_ENV === 'production' && config.url.startsWith('https:') }));
        } catch {
          // Server Components are read-only. Proxy handles refresh writes.
        }
      },
    },
  });
}

export const requireOwner = cache(async () => {
  const db = await serverClient();
  const { data, error } = await db.auth.getUser();
  if (error && error.name !== 'AuthSessionMissingError' && error.status !== 401 && error.status !== 403) {
    redirect('/login?auth=unavailable');
  }
  const owner = founderId(data.user);
  if (!owner) redirect('/login');
  const access = await db.rpc('has_workspace_access');
  if (access.error) redirect('/login?auth=unavailable');
  if (access.data !== true) redirect('/login');
  return { db, owner, email: data.user?.email };
});
