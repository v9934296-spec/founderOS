import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runChief, reviewChief } from '../../src/server/chief-actions';

const mock = vi.hoisted(() => ({
  auth: vi.fn(), rpc: vi.fn(), userRpc: vi.fn(), budget: vi.fn(), request: vi.fn(),
}));
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/config', () => ({ supabaseConfig: () => ({ url: 'http://localhost', key: 'public' }) }));
vi.mock('@supabase/supabase-js', () => ({ createClient: () => ({ rpc: mock.rpc }) }));
vi.mock('../../src/server/auth', () => ({ requireOwner: mock.auth }));
vi.mock('../../src/server/chief-of-staff', async importOriginal => ({
  ...await importOriginal<typeof import('../../src/server/chief-of-staff')>(),
  requestReport: mock.request,
}));

const id = 'a10a9191-7512-4ae6-956b-86b051c7c462';
const owner = '570b45b4-f3e2-433c-bd4b-bdad038fb28c';

describe('Chief of Staff action boundaries', () => {
  const prompt = new FormData();
  prompt.set('mode', 'routine');
  prompt.set('prompt', 'Summarize the launch notes.');
  beforeEach(() => {
    vi.resetAllMocks();
    mock.budget.mockResolvedValue({ data: { max_agent_iterations: 1 } });
    mock.auth.mockResolvedValue({ owner, db: {
      from: () => ({ select: () => ({ eq: () => ({ maybeSingle: mock.budget }) }) }),
      rpc: mock.userRpc,
    } });
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('CI', '');
    vi.stubEnv('FOS_ENABLE_OPENAI', 'true');
    vi.stubEnv('OPENAI_API_KEY', 'mock-provider-secret');
    vi.stubEnv('SUPABASE_SECRET_KEY', 'mock-db-secret');
    mock.auth.mockResolvedValue({
      owner,
      db: { rpc: mock.userRpc, from: () => ({
        select: () => ({ eq: () => ({ maybeSingle: mock.budget }) }),
      }) },
    });
    mock.budget.mockResolvedValue({ data: { max_agent_iterations: 1 } });
  });
  afterEach(() => vi.unstubAllEnvs());

  it('stops at founder authorization', async () => {
    mock.auth.mockRejectedValue(new Error('login required'));
    await expect(runChief(id, {}, prompt)).rejects.toThrow('login required');
    expect(mock.rpc).not.toHaveBeenCalled();
    expect(mock.request).not.toHaveBeenCalled();
  });

  it.each(['budget', 'duplicate', 'denied'])('does not dispatch when reservation returns %s', async status => {
    mock.rpc.mockResolvedValue({ data: status });
    expect(await runChief(id, {}, prompt)).toHaveProperty('error');
    expect(mock.request).not.toHaveBeenCalled();
  });

  it('records proposals without executing them or returning credentials', async () => {
    const result = { summary: 'Ready', rationale: 'Launch notes reviewed', recommendations: [],
      proposed_actions: ['Send update'] };
    mock.rpc.mockResolvedValueOnce({ data: 'reserved' }).mockResolvedValueOnce({ data: true });
    mock.request.mockResolvedValue({ result, attempts: 1, latency: 10, charge: 0.0001 });
    expect(await runChief(id, {}, prompt)).toEqual({ success: 'Report ready.' });
    expect(mock.rpc).toHaveBeenNthCalledWith(1, 'reserve_chief_run', expect.objectContaining({
      p_owner: owner, p_run: id, p_attempts: 1,
    }));
    expect(mock.rpc).toHaveBeenNthCalledWith(2, 'finish_chief_run', expect.objectContaining({ p_result: result }));
    expect(mock.rpc).toHaveBeenCalledTimes(2);
    expect(mock.userRpc).not.toHaveBeenCalled();
  });

  it('records explicit human review through the founder session', async () => {
    const decision = new FormData();
    decision.set('decision', 'execute');
    expect(await reviewChief(id, {}, decision)).toHaveProperty('error');
    expect(mock.userRpc).not.toHaveBeenCalled();
    decision.set('decision', 'approved');
    mock.userRpc.mockResolvedValue({ data: true });
    expect(await reviewChief(id, {}, decision)).toEqual({ success: 'Decision recorded.' });
    expect(mock.userRpc).toHaveBeenCalledWith('review_chief_proposal', { p_id: id, p_decision: 'approved' });
    expect(mock.request).not.toHaveBeenCalled();
  });

  it('sanitizes unexpected database failures', async () => {
    mock.rpc.mockRejectedValue(new Error('mock-db-secret'));
    expect(await runChief(id, {}, prompt)).toEqual({ error: 'The Chief of Staff is unavailable.' });
  });
});
