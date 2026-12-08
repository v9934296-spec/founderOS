import { describe, expect, it, vi } from 'vitest';
import { chiefSettings, modes, plan, requestReport } from '../../src/server/chief-of-staff';

vi.mock('server-only', () => ({}));

const env = { OPENAI_API_KEY: 'fake-test-credential', FOS_ENABLE_OPENAI: 'true' };
const config = chiefSettings(env)!;
const request = plan({ mode: 'routine', prompt: 'Summarize the quarter.' }, config)!;
const valid = { summary: 'Quarter reviewed', rationale: 'Based on submitted context', recommendations: [], proposed_actions: ['Contact a vendor'] };
function reply(value: unknown, status = 'completed') {
  return Response.json({
    status, usage: { input_tokens: 100, output_tokens: 40 },
    output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(value) }] }],
  });
}

describe('Chief of Staff Responses transport', () => {
  it.each(modes)('routes %s without calling a model to classify the request', mode => {
    const planned = plan({ mode, prompt: 'Request' }, config);
    const expensive = ['strategy', 'complex-analysis', 'executive-recommendation'].includes(mode);
    expect(planned?.model).toBe(expensive ? 'gpt-6.2-sol' : 'gpt-6-luna');
  });

  it('fails closed in CI, tests and disabled mode, or with unpriced overrides', () => {
    expect(chiefSettings({ ...env, CI: 'true' })).toBeNull();
    expect(chiefSettings({ ...env, NODE_ENV: 'test' })).toBeNull();
    expect(chiefSettings({ ...env, FOS_ENABLE_OPENAI: 'false' })).toBeNull();
    expect(chiefSettings({ ...env, OPENAI_API_KEY: '' })).toBeNull();
    expect(chiefSettings({ ...env, OPENAI_DEFAULT_MODEL: 'custom' })).toBeNull();
    expect(chiefSettings({ ...env, OPENAI_DEFAULT_MODEL: 'custom', FOS_ROUTINE_INPUT_RATE: '1',
      FOS_ROUTINE_OUTPUT_RATE: '2' })?.routine).toBe('custom');
  });

  it('rejects oversized input and estimates conservatively before dispatch', () => {
    expect(plan({ mode: 'routine', prompt: 'x'.repeat(6000) }, { ...config, input: 1024 })).toBeNull();
    expect(request.reserved).toBeGreaterThan(request.cost(100, 40));
  });

  it('validates output and keeps credentials out of input and returned telemetry', async () => {
    const mock = vi.fn<typeof fetch>().mockResolvedValue(reply(valid));
    const outcome = await requestReport(request, config, mock);
    expect(outcome.result).toEqual(valid);
    expect(outcome.usage).toEqual({ input_tokens: 100, output_tokens: 40 });
    expect(outcome.charge).toBe(0.00003);
    expect(outcome.latency).toBeGreaterThanOrEqual(0);
    expect(mock).toHaveBeenCalledTimes(1);
    const [url, options] = mock.mock.calls[0];
    expect(url).toBe('https://api.openai.com/v1/responses');
    expect(options?.headers).toMatchObject({ authorization: 'Bearer fake-test-credential' });
    expect(options?.redirect).toBe('error');
    expect(JSON.parse(String(options?.body))).toMatchObject({
      tools: [], store: false, max_output_tokens: config.output, text: { format: { strict: true } },
    });
    expect(String(options?.body)).not.toContain(env.OPENAI_API_KEY);
    expect(JSON.stringify(outcome)).not.toContain(env.OPENAI_API_KEY);
  });

  it.each([
    { ...valid, recommendations: 'invalid' }, { ...valid, injected_tool: 'external' },
    { ...valid, proposed_actions: Array(6).fill('action') }, { ...valid, rationale: '' },
  ])('rejects invalid structured output while recording usage', async value => {
    const outcome = await requestReport(request, config, vi.fn<typeof fetch>().mockResolvedValue(reply(value)));
    expect(outcome.result).toBeUndefined();
    expect(outcome.usage?.output_tokens).toBe(40);
  });

  it.each([
    ['routine', 0.00045],
    ['strategy', 0.009],
  ] as const)('prices 2,000 input and 500 output tokens for %s at Standard rates', async (mode, expected) => {
    const planned = plan({ mode, prompt: 'Review the launch. '.repeat(100) }, config)!;
    const raw = await reply(valid).json();
    raw.usage = { input_tokens: 2000, output_tokens: 500 };
    const transport = vi.fn<typeof fetch>().mockResolvedValue(Response.json(raw));
    expect(planned.cost(2000, 500)).toBe(expected);
    expect(planned.reserved).toBe(planned.cost(planned.inputBound, config.output));
    expect(await requestReport(planned, config, transport)).toMatchObject({ charge: expected, result: valid });
  });

  it('reads the completed final answer without treating reasoning or commentary as report text', async () => {
    const json = JSON.stringify(valid);
    const response = Response.json({ status: 'completed', usage: { input_tokens: 138, output_tokens: 74 }, output: [
      { type: 'reasoning', content: null },
      { type: 'message', role: 'assistant', phase: 'commentary', content: [{ type: 'output_text', text: 'Preparing a report' }] },
      { type: 'message', role: 'assistant', status: 'completed', phase: 'final_answer', content: [
        { type: 'output_text', text: json.slice(0, 20) }, { type: 'output_text', text: json.slice(20) },
      ] },
    ] });
    const outcome = await requestReport(request, config, vi.fn<typeof fetch>().mockResolvedValue(response));
    expect(outcome).toMatchObject({ result: valid, charge: 0.000051 });
  });

  it('rejects malformed JSON and preserves the reservation when usage is unknown', async () => {
    const mock = vi.fn<typeof fetch>().mockResolvedValue(new Response('credential-like error text'));
    const outcome = await requestReport(request, config, mock);
    expect(outcome.result).toBeUndefined();
    expect(outcome.charge).toBe(request.reserved);
    expect(outcome.error).not.toContain('credential-like');
  });

  it.each(['insufficient_quota', 'project_spend_limit_exceeded'])('records %s without retrying a billing 429', async code => {
    const mock = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ error: { code, message: 'provider detail' } }, {
      status: 429, headers: { 'x-request-id': 'req_abcdef0123456789' },
    }));
    const outcome = await requestReport(request, { ...config, retries: 2 }, mock);
    expect(outcome).toMatchObject({ attempts: 1, charge: 0 });
    expect(outcome.error).toContain(code);
    expect(outcome.error).toContain('req_abcdef0123456789');
    expect(outcome.error).not.toContain('provider detail');
    expect(mock).toHaveBeenCalledTimes(1);
  });

  it('times out without repeating an ambiguous request', async () => {
    const mock = vi.fn<typeof fetch>((_, options) => new Promise((_resolve, reject) => {
      options?.signal?.addEventListener('abort', () => reject(options.signal?.reason), { once: true });
    }));
    const outcome = await requestReport(request, { ...config, timeout: 100 }, mock);
    expect(outcome.error).toMatch(/timed out/);
    expect(outcome.charge).toBe(request.reserved);
    expect(mock).toHaveBeenCalledTimes(1);
  });

  it('stops at a rejected credential without retrying or charging estimated usage', async () => {
    const transport = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 401 }));
    expect(await requestReport(request, { ...config, retries: 2 }, transport)).toMatchObject({
      attempts: 1, charge: 0, error: 'OpenAI rejected the server credential.',
    });
    expect(transport).toHaveBeenCalledOnce();
  });

  it('does not retry a rate limit that exceeds the bounded wait', async () => {
    const transport = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, {
      status: 429, headers: { 'retry-after': '30' },
    }));
    expect(await requestReport(request, { ...config, retries: 2 }, transport)).toMatchObject({ attempts: 1, charge: 0 });
    expect(transport).toHaveBeenCalledOnce();
  });

  it('backs off exponentially and caps retries on explicit rate limits', async () => {
    vi.useFakeTimers();
    try {
      const mock = vi.fn<typeof fetch>().mockImplementation(async () => new Response(null, { status: 429 }));
      const pending = requestReport(request, { ...config, retries: 2 }, mock);
      await vi.advanceTimersByTimeAsync(249);
      expect(mock).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(mock).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(500);
      expect(await pending).toMatchObject({ attempts: 3, charge: 0, result: undefined });
    } finally {
      vi.useRealTimers();
    }
  });
});
