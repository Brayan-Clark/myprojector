export function youtubeId(input: string) {
  const value = input.trim();
  const valid = /^[a-zA-Z0-9_-]{11}$/;
  if (valid.test(value)) return value;
  try {
    const url = new URL(
      /^https?:\/\//i.test(value) ? value : "https://" + value,
    );
    const host = url.hostname.replace(/^(www|m|music)\./, "");
    const [, route, id] = url.pathname.split("/");
    const candidate =
      host === "youtu.be"
        ? route
        : host === "youtube.com" || host === "youtube-nocookie.com"
          ? route === "watch"
            ? url.searchParams.get("v")
            : ["shorts", "live", "embed"].includes(route)
              ? id
              : null
          : null;
    return candidate && valid.test(candidate) ? candidate : null;
  } catch {
    return null;
  }
}

export function webUrl(input: string) {
  const value = input.trim();
  try {
    const url = new URL(/^[a-z]+:/i.test(value) ? value : "https://" + value);
    return url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      url.hostname.includes(".")
      ? url.href
      : null;
  } catch {
    return null;
  }
}

type Row = { type?: string; lyrics?: string; youtubeSource?: string };

export function temporaryVideo(item: Row) {
  return (
    item.type === "video" &&
    !!item.youtubeSource &&
    /[/\\]media[/\\]agenda-[a-f0-9]{32}\.mp4$/.test(item.lyrics || "")
  );
}

export function unusedDownloads(removed: Row[], remaining: Row[]) {
  const used = new Set(remaining.map((row) => row.lyrics));
  return Array.from(
    new Set(
      removed
        .filter(temporaryVideo)
        .map((row) => row.lyrics!)
        .filter((path) => !used.has(path)),
    ),
  );
}

export function onlineBackup<T extends Row>(row: T) {
  return temporaryVideo(row)
    ? { ...row, type: "youtube", lyrics: row.youtubeSource, number: "📺" }
    : row;
}
