# Foresight — Intelligence Agent Design (Module L)

Foresight implements its **own custom deterministic Python Intelligence Agent** (`backend/agent/`)—explicitly avoiding heavyweight LLM-agent frameworks (such as CrewAI or LangGraph) and never making an LLM the primary decision-maker.

---

## 1. Agent Responsibilities & 10-Step Workflow

```mermaid
flowchart TD
    T["Trigger: New Submission / Code Attach / Sync Batch / Manual Re-run"] --> S1["1. Observe Submission<br/>(Load & validate payload)"]
    S1 --> S2["2. Normalize Data<br/>(Platform verdict, tags, NULL vs 0, attempt seq)"]
    S2 --> S3{"3. Source Code<br/>Present?"}
    S3 -- Yes --> S3A["Run Static Analysis Tool<br/>(Tree-sitter + Cppcheck + Clang SA + DSA Rules)"]
    S3 -- No --> S4
    S3A --> S4["4. Classify Mistakes<br/>(6-layer separation + conservative complexity)"]
    S4 --> S5["5. Fingerprint Mistakes<br/>(AST vector + hash + cosine match)"]
    S5 --> S6["6. Update Personal Mistake Memory<br/>(Frequencies + lifecycle transitions)"]
    S6 --> S7["7. Update Knowledge Profile<br/>(Concept proficiency + weakness typology)"]
    S7 --> S8["8. Refresh Recommendations<br/>(Priority queue + prerequisite check)"]
    S8 --> S9["9. Schedule Revisions<br/>(Create/update RevisionItem queue)"]
    S9 --> S10["10. Evaluate Improvement<br/>(Compute recurrence delta & persist AgentRun log)"]
```

---

## 2. Architecture of the Deterministic Agent

| Component | Design | Purpose |
| :--- | :--- | :--- |
| **`AgentContext`** | Typed Python dataclass holding `user_id`, `submission_id`, `run_id`, immutable snapshots, and intermediate typed outputs | Guarantees structured I/O between steps |
| **`ToolRegistry`** | Explicit interface wrapping internal tools (`StaticAnalyzerTool`, `FingerprintMatcherTool`, `KnowledgeUpdaterTool`, `RecommenderTool`, `RevisionSchedulerTool`) | Clean tool contracts with input/output schemas, timeouts, and mockability in tests |
| **`DecisionPolicy`** | Deterministic rule-based controller deciding which steps run (e.g., skip AST tools if `source_code is None`; escalate to `RevisionSchedulerTool` when fingerprint transitions to `RECURRING`; suppress pre-submit hints if `is_contest_submission=True`) | Transparent, reproducible branching logic |
| **`AgentRun` (Persistent State)** | Django model storing `current_step`, `status` (`running`, `completed`, `partial_failure`, `failed`), `step_outputs` (JSON), `tool_invocations` (timings & tool exit codes), and `error_message` | Enables inspection, auditability, and idempotent retries |
| **Error Handling & Degradation** | If an external analyzer (`cppcheck`/`clang`) times out or is uninstalled, the agent logs a structured warning in `tool_invocations`, completes with Tree-sitter + Python rules, and never drops confirmed verdict tracking | Graceful degradation without silent failures |
| **User Feedback Loop** | When a user confirms, dismisses, or reclassifies a finding, the agent runs a targeted `FEEDBACK_RECONCILE` workflow (Steps 6–10 only) to immediately recompute fingerprint status, concept mastery, and recommendations | Real-time closed-loop learning |

---

## 3. Explainable Decision Trace Example

Every `AgentRun` records a human-inspectable decision log:
```json
{
  "run_id": 42,
  "trigger_type": "SUBMISSION_INGESTED",
  "steps_executed": [
    {"step": "observe", "status": "ok", "ms": 3},
    {"step": "normalize", "status": "ok", "attempt_sequence": 2},
    {"step": "static_analysis", "tools_used": ["tree_sitter", "cppcheck"], "findings": 2, "ms": 148},
    {"step": "classify", "layers": ["CONFIRMED_VERDICT", "INFERRED_ROOT_CAUSE"]},
    {"step": "fingerprint", "matched_fingerprint_id": 7, "cosine_similarity": 0.91},
    {"step": "memory_update", "transition": "NEWLY_DETECTED -> RECURRING"},
    {"step": "knowledge_update", "concept": "binary-search", "diagnostic": "IMPLEMENTATION_WEAKNESS"},
    {"step": "recommend", "top_problem_ids": [104, 219, 88]},
    {"step": "revision_schedule", "created_revision_id": 19, "due_in_days": 1},
    {"step": "evaluate_improvement", "recurrence_rate_30d": 0.33}
  ]
}
```
