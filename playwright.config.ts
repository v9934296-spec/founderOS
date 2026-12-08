import { defineConfig } from '@playwright/test';

const url = process.env.FOS_TEST_SUPABASE_URL;
const key = process.env.FOS_TEST_SUPABASE_PUBLISHABLE_KEY;
if (url && !/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(url)) {
  throw new Error('Integration tests require a disposable loopback Supabase instance.');
}

export default defineConfig({
  testDir: 'tests/e2e',
  workers: 1,
  timeout: 60_000,
  use: { baseURL: 'http://localhost:3171', channel: process.env.FOS_BROWSER_CHANNEL || undefined },
  webServer: [
    {
      command: 'npm run start -- --port 3170',
      url: 'http://localhost:3170/login',
      env: { FOS_ENABLE_OPENAI: 'false', OPENAI_API_KEY: '', SUPABASE_SECRET_KEY: '', NEXT_PUBLIC_SUPABASE_URL: '', NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: '' },
    },
    ...(url && key ? [{
      command: 'npm run start -- --port 3171',
      url: 'http://localhost:3171/login',
      env: { FOS_ENABLE_OPENAI: 'false', OPENAI_API_KEY: '', SUPABASE_SECRET_KEY: process.env.FOS_TEST_SUPABASE_ADMIN_KEY ?? '', FOS_GITHUB_TOKEN: '', NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key },
    }] : []),
  ],
});
