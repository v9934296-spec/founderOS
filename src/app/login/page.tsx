import { Brand } from '@/components/brand';
import { ActionForm } from '@/components/forms';
import { Field, Panel } from '@/components/primitives';
import { supabaseConfig } from '@/lib/config';
import { signIn } from '@/server/actions';

export const dynamic = 'force-dynamic';
export default async function Login({ searchParams }: { searchParams: Promise<{ auth?: string }> }) {
  const { auth } = await searchParams;
  return <main className="login">
    <Brand />
    <Panel title="Sign in"><div className="panel-body">
      {supabaseConfig() ? <>
        {auth === 'unavailable' && <p role="alert" className="notice error">Could not verify your session. Check Supabase Auth and try again.</p>}
        <ActionForm action={signIn} label="Sign in">
          <Field label="Email" type="email" name="email" autoComplete="username" required maxLength={254} />
          <Field label="Password" type="password" name="password" autoComplete="current-password" required maxLength={1024} />
        </ActionForm>
      </> : <div role="alert" className="notice error"><strong>Supabase setup required.</strong>
        <p>Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in .env.local, then restart FounderOS.</p>
      </div>}
    </div></Panel>
  </main>;
}
