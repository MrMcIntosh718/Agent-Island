export const integrationStatus = {
  productionApproved: false,
  source: 'Historical operator-reported baseline; see Validation for timestamped evidence',
  analyzer: { passed: 0, total: 3, definitionsAvailable: true },
  checks: [
    { component: 'Goose recipe syntax', status: 'verified' },
    { component: 'CLI argument handling', status: 'verified' },
    { component: 'Correct working directory', status: 'verified' },
    { component: 'Native approval enforcement', status: 'partial — dedicated acceptance pending' },
    { component: 'Idle API connectivity', status: 'verified — observed' },
    { component: 'Historical Gemma 16K loading', status: 'verified' },
    { component: 'Historical Qwen 16K loading', status: 'verified' },
    { component: 'Consistent JIT configuration', status: 'failed' },
    { component: 'Latest Gemma startup', status: 'failed' },
  ],
} as const;
