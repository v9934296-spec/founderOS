import { z } from 'zod';

const config = z.object({
  url: z.url({ protocol: /^https?$/ }),
  key: z.string().regex(/^sb_publishable_[A-Za-z0-9_-]+$/),
}).refine(({ url }) => {
  const parsed = URL.parse(url);
  return parsed !== null && !parsed.username && !parsed.password && !parsed.search && !parsed.hash && parsed.pathname === '/'
    && (parsed.protocol === 'https:' || ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname));
});

export function supabaseConfig() {
  // Resolve per running server so browser tests can use an isolated Supabase instance.
  const result = config.safeParse({
    url: Reflect.get(process.env, 'NEXT_PUBLIC_SUPABASE_URL'),
    key: Reflect.get(process.env, 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'),
  });
  return result.success ? result.data : null;
}
