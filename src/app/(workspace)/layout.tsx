import type { ReactNode } from 'react';
import { Brand } from '@/components/brand';
import { Navigation } from '@/components/navigation';
import { ActionForm } from '@/components/forms';
import { requireOwner } from '@/server/auth';
import { signOut } from '@/server/actions';

export default async function WorkspaceLayout({ children }: { children: ReactNode }) {
  const { email } = await requireOwner();
  return <div className="shell">
    <a className="skip" href="#workspace">Skip to content</a>
    <aside><Brand /><Navigation /></aside>
    <div className="workspace">
      <header><span>{email ?? 'Founder account'}</span><ActionForm action={signOut} label="Sign out" className="logout" /></header>
      <main id="workspace" tabIndex={-1}>{children}</main>
    </div>
  </div>;
}
