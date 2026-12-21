// v3 fournit les contenus, mais regroupe parfois plusieurs classes dans un
// même groupe. La v2 publie la classe de chaque trimestre, suffixe compris.
export function quarterLabels(rows: unknown): Record<string, string> {
  const labels: Record<string, string> = {};
  if (Array.isArray(rows)) for (const row of rows) {
    const title = row?.quarterly_group?.name;
    if (typeof row?.id === "string" && /^\d{4}-\d{2}[\w-]*$/.test(row.id)
      && typeof title === "string" && title.trim()) labels[row.id] = title.trim();
  }
  return labels;
}

export async function fetchQuarterLabels(lang: string) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6000);
  try {
    const url = "https://sabbath-school.adventech.io/api/v2/" + encodeURIComponent(lang) + "/quarterlies/index.json";
    const response = await fetch(url, { signal: controller.signal });
    return response.ok ? quarterLabels(await response.json()) : {};
  } catch { return {}; }
  finally { clearTimeout(timeout); }
}

export function regroup(groups: any[], labels: Record<string, string>) {
  const result = new Map<string, any[]>();
  for (const group of groups || []) {
    for (const resource of group?.resources || []) {
      const key = String(resource?.index || "").split("/").pop() || resource?.name;
      const title = Object.prototype.hasOwnProperty.call(labels, key) ? labels[key] : String(group.title || "").trim();
      if (!result.has(title)) result.set(title, []);
      result.get(title)!.push(resource);
    }
  }
  return Array.from(result, ([title, resources]) => ({ title, resources }));
}
