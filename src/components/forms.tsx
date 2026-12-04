'use client';

import { useActionState, useRef, type ReactNode } from 'react';

type State = { error?: string; success?: string };
export function ActionForm({ action, label, children, className = '' }: {
  action: (state: State, form: FormData) => Promise<State>;
  label: string; children?: ReactNode; className?: string;
}) {
  const [state, submit, pending] = useActionState(action, {});
  return <form action={submit} className={`action-form ${className}`} aria-busy={pending}>
    {children}
    <button className={className === 'logout' ? 'secondary' : 'primary'} disabled={pending}>{pending ? 'Working…' : label}</button>
    {state.error && <p role="alert" className="notice error">{state.error}</p>}
    {state.success && <p role="status" className="notice success">{state.success}</p>}
  </form>;
}

export function Dialog({ label, title, children }: { label: string; title: string; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  return <>
    <button className="secondary" onClick={() => dialog.current?.showModal()}>{label}</button>
    <dialog ref={dialog} aria-label={title}>
      <div className="panel-head"><h2>{title}</h2>
        <button className="secondary" onClick={() => dialog.current?.close()}>Close</button>
      </div>
      <div className="dialog-body">{children}</div>
    </dialog>
  </>;
}
