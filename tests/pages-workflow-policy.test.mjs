import test from 'node:test';
import assert from 'node:assert/strict';
import { approvedWorkflow } from '../supabase/functions/pages-publication-index/policy.mjs';

const expected = {
  repository_id: '1473117519', repository_owner_id: '221382671', ref: 'refs/heads/main',
  workflow_ref: 'naasi090574/bingo-builder/.github/workflows/bingo-pages.yml@refs/heads/main',
  event_name: 'schedule'
};

test('only the configured repository and trusted Pages workflow can read the export index', () => {
  assert.equal(approvedWorkflow(expected), true);
  for (const [field, value] of Object.entries({
    repository_id: '123', repository_owner_id: '456', ref: 'refs/pull/42/merge',
    workflow_ref: 'naasi090574/bingo-builder/.github/workflows/other.yml@refs/heads/main',
    event_name: 'pull_request_target'
  })) assert.equal(approvedWorkflow({ ...expected, [field]: value }), false, field);
});
