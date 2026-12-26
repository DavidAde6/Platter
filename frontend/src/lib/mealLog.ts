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

export interface Estimate {
  low: number;
  likely: number;
  high: number;
}

export interface Nutrients {
  kcal: Estimate;
  protein_g: Estimate;
  carbs_g: Estimate;
  fat_g: Estimate;
}

export interface FoodNutrition {
  label: string;
  match_status: "matched" | "substitute" | "included" | "no_match" | "unavailable";
  usda_name: string | null;
  grams: Estimate | null;
  // Null when the food is not counted in the meal total.
  nutrients: Nutrients | null;
}

export interface MealNutrition {
  status: "available" | "partial" | "unavailable";
  total: Nutrients | null;
  // One entry per food, in the same order as MealDetail.foods.
  foods: FoodNutrition[];
  excluded: string[];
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
  // For example "About 520 kcal". Null when there is no estimate.
  calories: string | null;
  // Foods the calories leave out.
  excluded: string[];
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
  // Null for meals scanned before nutrition estimates existed.
  nutrition: MealNutrition | null;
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
  nutrition_blocked_reason?: string | null;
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

/** What went wrong and what to do next, or null when foods were found. */
export function mealProblem(meal: MealApiItem): string | null {
  if (meal.status === "rejected") {
    return meal.rejection_reason ?? "This photo couldn't be saved. Please scan it again.";
  }
  if (meal.status === "processing") {
    return Date.now() - new Date(meal.created_at).getTime() > ANALYSIS_WINDOW_MS
      ? "We couldn't finish analyzing this photo. Please scan it again."
      : "We’re still analyzing this photo. Check back in a minute.";
  }
  if (meal.food_analysis_status === "unavailable") {
    return "We couldn't name the foods in this photo. Try scanning it again, or use a closer, well-lit photo.";
  }
  return null;
}

/**
 * One short line under a food's name, or null when there is nothing to add. An
 * alternative appears only when M1 was unsure, and only the likeliest one.
 */
export function describeFood(food: MealFood): string | null {
  const [alternative] = food.possible_types;
  const doubt = (food.confidence ?? 0) >= 0.8 ? null
    : alternative ? `Could also be ${alternative}`
    : "We’re not fully sure about this one";
  const count = food.count && food.count > 1 ? `${food.count} in view` : null;
  return [count, doubt].filter(Boolean).join(". ") || null;
}

/** Whole numbers; calories to the nearest 5, so they don't look exact. */
function rounded(value: number, unit: string): number {
  return unit === "kcal" ? Math.round(value / 5) * 5 : Math.round(value);
}

export function likelyText(estimate: Estimate, unit: string): string {
  return `${rounded(estimate.likely, unit)} ${unit}`;
}

export function rangeText(estimate: Estimate, unit: string): string {
  return `${rounded(estimate.low, unit)} to ${rounded(estimate.high, unit)} ${unit}`;
}

/** Where a food's numbers come from, or why it has none. Null for a plain match. */
export function explainFoodNutrition(food: FoodNutrition, hasTotal: boolean): string | null {
  const leftOut = hasTotal ? ", so it isn’t in the total" : "";
  switch (food.match_status) {
    case "matched": return null;
    case "substitute": return `Based on the closest match: ${food.usda_name}`;
    case "included": return "Already counted as part of another food";
    case "no_match": return `We have no nutrition data for this food${leftOut}`;
    case "unavailable": return `We couldn’t estimate this one${leftOut}`;
  }
}

/** Why a meal with foods has no calories, or null when it has some. */
export function explainMissingNutrition(meal: MealDetail): string | null {
  const { nutrition } = meal;
  if (nutrition?.total) return null;
  if (nutrition) {
    return nutrition.foods.every((food) => food.match_status === "no_match")
      ? "We named what’s here, but we don’t have nutrition data for it yet."
      : "We named the foods, but couldn’t estimate calories this time. That’s a problem on our side, not your photo. Scanning it again may work.";
  }
  return meal.nutrition_ready
    ? "You scanned this meal before Platter estimated calories. Scan the photo again to get an estimate."
    : "We named the foods, but couldn’t check the photo well enough to estimate calories. Scanning it again may work.";
}

function capitalized(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** A name built from the foods, highest calories first. Null without foods. */
export function mealName(labels: string[], nutrition: MealNutrition | null): string | null {
  const kcal = (index: number) => nutrition?.foods[index]?.nutrients?.kcal.likely ?? 0;
  const names = labels
    .map((label, index) => ({ label, index }))
    // Part of another food, such as the chicken in a chicken salad.
    .filter(({ index }) => nutrition?.foods[index]?.match_status !== "included")
    .sort((a, b) => kcal(b.index) - kcal(a.index))
    .map(({ label }) => label);
  const [first, second, ...rest] = [...new Set(names.length ? names : labels)];
  if (!first) return null;
  if (!second) return capitalized(first);
  return capitalized(rest.length ? `${first}, ${second} and ${rest.length} more` : `${first} and ${second}`);
}

export function mealDate(createdAt: string): string {
  return new Date(createdAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

/** The name to show for any meal, including one we could not identify. */
export function mealTitle(meal: MealApiItem): string {
  return mealName(meal.food_labels, meal.nutrition) ?? (meal.status === "processing" ? "New scan" : "Unnamed meal");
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
  return {
    id: String(meal.meal_id),
    name: mealTitle(meal),
    date: mealDate(meal.created_at),
    calories: meal.nutrition?.total ? `About ${likelyText(meal.nutrition.total.kcal, "kcal")}` : null,
    excluded: meal.nutrition?.total ? meal.nutrition.excluded : [],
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
