"""Tests for Phase 10 Custom Deterministic Foresight Intelligence Agent."""

from __future__ import annotations

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import User, UserProfile
from agent.models import AgentRun
from agent.orchestrator import run_foresight_agent
from agent.tools import ToolRegistry
from platforms.models import PlatformChoice, Problem
from submissions.models import Submission


def _make_user(username: str, email: str) -> User:
    user = User.objects.create_user(
        username=username,
        email=email,
        password="StrongPassword!2026",
        onboarding_completed=True,
    )
    UserProfile.objects.update_or_create(
        user=user,
        defaults={"preferred_languages": ["cpp"]},
    )
    return user


def _auth_client(user: User) -> APIClient:
    client = APIClient()
    client.force_authenticate(user=user)
    return client


@pytest.mark.django_db
def test_full_10_step_manual_rerun():
    user = _make_user("agent_full", "agent_full@example.com")
    run = run_foresight_agent(user, trigger_type=AgentRun.TriggerType.MANUAL_RERUN)

    assert run.status == AgentRun.Status.COMPLETED
    assert len(run.step_outputs) == 10
    step_names = [s["step"] for s in run.step_outputs]
    assert step_names == [
        "observe",
        "normalize",
        "static_analysis",
        "classify",
        "fingerprint",
        "memory_update",
        "knowledge_update",
        "recommend",
        "revision_schedule",
        "evaluate_improvement",
    ]
    assert run.step_outputs[2]["status"] == "skipped"
    assert run.completed_at is not None
    assert run.summary["recommendations_count"] > 0


@pytest.mark.django_db
def test_feedback_reconcile_runs_steps_6_to_10_only():
    user = _make_user("agent_reconcile", "agent_reconcile@example.com")
    run = run_foresight_agent(user, trigger_type=AgentRun.TriggerType.FEEDBACK_RECONCILE)

    assert run.status == AgentRun.Status.COMPLETED
    assert [s["step"] for s in run.step_outputs] == [
        "memory_update",
        "knowledge_update",
        "recommend",
        "revision_schedule",
        "evaluate_improvement",
    ]


@pytest.mark.django_db
def test_contest_submission_suppresses_static_analysis():
    user = _make_user("agent_contest", "agent_contest@example.com")
    prob = Problem.objects.create(
        platform=PlatformChoice.CODEFORCES,
        external_id="2000A",
        title="Contest Locked Problem",
    )
    sub = Submission.objects.create(
        user=user,
        problem=prob,
        platform=PlatformChoice.CODEFORCES,
        import_source=Submission.ImportSource.WORKSPACE,
        language=Submission.Language.CPP,
        verdict=Submission.Verdict.WA,
        is_contest_submission=True,
        source_code="int main() { int x; return 0; }",
        submitted_at=timezone.now(),
    )

    called = {"static": False}

    def fake_static(_sub):
        called["static"] = True
        return {}

    registry = ToolRegistry(static_analyzer=fake_static)
    run = run_foresight_agent(
        user,
        trigger_type=AgentRun.TriggerType.SUBMISSION_INGESTED,
        submission=sub,
        tool_registry=registry,
    )

    assert run.status == AgentRun.Status.COMPLETED
    assert called["static"] is False
    static_step = next(s for s in run.step_outputs if s["step"] == "static_analysis")
    assert static_step["status"] == "skipped"
    assert static_step["reason"] == "live_contest_lockout_active"


@pytest.mark.django_db
def test_partial_failure_degrades_gracefully():
    user = _make_user("agent_degrade", "agent_degrade@example.com")

    def boom(_u):
        raise RuntimeError("simulated recommender crash")

    registry = ToolRegistry(recommender=boom)
    run = run_foresight_agent(user, tool_registry=registry)

    assert run.status == AgentRun.Status.PARTIAL_FAILURE
    assert len(run.summary["warnings"]) == 1
    assert "RecommenderTool failed" in run.summary["warnings"][0]
    rec_step = next(s for s in run.step_outputs if s["step"] == "recommend")
    assert rec_step["status"] == "degraded"
    # Subsequent steps still ran cleanly
    assert run.step_outputs[-1]["step"] == "evaluate_improvement"
    assert run.step_outputs[-1]["status"] == "ok"


@pytest.mark.django_db
def test_agent_api_and_owner_isolation():
    alice = _make_user("agent_alice", "agent_alice@example.com")
    bob = _make_user("agent_bob", "agent_bob@example.com")

    alice_client = _auth_client(alice)
    bob_client = _auth_client(bob)

    create_res = alice_client.post("/api/agent/run/", {"trigger_type": "MANUAL_RERUN"}, format="json")
    assert create_res.status_code == 201
    run_id = create_res.json()["id"]
    assert create_res.json()["status"] == "completed"
    assert len(create_res.json()["step_outputs"]) == 10

    list_res = alice_client.get("/api/agent/runs/")
    assert list_res.status_code == 200
    assert list_res.json()["count"] == 1
    assert list_res.json()["latest"]["id"] == run_id

    # Bob cannot inspect Alice's run
    assert bob_client.get(f"/api/agent/runs/{run_id}/").status_code == 404
