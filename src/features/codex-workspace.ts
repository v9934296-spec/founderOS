import { spawnSync } from 'node:child_process';
import { realpathSync, statSync } from 'node:fs';
import { isAbsolute, parse, relative } from 'node:path';

export function gitRead(cwd: string, args: string[], maxBuffer = 800_000, input?: string) {
  const result = spawnSync('git', ['--no-optional-locks', '-C', cwd, ...args], {
    timeout: 8000, maxBuffer, encoding: 'buffer', windowsHide: true,
    input: input === undefined ? undefined : Buffer.from(input),
    env: { ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^GIT_/i.test(name))), NODE_ENV: process.env.NODE_ENV },
  });
  if (result.status !== 0 || !result.stdout) throw Error('Could not read the approved Git checkout.');
  return result.stdout;
}

export function authorizedCheckout(configuredPath: string) {
  if (!isAbsolute(configuredPath)) throw Error('Authorized checkout must be an absolute path.');
  const cwd = realpathSync(configuredPath);
  if (!statSync(cwd).isDirectory() || cwd === parse(cwd).root) throw Error('Authorized checkout is not a directory.');
  const directory = gitRead(cwd, ['rev-parse', '--show-toplevel']).toString('utf8').trim();
  if (relative(cwd, realpathSync(directory)) !== '') throw Error('Authorize the exact Git repository root.');
  return cwd;
}

export function githubOrigin(remote: string) {
  const candidate = remote.trim().match(/^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([\w.-]+\/[\w.-]+?)(?:\.git)?$/i);
  return candidate?.[1].toLowerCase();
}
