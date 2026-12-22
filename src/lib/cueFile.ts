type Target = { collection: string; filename: string; slides: number };

export function readCues(raw: string, target: Target): number[] {
  if (raw.length > 65536) throw Error("Fichier de repères trop volumineux.");
  const file = JSON.parse(raw);
  if (
    file?.kind !== "myprojector.cues" ||
    file.version !== 1 ||
    file.collection !== target.collection ||
    file.filename !== target.filename ||
    file.slides !== target.slides
  ) {
    throw Error("Choisissez la même piste et le même découpage de diapos.");
  }
  const times = file.times;
  if (
    !Array.isArray(times) ||
    !times.length ||
    times.length > target.slides ||
    times.some(
      (v, i) =>
        !Number.isFinite(v) ||
        v < 0 ||
        v > 86400 ||
        (i > 0 && v <= times[i - 1]),
    )
  )
    throw Error("Repères invalides.");
  return times;
}

export async function exchangeCues(
  target: Target,
  times: number[],
  exporting: boolean,
) {
  const [{ save, open, confirm }, { invoke }] = await Promise.all([
    import("@tauri-apps/plugin-dialog"),
    import("@tauri-apps/api/core"),
  ]);
  const filters = [{ name: "Repères MyProjector", extensions: ["json"] }];
  if (exporting) {
    const path = await save({
      filters,
      defaultPath: target.collection + "-" + target.filename + ".json",
    });
    if (path)
      await invoke("save_playlist_file", {
        path,
        content: JSON.stringify({
          kind: "myprojector.cues",
          version: 1,
          ...target,
          times,
        }),
      });
    return;
  }
  const path = await open({ filters, multiple: false });
  if (!path) return;
  const next = readCues(
    await invoke<string>("read_playlist_file", { path }),
    target,
  );
  if (
    times.length &&
    !(await confirm("Remplacer les repères de cette piste ?"))
  )
    return;
  return next;
}
