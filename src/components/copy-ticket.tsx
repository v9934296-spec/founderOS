'use client';

import { useState } from 'react';

export function CopyTicket({ content, label = 'Copy Codex ticket', copied = 'Ticket copied.' }: { content: string; label?: string; copied?: string }) {
  const [status, setStatus] = useState('');
  return <div>
    <button type="button" className="secondary" onClick={async () => {
      try {
        await navigator.clipboard.writeText(content);
        setStatus(copied);
      } catch {
        setStatus('Clipboard unavailable. Select the ticket text to copy manually.');
      }
    }}>{label}</button>
    {status && <p role="status">{status}</p>}
  </div>;
}
