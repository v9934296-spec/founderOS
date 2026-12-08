'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LayoutDashboard, FolderKanban, Bot, ListTodo, ShieldCheck, Activity, Settings, Plug } from 'lucide-react';

const links = [
  ['Overview', LayoutDashboard], ['Projects', FolderKanban], ['Agents', Bot],
  ['Tasks', ListTodo], ['Approvals', ShieldCheck], ['Activity', Activity], ['Integrations', Plug], ['Settings', Settings],
] as const;

export function Navigation() {
  const path = usePathname();
  return <nav aria-label="Workspace">{links.map(([label, Icon]) => {
    const href = `/${label.toLowerCase()}`;
    return <Link key={href} href={href} aria-current={path === href ? 'page' : undefined}>
      <Icon size={16} aria-hidden="true" />{label}
    </Link>;
  })}</nav>;
}
