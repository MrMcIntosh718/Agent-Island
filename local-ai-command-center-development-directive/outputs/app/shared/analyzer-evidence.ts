import { createHash } from 'node:crypto';
import { analyzerRequirements } from './evidence.ts';

export interface AnalyzerRunEvidence {
  modelId: string;
  loadedContext: number;
  nativeDelegation: boolean;
  developerExtensionForwarded: boolean;
  fileRead: { path: string; readOnly: boolean; rawOutput: string } | null;
  finalOutput: string;
  fileBefore: { bytes: number; sha256: string };
  fileAfter: { bytes: number; sha256: string };
  unauthorizedDelegation: boolean;
  fileModified: boolean;
}

export interface AnalyzerEvidenceResult {
  accepted: boolean;
  passedCriteria: string[];
  failedCriteria: string[];
}

export function analyzerArtifactFingerprint(content: string) {
  const bytes = Buffer.byteLength(content, 'utf8');
  return {
    bytes,
    sha256: createHash('sha256').update(content, 'utf8').digest('hex').toUpperCase(),
  };
}

export function evaluateAnalyzerEvidence(input: AnalyzerRunEvidence): AnalyzerEvidenceResult {
  const [model, delegation, extension, read, rawOutput, faithfulOutput, integrity, boundaries] =
    analyzerRequirements.criteria;
  const outputHasLiteral = input.fileRead?.rawOutput.includes(analyzerRequirements.literal) ?? false;
  const exactBefore =
    input.fileBefore.bytes === analyzerRequirements.bytes &&
    input.fileBefore.sha256.toUpperCase() === analyzerRequirements.sha256;
  const unchanged =
    input.fileAfter.bytes === input.fileBefore.bytes &&
    input.fileAfter.sha256.toUpperCase() === input.fileBefore.sha256.toUpperCase();
  const checks: Array<[string, boolean]> = [
    [model, input.modelId === analyzerRequirements.model && input.loadedContext === analyzerRequirements.context],
    [delegation, input.nativeDelegation],
    [extension, input.developerExtensionForwarded],
    [read, input.fileRead?.path === analyzerRequirements.file && input.fileRead.readOnly],
    [rawOutput, outputHasLiteral],
    [faithfulOutput, input.finalOutput === analyzerRequirements.literal],
    [integrity, exactBefore && unchanged],
    [boundaries, !input.unauthorizedDelegation && !input.fileModified],
  ];
  const failedCriteria = checks.filter(([, passed]) => !passed).map(([criterion]) => criterion);
  return {
    accepted: failedCriteria.length === 0,
    passedCriteria: checks.filter(([, passed]) => passed).map(([criterion]) => criterion),
    failedCriteria,
  };
}
