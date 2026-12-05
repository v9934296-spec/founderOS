import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';

const url = process.env.FOS_TEST_SUPABASE_URL;
const key = process.env.FOS_TEST_SUPABASE_PUBLISHABLE_KEY;
const adminKey = process.env.FOS_TEST_SUPABASE_ADMIN_KEY;
const options = { auth: { persistSession: false, autoRefreshToken: false } };

test.describe('disposable Supabase integration', () => {
  test.skip(!url || !key || !adminKey, 'Requires the URL and keys for disposable local Supabase.');
  const users: { id: string; email: string; password: string }[] = [];
  const admin = () => createClient(url!, adminKey!, options);
  test.beforeAll(async () => {
    for (let index = 0; index < 2; index++) {
      const email = 'founderos-' + randomUUID() + '@example.com';
      const password = randomUUID();
      const { data, error } = await admin().auth.admin.createUser({ email, password, email_confirm: true });
      if (error || !data.user) throw new Error('Could not provision a local test user: ' + error?.message);
      users.push({ id: data.user.id, email, password });
      if (index === 0) {
        const assignment = await admin().from('workspace_founder').insert({ user_id: data.user.id });
        expect(assignment.error).toBeNull();
      }
    }
  });
  test.afterAll(async () => {
    for (const user of users) expect((await admin().auth.admin.deleteUser(user.id)).error).toBeNull();
  });

  async function login(page: Page) {
    await page.goto('/login');
    await page.getByLabel('Email').fill(users[0].email);
    await page.getByLabel('Password').fill(users[0].password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/overview$/);
  }

  test('configured server protects routes and denies registration', async ({ page }) => {
    await page.goto('/projects');
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
    const { error } = await createClient(url!, key!, options).auth.signUp({
      email: 'blocked-' + randomUUID() + '@example.com', password: randomUUID(),
    });
    expect(error?.code).toBe('signup_disabled');
    const client = createClient(url!, key!, options);
    expect((await client.auth.signInAnonymously()).error?.code).toBe('anonymous_provider_disabled');
    expect((await client.from('projects').insert({ owner_id: users[0].id, name: 'Denied' })).error?.code).toBe('42501');
    for (const [email, password, message] of [
      [users[0].email, randomUUID(), 'Sign-in failed'],
      [users[1].email, users[1].password, 'Workspace access denied'],
    ]) {
      await page.getByLabel('Email').fill(email);
      await page.getByLabel('Password').fill(password);
      await page.getByRole('button', { name: 'Sign in' }).click();
      await expect(page.getByRole('main').getByRole('alert')).toContainText(message);
      await page.goto('/settings');
      await expect(page).toHaveURL(/\/login$/);
    }
  });

  test('owner manages projects, tasks, budget, activity and logout', async ({ page }) => {
    await login(page);
    await page.getByRole('link', { name: 'Projects', exact: true }).click();
    await page.getByRole('button', { name: 'New project' }).click();
    await page.getByLabel('Name', { exact: true }).fill('PuzzleFlow');
    await page.getByRole('button', { name: 'Create project' }).click();
    await expect(page.getByRole('status')).toHaveText('Project created.');
    await page.keyboard.press('Escape');
    await expect(page.getByText('Not connected', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Edit' }).click();
    await page.getByRole('dialog').getByLabel('Name', { exact: true }).fill('PuzzleFlow Lab');
    await page.getByRole('dialog').locator('select[name="status"]').selectOption('active');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByRole('status')).toHaveText('Project updated.');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Edit' })).toBeFocused();
    await page.locator('form.filter select[name="status"]').selectOption('paused');
    await page.getByRole('button', { name: 'Filter projects' }).click();
    await expect(page.getByText('No projects match this status.')).toBeVisible();

    await page.getByRole('link', { name: 'Tasks', exact: true }).click();
    await page.getByRole('button', { name: 'New task' }).click();
    await page.getByLabel('Title', { exact: true }).fill('Verify release');
    await page.getByRole('dialog').locator('select[name="project_id"]').selectOption({ label: 'PuzzleFlow Lab' });
    await page.getByRole('button', { name: 'Create task' }).click();
    await expect(page.getByRole('status')).toHaveText('Task created.');
    await page.keyboard.press('Escape');
    for (const status of ['in_progress', 'done']) {
      await page.getByLabel('Status for Verify release').selectOption(status);
      await page.getByRole('button', { name: 'Update status' }).click();
      await expect(page.getByRole('status')).toHaveText('Status updated.');
      await page.reload();
      await expect(page.getByLabel('Status for Verify release')).toHaveValue(status);
    }

    await page.getByRole('link', { name: 'Settings', exact: true }).click();
    await page.getByLabel('Monthly limit (USD cents)').fill('3000');
    await page.getByLabel('Per-run limit (USD cents)').fill('300');
    await page.getByLabel('Maximum agent iterations').fill('5');
    await page.getByRole('button', { name: 'Save budget' }).click();
    await expect(page.getByRole('status')).toHaveText('Budget saved.');
    await page.reload();
    await expect(page.getByLabel('Monthly limit (USD cents)')).toHaveValue('3000');
    await page.getByLabel('Maximum agent iterations').fill('6');
    await page.getByRole('button', { name: 'Save budget' }).click();
    await expect(page.getByRole('status')).toHaveText('Budget saved.');
    await page.getByRole('link', { name: 'Activity', exact: true }).click();
    await expect(page.getByRole('table')).toContainText('Verify release · done');
    await expect(page.getByRole('table')).toContainText('project updated');
    const cookies = await page.context().cookies();
    expect(cookies.some(cookie => cookie.httpOnly && cookie.name.includes('auth-token'))).toBe(true);
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.context().addCookies(cookies);
    await page.goto('/settings');
    await expect(page).toHaveURL(/\/login$/);
  });

  test('workspace adapts at mobile, intermediate and desktop widths', async ({ page }, info) => {
    await login(page);
    await page.getByRole('link', { name: 'Agents', exact: true }).click();
    await expect(page.getByText(/No runs recorded/)).toBeVisible();
    await page.getByRole('link', { name: 'Overview', exact: true }).click();
    for (const width of [375, 768, 1280, 1440]) {
      await page.setViewportSize({ width, height: 812 });
      await expect(page.getByRole('link', { name: 'Overview', exact: true })).toHaveAttribute('aria-current', 'page');
      await expect(page.getByRole('heading', { name: 'Project portfolio' })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await page.screenshot({ path: info.outputPath('overview-' + width + '.png'), fullPage: true });
      await page.getByRole('link', { name: 'Projects', exact: true }).click();
      const trigger = page.getByRole('button', { name: 'New project' });
      await trigger.focus();
      await page.keyboard.press('Enter');
      await expect(page.getByRole('dialog')).toBeVisible();
      await page.keyboard.press('Tab');
      await expect(page.getByRole('dialog').getByLabel('Name', { exact: true })).toBeFocused();
      await page.screenshot({ path: info.outputPath('form-' + width + '.png'), fullPage: true });
      await page.keyboard.press('Escape');
      await expect(trigger).toBeFocused();
      await page.getByRole('link', { name: 'Overview', exact: true }).click();
    }
  });

  test('database isolates owners and rejects cross-owner relationships', async () => {
    const owner = createClient(url!, key!, options);
    const other = createClient(url!, key!, options);
    const [first, second] = users;
    expect((await owner.auth.signInWithPassword({ email: first.email, password: first.password })).error).toBeNull();
    expect((await other.auth.signInWithPassword({ email: second.email, password: second.password })).error).toBeNull();
    const { data: project, error } = await owner.from('projects').insert({ owner_id: first.id, name: 'Isolation test' }).select('id').single();
    expect(error).toBeNull();
    const id = project!.id;
    expect((await other.from('projects').select('id').eq('id', id)).data).toEqual([]);
    expect((await other.from('projects').update({ name: 'Denied' }).eq('id', id).select('id')).data).toEqual([]);
    expect((await other.from('projects').insert({ owner_id: first.id, name: 'Denied' })).error?.code).toBe('42501');
    expect((await other.from('projects').insert({ owner_id: second.id, name: 'Denied' })).error?.code).toBe('42501');
    const foreign = await admin().from('projects').insert({ owner_id: second.id, name: 'Other owner' }).select('id').single();
    expect(foreign.error).toBeNull();
    expect((await owner.from('projects').select('id').eq('id', foreign.data!.id)).data).toEqual([]);
    expect((await owner.from('tasks').insert({ owner_id: first.id, title: 'Denied', project_id: foreign.data!.id })).error?.code).toBe('23503');
    expect((await owner.from('activity_logs').insert({ owner_id: first.id, event_type: 'fabricated' })).error?.code).toBe('42501');
    expect((await other.from('activity_logs').select('id').eq('project_id', id)).data).toEqual([]);
  });

  test('Chief of Staff ledger accepts service writes and founder review with OpenAI disabled', async ({ page }) => {
    const client = createClient(url!, key!, options);
    const founder = users[0];
    expect((await client.auth.signInWithPassword({ email: founder.email, password: founder.password })).error).toBeNull();
    expect((await client.from('budget_settings').upsert({
      owner_id: founder.id, monthly_limit_cents: 1, per_run_limit_cents: 1, max_agent_iterations: 1,
    })).error).toBeNull();

    const id = randomUUID();
    const args = { p_owner: founder.id, p_run: id, p_model: 'gpt-6.2-sol', p_cost: 0.009, p_attempts: 1 };
    expect((await client.rpc('reserve_chief_run', args)).error?.code).toBe('42501');
    const ledger = admin();
    expect(await ledger.rpc('reserve_chief_run', args)).toMatchObject({ data: 'reserved', error: null });
    expect(await ledger.rpc('reserve_chief_run', args)).toMatchObject({ data: 'duplicate', error: null });
    expect(await ledger.rpc('finish_chief_run', {
      p_owner: founder.id, p_run: id, p_cost: 0.009, p_attempts: 1, p_input: 2000, p_output: 500,
      p_latency: 10, p_error: null,
      p_result: { summary: 'Mock review', rationale: 'Fixture only', recommendations: [],
        proposed_actions: ['Review the release note'] },
    })).toMatchObject({ data: true, error: null });

    await login(page);
    await page.goto('/agents');
    await expect(page.getByText('Agent requests are disabled.')).toBeVisible();
    await expect(page.getByRole('table')).toContainText('USD 0.009000 estimated');
    await expect(page.getByRole('table')).toContainText('Mock review');
    await page.goto('/approvals');
    const proposal = page.getByRole('row').filter({ hasText: 'Review the release note' });
    await proposal.getByLabel('Decision').selectOption('approved');
    await proposal.getByRole('button', { name: 'Record decision' }).click();
    await expect(proposal).toContainText('approved');
  });

  test('expired access tokens are rejected and an active browser session refreshes', async ({ page }) => {
    const client = createClient(url!, key!, options);
    const { email, password } = users[0];
    await login(page);
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    expect(error).toBeNull();
    const session = data.session!;
    const accessStatus = async () => (await fetch(url + '/rest/v1/rpc/has_workspace_access', {
      method: 'POST', headers: { apikey: key!, Authorization: 'Bearer ' + session.access_token },
    })).status;
    expect(await accessStatus()).toBe(200);
    const waitMs = Math.max(0, session.expires_at! * 1000 - Date.now());
    test.setTimeout(waitMs + 100_000);
    await new Promise(resolve => setTimeout(resolve, waitMs + 1100));
    await expect.poll(accessStatus, { timeout: 60_000, intervals: [1000] }).toBe(401);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Overview', exact: true })).toBeVisible();
    const refreshed = await client.auth.refreshSession({ refresh_token: session.refresh_token });
    expect(refreshed.error).toBeNull();
    expect(refreshed.data.session!.access_token === session.access_token).toBe(false);
    const rotated = refreshed.data.session!.refresh_token;
    expect((await client.auth.signOut({ scope: 'local' })).error).toBeNull();
    expect((await client.auth.refreshSession({ refresh_token: rotated })).error).toBeTruthy();
  });
});
