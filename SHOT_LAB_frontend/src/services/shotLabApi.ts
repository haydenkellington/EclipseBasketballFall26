
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");

// ---------- API response types ----------

export interface ApiHealth {
  status: string;
  model_version: string;
  model_type: string;
  feature_count: number;
  as_of: string;
  data_through: string;
}

export interface ApiTeam {
  id: string;
  name: string;
  abbreviation: string;
}

export interface ApiPlayer {
  id: string;
  name: string;
  team_id: string;
  team: string;
  team_abbr: string;
  number: string;
  position: string;
}

export interface ApiCatalog {
  as_of: string;
  data_through: string;
  teams: ApiTeam[];
  players: ApiPlayer[];
  action_types: string[];
}

export type Venue = "neutral" | "home" | "away";

export interface CompareRequest {
  offensive_team_id?: string | null;
  opponent_team_id: string;
  defender_id?: string | null;
  x_ft: number;
  y_ft: number;
  period: number;
  clock: string;
  action_type: string;
  venue?: Venue;
}

export interface RankedPlayer extends ApiPlayer {
  make_probability: number;
  make_probability_pct: number;
  zone_fg_pct: number;
  zone_prior_attempts: number;
  prior_attempts: number;
  history: Record<string, number>;
}

export interface CompareResponse {
  players: RankedPlayer[];
  evaluated_count: number;
  skipped_count: number;
  model_version: string;
  as_of: string;
  data_through: string;
}

export interface HeatmapLocation {
  id: string;
  x_ft: number;
  y_ft: number;
}

export interface HeatmapRequest {
  shooter_id: string;
  opponent_team_id: string;
  defender_id?: string | null;
  period: number;
  clock: string;
  action_type: string;
  venue?: Venue;
  locations: HeatmapLocation[];
}

export interface HeatmapCell {
  id: string;
  x_ft: number;
  y_ft: number;
  distance_ft: number;
  shot_distance: number;
  shot_type: string;
  zone: string;
  shot_zone_area: string;
  make_probability: number | null;
  make_probability_pct: number | null;
  available: boolean;
  unavailable_reason: string | null;
}

export interface HeatmapResponse {
  cells: HeatmapCell[];
  cell_count: number;
  available_count: number;
  model_version: string;
  data_through: string;
}

// ---------- Generic request handler ----------

async function apiRequest<T>(
  endpoint: string,
  options?: RequestInit
): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...options?.headers,
    },
  });

  const result = await response.json().catch(() => null);

  if (!response.ok) {
    const detail =
      result?.detail ??
      result?.message ??
      `API request failed (${response.status})`;

    throw new Error(
      typeof detail === "string" ? detail : JSON.stringify(detail)
    );
  }

  return result as T;
}

// ---------- SHOT LAB API functions ----------

export function getModelHealth(): Promise<ApiHealth> {
  return apiRequest<ApiHealth>("/api/health");
}

export function getModelCatalog(): Promise<ApiCatalog> {
  return apiRequest<ApiCatalog>("/api/catalog");
}

export function comparePlayers(
  payload: CompareRequest
): Promise<CompareResponse> {
  return apiRequest<CompareResponse>("/api/compare", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function getShotHeatmap(
  payload: HeatmapRequest
): Promise<HeatmapResponse> {
  return apiRequest<HeatmapResponse>("/api/heatmap", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}
