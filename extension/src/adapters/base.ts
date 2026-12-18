import type { ObservedVerdict, ProblemMetadata } from "../core/types";

export interface PlatformSyncAdapter {
  readonly id: string;
  readonly requiresAuthorization: boolean;
  matchesDocument(doc: Document, url: string): boolean;
  isLiveContest(doc: Document): boolean;
  extractProblemMetadata(doc: Document): ProblemMetadata;
  readEditorCode(doc: Document): string;
  readSelectedLanguage(doc: Document): string;
  attachSubmitListener(doc: Document, onSubmit: () => void): () => void;
  getVerdictContainer(doc: Document): HTMLElement | null;
  parseVerdict(container: HTMLElement): ObservedVerdict | null;
}
