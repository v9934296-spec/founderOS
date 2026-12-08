const credentialPath = /(?:^|[/._-])(?:env|environment|secrets?|credentials?|passwords?|tokens?|private[-_]?keys?|id_(?:rsa|ed25519|ecdsa)|certificates?|vault)(?:[./_-]|$)|(?:\.envrc|\.npmrc|\.pypirc|\.netrc|\.pem|\.key|\.p12|\.pfx|\.jks|\.kdbx)$/i;
const credentialContent = /-----BEGIN [^\n]*(?:PRIVATE KEY|CERTIFICATE)-----|\b(?:gh[pousr]_[a-z0-9]{20,}|github_pat_[a-z0-9_]{20,}|sb_secret_[a-z0-9_-]{12,}|sk-(?:proj-)?[a-z0-9_-]{16,}|AKIA[A-Z0-9]{16}|xox[baprs]-[a-z0-9-]{12,})\b|(?:password|secret|token|api[_-]?key)\s*[:=]\s*['"][^'"\r\n]{12,}['"]/i;
export function evidencePath(path: string) {
  return path.length < 240 && path.split('/').every(part => part && part !== '.' && part !== '..')
    && !path.includes('\\') && !/[\x00-\x1f]/.test(path) && !credentialPath.test(path);
}

export function evidenceExcerpt(bytes: Buffer, secrets: readonly (string | undefined)[] = []) {
  if (bytes.length > 24_000) return null;
  let content: string;
  try { content = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return null; }
  if (/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(content) || credentialContent.test(content)
    || secrets.some(secret => secret && content.includes(secret))) return null;
  const lines = content.split(/\r?\n/).slice(0, 90);
  while (lines.join('\n').length > 2000) lines.pop();
  return lines.join('\n').trim() ? { content: lines.join('\n'), lines: lines.length } : null;
}


export function containsCredential(content: string, secrets: readonly (string | undefined)[] = []) {
  return credentialContent.test(content) || secrets.some(secret => secret && content.includes(secret));
}
