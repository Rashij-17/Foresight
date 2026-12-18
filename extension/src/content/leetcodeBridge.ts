/**
 * Read-only MAIN-world helper for LeetCode pages.
 *
 * Responds strictly on explicit submit events from the Foresight Sync content script
 * so full Monaco editor buffers (beyond virtualized visible lines) are captured
 * accurately without continuous keylogging or touching cookies/auth tokens.
 */

interface BridgeRequest {
  source: "foresight-sync-content";
  type: "READ_MONACO_CODE";
  requestId: string;
}

interface MonacoModel {
  getValue?: () => string;
  getLanguageId?: () => string;
}

interface MonacoGlobal {
  editor?: {
    getModels?: () => MonacoModel[];
  };
}

function readActiveMonacoModel(): { code: string; language: string } | null {
  try {
    const w = window as unknown as { monaco?: MonacoGlobal };
    const models = w.monaco?.editor?.getModels?.();
    if (!Array.isArray(models) || models.length === 0) {
      return null;
    }
    // Prefer the largest / active code model
    const model = models.reduce((best, cur) => {
      const bestLen = best?.getValue?.()?.length ?? 0;
      const curLen = cur?.getValue?.()?.length ?? 0;
      return curLen > bestLen ? cur : best;
    }, models[0]);

    const code = typeof model?.getValue === "function" ? model.getValue() : "";
    const language = typeof model?.getLanguageId === "function" ? model.getLanguageId() : "";
    if (!code) return null;
    return { code, language };
  } catch {
    return null;
  }
}

window.addEventListener("message", (event: MessageEvent) => {
  if (event.source !== window) return;
  const data = event.data as Partial<BridgeRequest> | null;
  if (
    !data ||
    data.source !== "foresight-sync-content" ||
    data.type !== "READ_MONACO_CODE" ||
    typeof data.requestId !== "string"
  ) {
    return;
  }

  const result = readActiveMonacoModel();
  window.postMessage(
    {
      source: "foresight-sync-bridge",
      type: "MONACO_CODE_RESULT",
      requestId: data.requestId,
      code: result?.code ?? "",
      language: result?.language ?? "",
    },
    window.location.origin
  );
});
