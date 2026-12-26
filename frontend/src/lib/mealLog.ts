import { getApiBaseUrl, getStoredToken } from "./auth";

export interface MealUploadMetadata {
  filename?: string;
  content_type?: string;
  file_size_bytes?: number;
  image_format?: string;
  image_type?: string;
  width?: number;
  height?: number;
  is_animated?: boolean;
  n_frames?: number;
  make?: string;
  model?: string;
  focal_length?: number;
  iso?: number;
  gps_latitude?: number;
  gps_longitude?: number;
  [key: string]: unknown;
}

export interface MealUploadResponse {
  meal_id: number;
  status: string;
  image_url?: string | null;
  thumbnail_url?: string | null;
  metadata: MealUploadMetadata;
  message?: string | null;
  nutrition_ready: boolean;
}

export interface MealLogItem {
  id: string;
  name: string;
  date: string;
  protein: string | null;
  carbs: string | null;
  fats: string | null;
  calories: number | null;
  image: string | null;
  status: string;
  foodLabels: string[];
  foodAnalysisStatus: "available" | "unavailable" | "not_applicable";
  // What went wrong and what to do, for meals without foods.
  problem: string | null;
}

export interface MealApiItem {
  meal_id: number;
  image_url: string | null;
  thumbnail_url: string | null;
  status: string;
  created_at: string;
  image_format: string | null;
  rejection_reason: string | null;
  // Branch nutrition/calorie display on this, never on `status`: a meal can
  // be stored and accepted while still not being eligible for an estimate.
  nutrition_ready: boolean;
  food_analysis_status: "available" | "unavailable" | "not_applicable";
  food_labels: string[];
}

export interface MealFood {
  label: string;
  possible_types: string[];
  possible_preparations: string[];
  // Separate pieces or servings in view, not a portion size. Null when not countable.
  count: number | null;
  confidence: number | null;
}

export interface MealDetail extends MealApiItem {
  foods: MealFood[];
}
// source, processed_at, rejection_reason, image_type dropped: typed here
// before but never read by any component. Re-add the one you need if a
// future screen (e.g. a real rejection message) starts reading it.

const SIGNED_OUT = "You've been signed out. Sign in again, then retry.";
const UNREACHABLE = "We couldn't reach Platter. Check your internet connection and try again.";
const TIMED_OUT = "Platter took too long to respond. Check your meal log in a minute, and scan again if the meal isn't there.";
const OUR_PROBLEM = "Something went wrong on our side. Please try again in a few minutes.";
const TOO_LARGE = "That photo is over 15 MB. Choose a smaller one, or take a screenshot of it and upload that.";
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
// Analysis runs inside the upload request, so an older meal without a result
// is not going to get one.
const ANALYSIS_WINDOW_MS = 5 * 60 * 1000;

/** fetch(), but a network failure reads as something the user can act on. */
async function apiFetch(path: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(`${getApiBaseUrl()}${path}`, init);
  } catch {
    throw new Error(UNREACHABLE);
  }
}

function mealProblem(meal: MealApiItem): string | null {
  if (meal.status === "rejected") {
    return meal.rejection_reason ?? "This photo couldn't be saved. Please scan it again.";
  }
  if (meal.status === "processing") {
    return Date.now() - new Date(meal.created_at).getTime() > ANALYSIS_WINDOW_MS
      ? "We couldn't finish analyzing this photo. Please scan it again."
      : "Still analyzing this photo. Check back in a minute.";
  }
  if (meal.food_analysis_status === "unavailable") {
    return "We couldn't name the foods in this photo. Try scanning it again, or use a closer, well-lit photo.";
  }
  return null;
}

/**
 * One short line under a food's name. The name is already the best answer, so
 * an alternative appears only when M1 was unsure, and only the likeliest one.
 */
export function describeFood(food: MealFood): string {
  const confidence = food.confidence ?? 0;
  const [alternative] = food.possible_types;
  const certainty = confidence >= 0.8 ? "likely"
    : alternative ? `could also be ${alternative}`
    : confidence >= 0.5 ? "possible" : "uncertain";
  return food.count && food.count > 1 ? `${food.count} in view, ${certainty}` : certainty;
}

function authHeaders(): HeadersInit {
  const token = getStoredToken();
  if (!token) {
    throw new Error(SIGNED_OUT);
  }
  return { Authorization: `Bearer ${token}` };
}

async function parseError(res: Response): Promise<string> {
  if (res.status === 401) return SIGNED_OUT;
  try {
    const data = await res.json();
    if (typeof data.detail === "string") return data.detail;
  } catch {
    // Not our JSON: a proxy answered instead of the API.
  }
  if (res.status === 413) return TOO_LARGE;
  if (res.status === 502 || res.status === 504 || res.status === 524) return TIMED_OUT;
  return OUR_PROBLEM;
}

export function mealApiItemToLogItem(meal: MealApiItem): MealLogItem {
  const formatLabel = meal.image_format ?? "Image";
  const name = meal.food_labels.length
    ? meal.food_labels.slice(0, 2).join(" & ")
    : `${formatLabel} scan #${meal.meal_id}`;

  return {
    id: String(meal.meal_id),
    name,
    date: new Date(meal.created_at).toLocaleDateString(),
    protein: null,
    carbs: null,
    fats: null,
    calories: null,
    image: meal.thumbnail_url ?? meal.image_url,
    status: meal.status,
    foodLabels: meal.food_labels,
    foodAnalysisStatus: meal.food_analysis_status,
    problem: mealProblem(meal),
  };
}

export async function fetchMealDetail(mealId: number): Promise<MealDetail> {
  const res = await apiFetch(`/api/meals/${mealId}`, { headers: authHeaders() });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function uploadMealImage(file: File): Promise<MealUploadResponse> {
  // Checked here because the proxy drops oversized uploads without a message.
  if (file.size > MAX_UPLOAD_BYTES) throw new Error(TOO_LARGE);

  const formData = new FormData();
  formData.append("image", file);

  const res = await apiFetch("/api/upload", {
    method: "POST",
    headers: authHeaders(),
    body: formData,
  });

  if (!res.ok) {
    throw new Error(await parseError(res));
  }

  return res.json();
}

/**
 * Fetch a protected meal image (a relative `/api/meals/:id/image` path) with
 * the bearer token and return an object URL usable as an <img> src.
 *
 * An <img> tag can't send the Authorization header itself, so we fetch the
 * bytes here and wrap them in a blob URL. Callers MUST revoke the returned URL
 * (URL.revokeObjectURL) when done to avoid leaking memory.
 */
export async function fetchMealImageObjectUrl(path: string): Promise<string> {
  const res = await apiFetch(path, {
    headers: authHeaders(),
  });

  if (!res.ok) {
    throw new Error(await parseError(res));
  }

  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export async function fetchMealLog(): Promise<MealLogItem[]> {
  const res = await apiFetch("/api/meals", {
    headers: authHeaders(),
  });

  if (!res.ok) {
    throw new Error(await parseError(res));
  }

  const meals: MealApiItem[] = await res.json();
  return meals.map(mealApiItemToLogItem);
}
