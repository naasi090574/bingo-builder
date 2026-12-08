export const issuer = 'https://token.actions.githubusercontent.com';
export const audience = 'bingo-pages-publication-index';
const workflow = 'naasi090574/bingo-builder/.github/workflows/bingo-pages.yml@refs/heads/main';

export function approvedWorkflow(claims) {
  return claims.repository_id === '1473117519' &&
    claims.repository_owner_id === '221382671' &&
    claims.ref === 'refs/heads/main' &&
    claims.workflow_ref === workflow &&
    ['push', 'schedule', 'workflow_dispatch'].includes(claims.event_name);
}
