import { API_BASE } from "../constants/ui";

async function postSolve(payload, contextLabel, endpoint = "/solve") {
  const response = await fetch(`${API_BASE}${endpoint}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(body || `${contextLabel} API returned ${response.status}`);
  }

  return response.json();
}

export async function solveGraph(payload) {
  return postSolve(payload, "Solve");
}

export async function solveBenchmarkGraph(payload) {
  return postSolve(payload, "Benchmark");
}

export async function runDagdevirenAnalysis(payload) {
  return postSolve(payload, "Dagdeviren Analysis", "/analysis/dagdeviren/run");
}

export async function runDagdevirenPresetTests(payload) {
  return postSolve(payload, "Dagdeviren Preset Tests", "/analysis/dagdeviren/preset-tests");
}

export async function startDagdevirenPresetTests(payload) {
  return postSolve(payload, "Dagdeviren Preset Tests", "/analysis/dagdeviren/preset-tests/start");
}

export async function getDagdevirenPresetTestJob(jobId) {
  const response = await fetch(`${API_BASE}/analysis/dagdeviren/preset-tests/jobs/${jobId}`);
  if (!response.ok) {
    const body = await response.text();
    throw new Error(body || `Dagdeviren Preset Tests status API returned ${response.status}`);
  }
  return response.json();
}

export async function listBenchArchives() {
  const response = await fetch(`${API_BASE}/bench/archives`);
  if (!response.ok) {
    throw new Error(`bench archives ${response.status}`);
  }
  return response.json();
}

export async function listBenchInstances(archiveId) {
  const response = await fetch(`${API_BASE}/bench/archives/${encodeURIComponent(archiveId)}/instances`);
  if (!response.ok) {
    throw new Error(`bench instances ${response.status}`);
  }
  return response.json();
}

export async function getBenchExample(name) {
  const response = await fetch(`${API_BASE}/bench/example/${encodeURIComponent(name)}`);
  if (!response.ok) {
    throw new Error(`bench example ${response.status}`);
  }
  return response.json();
}

async function postBench(endpoint, payload) {
  const response = await fetch(`${API_BASE}${endpoint}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const text = await response.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  if (!response.ok) {
    const detail = body && typeof body === "object" ? body.detail : null;
    const message =
      detail ||
      (typeof body === "string" ? body : null) ||
      text ||
      `Request failed (${response.status})`;
    const err = new Error(message);
    err.status = response.status;
    throw err;
  }
  return body || {};
}

export async function runBench(payload) {
  return postBench("/bench/run", payload);
}

export async function runBenchSingle(payload) {
  return postBench("/bench/run-single", payload);
}

export async function listBenchDataset() {
  const response = await fetch(`${API_BASE}/bench/dataset`);
  if (!response.ok) {
    throw new Error(`bench dataset ${response.status}`);
  }
  return response.json();
}

export async function listBenchPaperTiers() {
  const response = await fetch(`${API_BASE}/bench/paper/tiers`);
  if (!response.ok) {
    throw new Error(`paper tiers ${response.status}`);
  }
  return response.json();
}

export async function runBenchPaper(payload) {
  return postBench("/bench/run-paper", payload);
}
