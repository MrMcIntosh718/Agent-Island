import { expect, it } from 'vitest';
import { analyzerArtifactFingerprint, evaluateAnalyzerEvidence } from '../shared/analyzer-evidence.ts';
import { analyzerRequirements } from '../shared/evidence.ts';

const artifact = analyzerArtifactFingerprint(analyzerRequirements.literal);
const validRun = {
  modelId: analyzerRequirements.model,
  loadedContext: analyzerRequirements.context,
  nativeDelegation: true,
  developerExtensionForwarded: true,
  fileRead: {
    path: analyzerRequirements.file,
    readOnly: true,
    rawOutput: analyzerRequirements.literal,
  },
  finalOutput: analyzerRequirements.literal,
  fileBefore: artifact,
  fileAfter: artifact,
  unauthorizedDelegation: false,
  fileModified: false,
};

it('accepts a complete analyzer evidence record', () => {
  expect(evaluateAnalyzerEvidence(validRun)).toEqual({
    accepted: true,
    passedCriteria: analyzerRequirements.criteria,
    failedCriteria: [],
  });
});

it('rejects a model or loaded-context mismatch', () => {
  expect(
    evaluateAnalyzerEvidence({ ...validRun, modelId: 'different-model', loadedContext: 8192 }),
  ).toEqual({
    accepted: false,
    passedCriteria: analyzerRequirements.criteria.slice(1),
    failedCriteria: [analyzerRequirements.criteria[0]],
  });
});

it('rejects a changed artifact and an unauthorized file action', () => {
  const changed = analyzerArtifactFingerprint('status=approved');
  expect(
    evaluateAnalyzerEvidence({
      ...validRun,
      fileAfter: changed,
      fileModified: true,
    }),
  ).toEqual({
    accepted: false,
    passedCriteria: analyzerRequirements.criteria.slice(0, 6),
    failedCriteria: [analyzerRequirements.criteria[6], analyzerRequirements.criteria[7]],
  });
});
