'use client';

export default function WorkspaceError({ reset }: { reset: () => void }) {
  return <section className="notice error">
    <h1>Could not load the workspace</h1>
    <p role="alert">Check the Supabase connection and confirm the database migration has been applied.</p>
    <button className="secondary" onClick={reset}>Try again</button>
  </section>;
}
