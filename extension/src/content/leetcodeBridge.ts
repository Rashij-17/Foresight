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
  uri?: { toString?: () => string };
}

interface MonacoEditor {
  hasTextFocus?: () => boolean;
  hasWidgetFocus?: () => boolean;
  getModel?: () => MonacoModel | null;
}

interface MonacoGlobal {
  editor?: {
    getModels?: () => MonacoModel[];
    getEditors?: () => MonacoEditor[];
  };
}

function readActiveMonacoModel(): { code: string; language: string } | null {
  try {
    const w = window as unknown as { monaco?: MonacoGlobal };
    const editorApi = w.monaco?.editor;
    if (!editorApi) {
      return null;
    }

    // 1. Prefer the actively focused code editor instance if exposed.
    const editors = editorApi.getEditors?.();
    if (Array.isArray(editors) && editors.length > 0) {
      const focused =
        editors.find((ed) => ed?.hasTextFocus?.() || ed?.hasWidgetFocus?.()) ??
        editors.find((ed) => {
          const val = ed?.getModel?.()?.getValue?.() ?? "";
          return val.trim().length > 0;
        });
      const focusedModel = focused?.getModel?.();
      const focusedCode = typeof focusedModel?.getValue === "function" ? focusedModel.getValue() : "";
      if (focusedCode.trim()) {
        const language =
          typeof focusedModel?.getLanguageId === "function" ? focusedModel.getLanguageId() : "";
        return { code: focusedCode, language };
      }
    }

    // 2. Fallback: pick largest non-empty model (skipping obvious diff/readonly stubs).
    const models = editorApi.getModels?.();
    if (!Array.isArray(models) || models.length === 0) {
      return null;
    }
    const candidates = models.filter((m) => {
      const uri = (m?.uri?.toString?.() ?? "").toLowerCase();
      return !uri.includes("diff") && !uri.includes("testcase");
    });
    const pool = candidates.length > 0 ? candidates : models;
    const model = pool.reduce((best, cur) => {
      const bestLen = best?.getValue?.()?.length ?? 0;
      const curLen = cur?.getValue?.()?.length ?? 0;
      return curLen > bestLen ? cur : best;
    }, pool[0]);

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
