import type { Category, Template } from "@/types/template";
import fallbackCategories from "@/data/categories.json";
import fallbackTemplates from "@/data/templates.json";

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/+$/, "") ||
  "http://localhost:8000";

const REQUEST_TIMEOUT_MS = 3500;

async function fetchJson<T>(path: string): Promise<T> {
  const controller =
    typeof AbortController !== "undefined" ? new AbortController() : undefined;
  const timeoutId = controller
    ? setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
    : undefined;

  try {
    const response = await fetch(`${API_BASE_URL}${path}`, {
      method: "GET",
      headers: {
        Accept: "application/json",
      },
      cache: "no-store",
      signal: controller?.signal,
    });

    if (!response.ok) {
      throw new Error(`API request failed (${response.status}): ${path}`);
    }

    return (await response.json()) as T;
  } finally {
    if (timeoutId !== undefined) {
      clearTimeout(timeoutId);
    }
  }
}

export async function fetchCategories(featuredOnly = false): Promise<Category[]> {
  const query = featuredOnly ? "?featured_only=true" : "";
  try {
    return await fetchJson<Category[]>(`/api/v1/categories${query}`);
  } catch {
    const categories = fallbackCategories as Category[];
    return featuredOnly ? categories.filter((c) => c.featured) : categories;
  }
}

export const ARCHIVED_TEMPLATE_IDS = new Set([
  "vows-trio",
  "heart-full-of-memories",
  "memory-carousel",
  "polaroid-dump",
  "polaroid-memories",
  "storybook-scrapbook",
  "torn-memories",
  "nocturne-collage",
  "beige-grid",
]);

export const TOP_PRIORITY_TEMPLATE_IDS = [
  "recap-collage-2027",
  "corridor-2027",
  "tunnel-2026",
  "now-streaming",
  "camera-rewind",
  "life-in-slices",
  "this-is-your-sign",
  "lyric-story",
  "life-in-365",
  "memory-orbit",
  "summer-evening",
  "date-calendar",
  "polaroid-flip",
  "bw-to-color-grid",
  "year-in-grid",
];

const PRIORITY_RANK = new Map(
  TOP_PRIORITY_TEMPLATE_IDS.map((id, idx) => [id, idx])
);

export function sortPublishedTemplates(list: Template[]): Template[] {
  return list
    .filter(isPublishedTemplate)
    .sort((a, b) => {
      const ra = PRIORITY_RANK.get(a.id) ?? 999;
      const rb = PRIORITY_RANK.get(b.id) ?? 999;
      return ra - rb;
    });
}

export function isPublishedTemplate(t: Template): boolean {
  return (
    !ARCHIVED_TEMPLATE_IDS.has(t.id) &&
    !(t as Template & { archived?: boolean }).archived
  );
}

export async function fetchTemplates(params?: {
  occasion?: string;
  trending?: boolean;
}): Promise<Template[]> {
  const search = new URLSearchParams();
  if (params?.occasion) search.set("occasion", params.occasion);
  if (params?.trending !== undefined) {
    search.set("trending", String(params.trending));
  }
  const qs = search.toString();
  try {
    const list = await fetchJson<Template[]>(
      `/api/v1/templates${qs ? `?${qs}` : ""}`
    );
    return sortPublishedTemplates(list);
  } catch {
    let templates = sortPublishedTemplates(fallbackTemplates as Template[]);
    if (params?.occasion) {
      templates = templates.filter((t) => t.occasion === params.occasion);
    }
    if (params?.trending !== undefined) {
      templates = templates.filter((t) => t.is_trending === params.trending);
    }
    return templates;
  }
}

export async function fetchTemplateById(templateId: string): Promise<Template> {
  try {
    return await fetchJson<Template>(
      `/api/v1/templates/${encodeURIComponent(templateId)}`
    );
  } catch {
    const match = (fallbackTemplates as Template[]).find(
      (t) => t.id === templateId
    );
    if (match) {
      return match;
    }
    throw new Error(`Template not found: ${templateId}`);
  }
}
