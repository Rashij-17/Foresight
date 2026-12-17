export interface HealthResponse {
  status: "ok" | "degraded";
  service: string;
  database: "ok" | "unavailable";
  phase: number;
  ai_mode: string;
}

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? "";

export async function fetchApiHealth(signal?: AbortSignal): Promise<HealthResponse> {
  const response = await fetch(`${API_BASE}/api/health/`, {
    method: "GET",
    headers: { Accept: "application/json" },
    signal,
  });

  if (!response.ok && response.status !== 503) {
    throw new Error(`Health check failed with HTTP ${response.status}`);
  }

  return (await response.json()) as HealthResponse;
}
