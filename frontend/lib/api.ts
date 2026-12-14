import type { Category, Template } from "@/types/template";

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/+$/, "") ||
  "http://localhost:8000";

async function fetchJson<T>(path: string): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: "GET",
    headers: {
      Accept: "application/json",
    },
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(`API request failed (${response.status}): ${path}`);
  }

  return response.json() as Promise<T>;
}

export async function fetchCategories(featuredOnly = false): Promise<Category[]> {
  const query = featuredOnly ? "?featured_only=true" : "";
  return fetchJson<Category[]>(`/api/v1/categories${query}`);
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
  return fetchJson<Template[]>(`/api/v1/templates${qs ? `?${qs}` : ""}`);
}

export async function fetchTemplateById(templateId: string): Promise<Template> {
  return fetchJson<Template>(`/api/v1/templates/${encodeURIComponent(templateId)}`);
}
