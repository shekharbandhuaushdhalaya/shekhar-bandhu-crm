const { execFileSync } = require('node:child_process');
const path = require('node:path');

const {
  matchGlob,
  loadScopes,
  evaluate,
  report,
} = require('../../scripts/check-task-scope.js');

const ROOT = path.resolve(__dirname, '..', '..');
const scopes = loadScopes();

describe('task scope lists', () => {
  test('every task in the programme has a non-empty allow-list', () => {
    const expected = ['C0', 'C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7', 'C8', 'C9', 'D0', 'D1', 'D2b', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'D9', 'E1', 'E2', 'E3', 'E4', 'F0', 'F1', 'F2', 'F3', 'F5', 'F6', 'F7', 'F8', 'T0', 'T1', 'T13', 'T2', 'T3', 'T4', 'T5', 'T6a', 'T6b', 'T6c', 'T6d', 'T7', 'W70', 'P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9', 'P10', 'P11', 'P12', 'P13', 'P14', 'P15', 'P16', 'P17', 'P18', 'P19', 'P20', 'P21', 'H0', 'H1', 'H2', 'H3a', 'H3b', 'H4', 'H5a', 'H5b', 'H6a', 'H6b', 'H7a', 'H7b', 'H8', 'H9'];
    expect(Object.keys(scopes.tasks).sort()).toEqual(expected.sort());
    for (const [id, task] of Object.entries(scopes.tasks)) {
      expect({ id, allowed: Array.isArray(task.allowed) && task.allowed.length > 0 }).toEqual({ id, allowed: true });
    }
  });

  test('an exception releases the path for its own task only', () => {
    const granted = { taskId: 'H1', files: ['server/services/ledgerReconciliationService.js'], scopes };
    expect(evaluate(granted)).toMatchObject({ ok: true, forbidden: [] });

    const otherTask = { taskId: 'H3a', files: ['server/services/ledgerReconciliationService.js'], scopes };
    expect(evaluate(otherTask).ok).toBe(false);

    const baseline = { taskId: 'H5b', files: ['server/__tests__/apiConventionsBaseline.json'], scopes };
    expect(evaluate(baseline)).toMatchObject({ ok: true, forbidden: [] });

    const otherBaseline = { taskId: 'H7a', files: ['server/__tests__/apiConventionsBaseline.json'], scopes };
    expect(evaluate(otherBaseline).ok).toBe(false);
  });

  test('an exception does not reach past its own path', () => {
    const sibling = { taskId: 'H1', files: ['server/services/ledgerService.js'], scopes };
    expect(evaluate(sibling).ok).toBe(false);
  });

  test('the always list is the five paths the programme brief fixes', () => {
    expect(scopes.always).toEqual([
      'docs/PROGRAMME_LOG.md',
      'docs/OPERATION_COVERAGE.md',
      'server/.env.example',
      'render.yaml',
      'docs/pilots/*',
    ]);
  });

  test('the forbidden list covers the paths no task may change', () => {
    for (const entry of [
      'admin-crm/scripts/ui-conformance.cjs',
      'admin-crm/tests/ui-conformance-baseline.json',
      'server/__tests__/queryBoundsRatchet.test.js',
      'docs/UI_STANDARDS.md',
    ]) {
      expect(scopes.forbidden).toContain(entry);
    }
    const forbidden = (file) => scopes.forbidden.some(glob => matchGlob(glob, file));
    expect(forbidden('server/__tests__/routeCoverageRatchet.test.js')).toBe(true);
    expect(forbidden('admin-crm/tests/anyRatchet.test.cjs')).toBe(true);
    expect(forbidden('server/__tests__/massAssignmentBaseline.json')).toBe(true);
    expect(forbidden('server/services/ledgerPosting.js')).toBe(true);
    expect(forbidden('server/services/cogsService.js')).toBe(true);
    expect(forbidden('server/services/productionFormulaService.js')).toBe(true);
  });
});

describe('glob matching', () => {
  test('an exact path matches only itself', () => {
    expect(matchGlob('server/models/Feedback.js', 'server/models/Feedback.js')).toBe(true);
    expect(matchGlob('server/models/Feedback.js', 'server/models/Feedback.ts')).toBe(false);
  });

  test('a single star stays inside one directory', () => {
    expect(matchGlob('docs/pilots/*', 'docs/pilots/t3.md')).toBe(true);
    expect(matchGlob('docs/pilots/*', 'docs/pilots/nested/t3.md')).toBe(false);
    expect(matchGlob('admin-crm/components/SimpleHome*.tsx', 'admin-crm/components/SimpleHomeButton.tsx')).toBe(true);
  });

  test('a double star crosses directories and may match none', () => {
    expect(matchGlob('server/__tests__/**', 'server/__tests__/checkTaskScope.test.js')).toBe(true);
    expect(matchGlob('admin-crm/screens/guided/**', 'admin-crm/screens/guided/bill/Step1.tsx')).toBe(true);
    expect(matchGlob('**/*ratchet*', 'docs/ratchet-notes.md')).toBe(true);
    // Paths are case-sensitive, which is why the list carries both spellings.
    expect(matchGlob('**/*ratchet*', 'server/__tests__/routeCoverageRatchet.test.js')).toBe(false);
    expect(matchGlob('**/*Ratchet*', 'server/__tests__/routeCoverageRatchet.test.js')).toBe(true);
    expect(matchGlob('a/**/b.js', 'a/b.js')).toBe(true);
    expect(matchGlob('a/**/b.js', 'a/x/y/b.js')).toBe(true);
  });

  test('parentheses in a path are literal, not a regex group', () => {
    expect(matchGlob('admin-crm/app/(tabs)/simple-home.tsx', 'admin-crm/app/(tabs)/simple-home.tsx')).toBe(true);
    expect(matchGlob('admin-crm/app/(tabs)/simple-home.tsx', 'admin-crm/app/tabs/simple-home.tsx')).toBe(false);
  });
});

describe('evaluating a branch', () => {
  test('a file inside the task list passes', () => {
    const result = evaluate({ taskId: 'T4', files: ['server/models/Feedback.js'], scopes });
    expect(result.ok).toBe(true);
    expect(result.outside).toEqual([]);
  });

  test('a file outside the task list fails and is named', () => {
    const result = evaluate({ taskId: 'T4', files: ['server/models/Feedback.js', 'server/models/Invoice.js'], scopes });
    expect(result.ok).toBe(false);
    expect(result.outside).toEqual(['server/models/Invoice.js']);
  });

  test('an always path passes for every task', () => {
    for (const taskId of Object.keys(scopes.tasks)) {
      const result = evaluate({ taskId, files: ['server/.env.example', 'render.yaml'], scopes });
      expect({ taskId, ok: result.ok }).toEqual({ taskId, ok: true });
    }
  });

  test('a forbidden path fails even when the task allows it', () => {
    const result = evaluate({
      taskId: 'T1',
      files: ['server/__tests__/queryBoundsRatchet.test.js', 'docs/UI_STANDARDS.md'],
      scopes,
    });
    expect(result.ok).toBe(false);
    expect(result.forbidden).toEqual([
      'server/__tests__/queryBoundsRatchet.test.js',
      'docs/UI_STANDARDS.md',
    ]);
  });

  test('T6c owns the admin shell, its shared utils and the review log', () => {
    const result = evaluate({
      taskId: 'T6c',
      files: [
        'admin-crm/app/_layout.tsx',
        'admin-crm/features/shell/TopHeader.tsx',
        'admin-crm/features/shell/shellStyles.ts',
        'admin-crm/utils/workspaceRoutePills.ts',
        'admin-crm/utils/ToastContext.tsx',
        'admin-crm/scripts/test-frontend.cjs',
        'docs/CODE_ALIGNMENT_AND_UI_REVIEW.md',
        'README.md',
      ],
      scopes,
    });
    expect(result.outside).toEqual([]);
    expect(result.ok).toBe(true);
  });

  test('the decision service travels with the inbox that reads it, and the ledger stays out', () => {
    expect(evaluate({ taskId: 'T6c', files: ['server/services/decisionService.js'], scopes }).ok).toBe(true);
    expect(evaluate({ taskId: 'T6c', files: ['server/services/ledgerPosting.js'], scopes }).forbidden)
      .toEqual(['server/services/ledgerPosting.js']);
  });

  test('the shared utils entry stays one level deep, so the API transport keeps its own entries', () => {
    const result = evaluate({ taskId: 'T6c', files: ['admin-crm/utils/api/client.ts'], scopes });
    expect(result.outside).toEqual(['admin-crm/utils/api/client.ts']);
  });

  test('T0 files fail the T1 check', () => {
    const result = evaluate({
      taskId: 'T1',
      files: ['scripts/check-task-scope.js', 'docs/task-scopes.json'],
      scopes,
    });
    expect(result.ok).toBe(false);
    expect(result.outside).toEqual(['scripts/check-task-scope.js', 'docs/task-scopes.json']);
  });

  test('an unknown task is not reported as in scope', () => {
    const result = evaluate({ taskId: 'T9', files: [], scopes });
    expect(result.ok).toBe(false);
    expect(result.unknown).toBe(true);
  });
});

describe('reporting', () => {
  test('a pass says scope ok', () => {
    const text = report(evaluate({ taskId: 'T0', files: ['docs/task-scopes.json'], scopes }));
    expect(text).toContain('scope ok');
  });

  test('a failure lists each offending file', () => {
    const text = report(evaluate({ taskId: 'T0', files: ['server/routes/system/system.js'], scopes }));
    expect(text).toContain('outside T0: server/routes/system/system.js');
    expect(text).toContain('scope FAILED');
  });
});

describe('command line', () => {
  const run = (...args) => {
    try {
      return { status: 0, output: execFileSync('node', ['scripts/check-task-scope.js', ...args], { cwd: ROOT, encoding: 'utf8', stdio: 'pipe' }) };
    } catch (error) {
      return { status: error.status, output: `${error.stdout || ''}${error.stderr || ''}` };
    }
  };

  test('no task id is a usage error, not a pass', () => {
    const result = run();
    expect(result.status).toBe(2);
    expect(result.output).toContain('usage:');
  });

  test('an unknown task id is an error, not a pass', () => {
    const result = run('T9');
    expect(result.status).toBe(2);
    expect(result.output).toContain('unknown task');
  });
});
