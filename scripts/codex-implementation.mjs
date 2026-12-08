import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { gitRead } from '../src/features/codex-workspace.ts';
import { approvedImplementationCommands, implementationPath, implementationProposal, verificationArgs } from '../src/features/execution.ts';
import { containsCredential, evidencePath } from '../src/features/repository-evidence.ts';

const MAX_TREE_BYTES = 8_000_000;
const MAX_TREE_FILES = 800;

function safeTreePath(path) {
  return evidencePath(path) && path.split('/').every(part =>
    /^[\w.-]+$/.test(part) && !part.endsWith('.') &&
    !/^(?:\.git|\.codex|\.agents|\.aws|node_modules)$/i.test(part) &&
    !/^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(part));
}

export function committedSources(workspace, commit, secrets) {
  const excluded = new Set();
  const entries = gitRead(workspace, ['ls-tree', '-r', '-l', '-z', commit]).toString('utf8').split('\0').flatMap(line => {
    const match = /^100(?:644|755) blob ([a-f0-9]{40,64}) +(\d+)\t(.+)$/.exec(line);
    if (match && safeTreePath(match[3])) return [{ hash: match[1], size: Number(match[2]), path: match[3] }];
    const separator = line.indexOf('\t');
    if (separator !== -1) excluded.add(line.slice(separator + 1).toLowerCase());
    return [];
  });
  if (entries.length > MAX_TREE_FILES || entries.reduce((total, file) => total + file.size, 0) > MAX_TREE_BYTES) {
    throw Error('The committed checkout exceeds implementation workspace limits.');
  }
  const data = gitRead(workspace, ['cat-file', '--batch'], MAX_TREE_BYTES + 100_000,
    entries.map(file => file.hash + '\n').join(''));
  const sources = new Map();
  const names = new Set();
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  let offset = 0;
  for (const file of entries) {
    const key = file.path.toLowerCase();
    if (names.has(key)) throw Error('Committed paths collide on a case-insensitive filesystem.');
    names.add(key);
    const header = data.indexOf(10, offset);
    if (header < 0 || data.subarray(offset, header).toString('utf8') !== file.hash + ' blob ' + file.size ||
        data[header + 1 + file.size] !== 10) throw Error('Git returned an invalid object.');
    const bytes = data.subarray(header + 1, header + 1 + file.size);
    offset = header + 2 + file.size;
    let content;
    try { content = decoder.decode(bytes); } catch { /* Exclude binary content. */ }
    if (content === undefined || /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(content) || containsCredential(content, secrets)) {
      excluded.add(key);
    } else {
      sources.set(file.path, content);
    }
  }
  return { sources, excluded };
}

function profile(root, access) {
  return 'permissions.founderos={filesystem={":root"="deny",":minimal"="read",' +
    JSON.stringify(root) + '="' + access + '"},network={enabled=false}}';
}

async function withSandbox(executable, env, cwd, root, access, run) {
  const windows = process.platform === 'win32' ? ['-c', 'windows.sandbox=mxc'] : [];
  const child = spawn(executable, [...windows, '-c', 'default_permissions=founderos',
    '-c', profile(root, access), '-c', 'shell_environment_policy.inherit=none', 'app-server'],
  { env, cwd, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
  const closed = once(child, 'close').catch(() => {});
  const reader = createInterface({ input: child.stdout });
  let nextId = 0;
  let settle;
  reader.on('line', line => {
    if (line.length > 100_000) return;
    try {
      const reply = JSON.parse(line);
      if (reply.id === nextId && (reply.result || reply.error)) settle?.(reply);
      // No requests from a server can grant approvals here.
    } catch { /* Ignore unrecognized output. */ }
  });
  child.stdin.on('error', () => {});
  child.on('error', () => settle?.({ error: true }));
  child.on('close', () => settle?.({ error: true }));
  const call = (method, params, timeout) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('Codex sandbox request timed out.')), timeout);
    settle = reply => {
      clearTimeout(timer);
      if (reply.error) reject(Error('Codex sandbox rejected the operation.'));
      else resolve(reply.result);
    };
    child.stdin.write(JSON.stringify({ id: ++nextId, method, params }) + '\n');
  });
  try {
    await call('initialize', { clientInfo: { name: 'founderos', version: '0.1.0' },
      capabilities: { experimentalApi: true } }, 10_000);
    child.stdin.write('{"method":"initialized"}\n');
    return await run(argv => call('command/exec', {
      command: [process.execPath, ...argv], cwd: root, permissionProfile: 'founderos',
      timeoutMs: 60_000, outputBytesCap: 5800,
      env: { NODE_OPTIONS: null, NODE_PATH: null,
        ...(process.platform === 'win32' ? { SYSTEMROOT: process.env.SystemRoot } : {}) },
    }, 65_000));
  } finally {
    child.kill();
    reader.close();
    await closed;
  }
}

const canaryScript = [
  'const fs = require("node:fs");',
  'const [outside, inside, access] = process.argv.slice(1);',
  'const denied = action => { try { action(); return false; } catch (error) { return ["EACCES", "EPERM", "ENOENT"].includes(error.code); } };',
  'if (!denied(() => fs.readFileSync(outside)) || !denied(() => fs.writeFileSync(outside, "changed"))) process.exit(2);',
  'if (fs.readFileSync(inside, "utf8") !== "canary") process.exit(3);',
  'if (access === "write") fs.writeFileSync(inside, "checked");',
  'else if (!denied(() => fs.writeFileSync(inside, "changed"))) process.exit(4);',
  'const socket = require("node:net").connect(Number(process.argv[4]), "127.0.0.1");',
  'socket.once("connect", () => process.exit(5));',
  'socket.once("error", () => process.exit(0));',
  'socket.setTimeout(1200, () => { socket.destroy(); process.exit(0); });',
].join('\n');

async function confirmBoundary(exec, scratch, root, access) {
  const outside = join(scratch, 'outside-canary');
  const inside = join(root, '.founderos-canary');
  await writeFile(outside, 'canary', { flag: 'wx' }).catch(error => { if (error.code !== 'EEXIST') throw error; });
  await writeFile(inside, 'canary');
  const listener = createServer(socket => socket.destroy());
  await new Promise((resolve, reject) => {
    listener.once('error', reject);
    listener.listen(0, '127.0.0.1', resolve);
  });
  let reply;
  try {
    reply = await exec(['-e', canaryScript, outside, inside, access, String(listener.address().port)]);
  } finally {
    listener.close();
  }
  if (reply.exitCode !== 0 || await readFile(outside, 'utf8') !== 'canary' ||
      await readFile(inside, 'utf8') !== (access === 'write' ? 'checked' : 'canary')) {
    throw Error('Codex sandbox did not enforce the ' + access + ' boundary (probe exit ' + Number(reply.exitCode) + ').');
  }
}

export async function preflightImplementation(executable, env, scratch) {
  const root = join(scratch, 'preflight');
  await mkdir(root);
  for (const access of ['write', 'read']) {
    await withSandbox(executable, env, scratch, root, access, exec => confirmBoundary(exec, scratch, root, access));
  }
}

const replaceFile = 'require("node:fs").writeFileSync(process.argv[1], Buffer.from(process.argv[2], "base64"));';

export async function implementProposal({ executable, env, scratch, tree, proposal, commands, visible, secrets }) {
  const parsed = implementationProposal.parse(proposal);
  const seen = new Set();
  const tracked = new Map([...tree.sources.keys()].map(path => [path.toLowerCase(), path]));
  const edits = parsed.changes.filter(change => {
    const key = change.path.toLowerCase();
    if (seen.has(key) || !implementationPath(change.path) || tree.excluded.has(key) ||
        tracked.has(key) && (tracked.get(key) !== change.path || !visible.has(change.path)) ||
        containsCredential(change.content, secrets) || /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(change.content)) {
      throw Error('Codex proposed an unauthorized file or content change.');
    }
    seen.add(key);
    return change.content !== tree.sources.get(change.path);
  });
  if (!edits.length || !approvedImplementationCommands(commands)) throw Error('Proposed changes or commands are unavailable.');
  const root = join(scratch, 'after');
  const before = join(scratch, 'before');
  async function materialize(base, path, content) {
    const destination = join(base, path);
    await mkdir(dirname(destination), { recursive: true });
    if (content !== undefined) await writeFile(destination, content, { flag: 'wx' });
  }
  await mkdir(root);
  await mkdir(before);
  for (const [file, content] of tree.sources) await materialize(root, file, content);
  for (const { path } of edits) await materialize(before, path, tree.sources.get(path));
  await withSandbox(executable, env, scratch, root, 'write', async execute => {
    await confirmBoundary(execute, scratch, root, 'write');
    for (const edit of edits) {
      await materialize(root, edit.path, undefined);
      const applied = await execute(['-e', replaceFile, './' + edit.path, Buffer.from(edit.content).toString('base64')]);
      if (applied.exitCode !== 0 || await readFile(join(root, edit.path), 'utf8') !== edit.content) {
        throw Error('The isolated checkout did not receive the proposed change.');
      }
    }
  });
  let diff = '';
  for (const edit of edits) {
    const args = ['--no-pager', 'diff', '--no-index', '--no-ext-diff', '--no-textconv', '--no-prefix', '--',
      tree.sources.has(edit.path) ? 'before/' + edit.path : process.platform === 'win32' ? 'NUL' : '/dev/null',
      'after/' + edit.path];
    const comparison = spawnSync('git', args, { cwd: scratch, env, timeout: 5000, windowsHide: true, encoding: 'utf8', maxBuffer: 105_000 });
    if (comparison.status !== 1 || !comparison.stdout || containsCredential(comparison.stdout, secrets)) throw Error('The observed diff was rejected.');
    diff += comparison.stdout;
  }
  if (diff.length > 100_000) throw Error('The observed diff exceeds the journal limit.');
  const results = [];
  await withSandbox(executable, env, scratch, root, 'read', async execute => {
    await confirmBoundary(execute, scratch, root, 'read');
    for (const command of commands) {
      const args = verificationArgs(command);
      if (!tree.sources.has(args[1].slice(2)) && !edits.some(item => './' + item.path === args[1])) {
        results.push({ command, exitCode: null, output: 'Verification file is absent from the isolated checkout.' });
        continue;
      }
      try {
        // MXC denies stat calls on drive ancestors outside the permitted checkout.
        const result = await execute(['--preserve-symlinks', '--preserve-symlinks-main', ...args]);
        const output = (String(result.stdout ?? '') + String(result.stderr ?? '')).trim().slice(0, 6000);
        results.push({ command, exitCode: Number.isInteger(result.exitCode) ? result.exitCode : null,
          output: containsCredential(output, secrets) ? '[Output withheld because it may contain credentials.]' : output });
      } catch {
        results.push({ command, exitCode: null, output: 'Codex sandbox rejected or timed out running the command.' });
      }
    }
  });
  return { summary: parsed.summary, nextAction: parsed.nextAction,
    files: edits.map(edit => edit.path), diff, commands: results };
}
