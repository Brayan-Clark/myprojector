declare module "@echogarden/espeak-ng-emscripten" {
  export default function init(options: { getPreloadedPackage: () => ArrayBuffer }): Promise<{
    HEAPU8: Uint8Array;
    eSpeakNGWorker: new () => {
      set_voice(name: string, lang: string): number;
      convert_to_phonemes(text: string, ipa: boolean): { ptr: number };
    };
  }>;
}
