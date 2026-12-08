import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { expect, test } from '@playwright/test';

const url = process.env.FOS_TEST_SUPABASE_URL;
const key = process.env.FOS_TEST_SUPABASE_ADMIN_KEY;
test.skip(!url || !key, 'Requires disposable local Supabase.');
test('founder saves project evidence, reviews a scorecard, and tracks a Codex outcome', async ({ page, context }) => {
  const admin = createClient(url!, key!, { auth: { persistSession: false, autoRefreshToken: false } });
  const email = 'founderos-' + randomUUID() + '@example.com';
  const password = randomUUID();
  const auth = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  expect(auth.error).toBeNull();
  const owner = auth.data.user!.id;
  try {
    expect((await admin.from('workspace_founder').insert({ user_id: owner })).error).toBeNull();
    await page.goto('/login');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/overview$/);
    await page.goto('/projects');
    await page.getByRole('button', { name: 'New project' }).click();
    await page.getByRole('dialog').getByLabel('Name', { exact: true }).fill('Engineering workflow fixture');
    await page.getByRole('button', { name: 'Create project' }).click();
    await expect(page.getByRole('status')).toHaveText('Project created.');
    await page.keyboard.press('Escape');
    await page.getByRole('link', { name: 'Engineering workflow fixture' }).click();

    if (process.env.FOS_TEST_REAL_GITHUB === 'true') {
      await test.step('link and synchronize real public repository evidence', async () => {
        await page.getByText('Link a repository', { exact: true }).click();
        await page.getByLabel('GitHub owner/repository').fill('octocat/Hello-World');
        await page.getByLabel('Branch', { exact: true }).fill('master');
        await page.getByRole('button', { name: 'Save repository link' }).click();
        await expect(page.getByText('octocat/Hello-World · master', { exact: true })).toBeVisible();
        await page.getByRole('button', { name: 'Synchronize repository' }).click();
        await expect(page.getByText(/Last successful synchronization/)).toBeVisible({ timeout: 25000 });
        await expect(page.locator('summary').filter({ hasText: /README.*provider-retrieved/ })).toBeVisible();
        await page.getByRole('button', { name: 'Disconnect repository' }).click();
        await expect(page.getByText('No GitHub repository linked.', { exact: true })).toBeVisible();
      });
    }

    await page.getByText('Edit project context', { exact: true }).click();
    await page.getByLabel('Objectives').fill('Verify release recovery.');
    await page.getByLabel('Technical architecture').fill('Single Node.js service.');
    await page.getByLabel('Implementation status').fill('Boot path is implemented.');
    await page.getByLabel('Blockers').fill('Recovery test is pending.');
    await page.getByRole('button', { name: 'Save context' }).click();
    await expect(page.getByText('Saved to project history.')).toBeVisible();
    await page.getByText('Add repository or verification evidence', { exact: true }).click();
    await page.getByLabel('Reference', { exact: true }).fill('abc123 tests/startup.ts:10');
    await page.getByLabel('Evidence excerpt').fill('The boot scenario passed in the supplied test artifact.');
    await page.getByLabel('Provenance').selectOption('founder-verified');
    await page.getByRole('button', { name: 'Save evidence' }).click();
    await page.getByText('abc123 tests/startup.ts:10 · founder-verified', { exact: true }).click();
    const evidenceId = await page.locator('summary').filter({ hasText: 'abc123 tests/startup.ts:10 · founder-verified' }).locator('..').locator('code').innerText();
    const assessment = {
      role: 'CTO', summary: 'Boot working, recovery unverified.',
      ratings: [{ area: 'architecture', weight: 20, state: 'verified', rating: 8, confidence: 'medium',
        evidence: [evidenceId], rationale: 'Boot path observed.' }, ...Object.entries({
        security: 20, 'code quality': 15, performance: 10, reliability: 15, 'test coverage': 15, 'product readiness': 5,
      }).map(([area, weight]) => ({ area, weight, state: 'unknown', rating: null, confidence: 'low', evidence: [], rationale: 'Evidence unavailable.' }))],
      findings: [{ title: 'Verify release recovery', priority: 'P1', evidence: [], confidence: 'low',
        remediation: 'Add recovery test', verification: 'Recovery test passes' }],
      competitors: [], verdict: 'NO-GO', nextAction: 'Test recovery.', components: ['priority matrix', 'verification'],
    };
    await page.getByText('Import an assessment', { exact: true }).click();
    const form = page.getByLabel('Assessment JSON');
    await form.fill(JSON.stringify(assessment));
    await page.getByRole('button', { name: 'Save assessment' }).click();
    await expect(page.getByText('8.00 / 10', { exact: true }).first()).toBeVisible();
    await page.getByText('P1 · Verify release recovery', { exact: true }).click();
    const implementationEnabled = process.env.FOS_CODEX_IMPLEMENTATION === 'true';
    const command = implementationEnabled ? 'node --test recovery.test.cjs' : 'npm test';
    await page.getByLabel('Verification commands, one per line').fill(command);
    await page.getByRole('button', { name: 'Save Codex ticket' }).click();
    await expect(page.locator('summary').filter({ hasText: 'P1 · Verify release recovery' })).toHaveCount(2);
    await page.locator('summary').filter({ hasText: 'P1 · Verify release recovery' }).last().click();
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.getByRole('button', { name: 'Copy Codex ticket' }).click();
    await expect(page.getByText('Ticket copied.')).toBeVisible();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain('## Acceptance criteria');
    await page.getByLabel('Codex completion report').fill('Test was added. Recovery still needs verification.');
    await page.getByRole('button', { name: 'Save completion report' }).click();
    await expect(page.getByRole('heading', { name: /Self-reported completion/ })).toBeVisible();
    await page.getByRole('button', { name: 'Create follow-up task' }).click();
    await expect(page.getByText('Follow-up task created.')).toBeVisible();
    await page.getByText('Record an engineering decision', { exact: true }).click();
    await page.getByLabel('Decision and rationale').fill('Hold release until recovery evidence is checked.');
    await page.getByRole('button', { name: 'Save decision' }).click();
    await expect(page.getByText('Hold release until recovery evidence is checked.')).toBeVisible();

    if (!(await form.isVisible())) await page.getByText('Import an assessment', { exact: true }).click();
    await form.fill(JSON.stringify({ ...assessment, summary: 'Assessment after completion report',
      ratings: [{ ...assessment.ratings[0], rating: 9 }, ...assessment.ratings.slice(1)] }));
    await page.getByRole('button', { name: 'Save assessment' }).click();
    const comparison = page.getByRole('table', { name: 'Rating comparison' });
    await expect(comparison).toContainText('8.00 / 10');
    await expect(comparison).toContainText('9.00 / 10');
    await page.reload();
    await expect(page.getByText('Hold release until recovery evidence is checked.')).toBeVisible();
    await expect(page.getByText('Verify: Recovery test passes', { exact: false })).toBeVisible();
    if (implementationEnabled) {
      const ticket = page.locator('summary').filter({ hasText: 'P1 · Verify release recovery' }).last();
      const approval = page.getByRole('button', { name: 'Approve and queue implementation' });
      if (!(await approval.isVisible())) await ticket.click();
      await expect(approval).toBeVisible();
      await approval.click();
      await expect(page.getByLabel('Approve changes in an isolated checkout and run the listed commands')).toBeFocused();
      const queued = () => admin.from('codex_executions').select('mode,approved_commands').eq('owner_id', owner).maybeSingle();
      expect((await queued()).data).toBeNull();
      await page.getByLabel('Approve changes in an isolated checkout and run the listed commands').check();
      await approval.click();
      await expect(page.getByText(/queued · implementation/)).toBeVisible();
      const queuedRun = await queued();
      expect(queuedRun.error).toBeNull();
      expect(queuedRun.data).toEqual({ mode: 'implementation', approved_commands: [command] });
    }
  } finally {
    await page.close();
    // Supabase can deadlock with an in-flight session refresh during teardown.
    await expect.poll(async () => {
      const { error } = await admin.auth.admin.deleteUser(owner);
      if (error && (error.status !== 500 || error.message !== 'Database error deleting user')) throw error;
      return error === null;
    }, { timeout: 8_000 }).toBe(true);
  }
});
