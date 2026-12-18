const submitBtn = document.getElementById("mock-submit-btn");
const statusNote = document.getElementById("mock-status-note");
const verdictBanner = document.getElementById("mock-verdict-banner");
const verdictText = document.getElementById("mock-verdict-text");
const telemetryText = document.getElementById("mock-telemetry-text");
const outcomeSelect = document.getElementById("mock-outcome-select");
const contestToggle = document.getElementById("mock-contest-toggle");

let runCounter = 1000;

contestToggle?.addEventListener("change", () => {
  document.body.dataset.contestActive = contestToggle.checked ? "true" : "false";
});

submitBtn?.addEventListener("click", () => {
  runCounter += 1;
  const targetVerdict = outcomeSelect.value;
  statusNote.textContent = "Judging...";
  verdictText.textContent = "Pending...";
  telemetryText.textContent = "";
  delete verdictBanner.dataset.submissionId;
  delete verdictBanner.dataset.verdict;

  setTimeout(() => {
    const runtimeMs = targetVerdict === "TLE" ? "2010" : "12";
    const memoryKb = targetVerdict === "WA" ? "" : "4096";
    const passedTests = targetVerdict === "AC" ? "15" : "3";

    verdictBanner.dataset.submissionId = `mock-${runCounter}`;
    verdictBanner.dataset.verdict = targetVerdict;
    verdictBanner.dataset.runtimeMs = runtimeMs;
    verdictBanner.dataset.memoryKb = memoryKb;
    verdictBanner.dataset.passedTests = passedTests;

    verdictText.textContent = targetVerdict;
    telemetryText.textContent = ` • Runtime: ${runtimeMs} ms • Memory: ${
      memoryKb ? `${memoryKb} KB` : "Unavailable"
    } • Passed: ${passedTests}`;
    statusNote.textContent = `Completed (${verdictBanner.dataset.submissionId})`;
  }, 400);
});
