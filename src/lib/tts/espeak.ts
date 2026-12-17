import init from "@echogarden/espeak-ng-emscripten";
import dataUrl from "@echogarden/espeak-ng-emscripten/espeak-ng.data?url";

async function create() {
  const data = await (await fetch(dataUrl)).arrayBuffer();
  const module = await init({ getPreloadedPackage: () => data });
  const worker = new module.eSpeakNGWorker();
  return (text: string, lang: string) => {
    if (worker.set_voice("", lang) !== 0) throw new Error("Langue eSpeak indisponible : " + lang);
    const { ptr } = worker.convert_to_phonemes(text, true);
    const heap = module.HEAPU8;
    const ipa = new TextDecoder().decode(heap.subarray(ptr, heap.indexOf(0, ptr)));
    return ipa.replace(/[_-]/g, "").replace(/\s*\|\s*/g, ", ").trim() + (text.match(/[.!?]$/)?.[0] || ".");
  };
}
let ready: ReturnType<typeof create> | undefined;
export async function phones(text: string, lang: string) {
  return (await (ready ??= create()))(text, lang);
}
