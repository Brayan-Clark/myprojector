import { getSlides, type SplitOptions } from "../slides";
import type { SpeechItem } from "./selection";
import { slideTextForSpeech } from "./speech";

export type ReadingRange = "slide" | "remaining" | "whole" | "book" | "bookRemaining";
export interface ReadingStep { item: SpeechItem; index: number; text: string }

/** Conserve les indices de projection même si une diapo ne contient qu'un numéro. */
export function* readingSteps(item: SpeechItem, index: number, range: ReadingRange, split?: SplitOptions,
  chapters: SpeechItem[] = []): Generator<ReadingStep> {
  const book = range === "book" || range === "bookRemaining";
  const items = book ? chapters.filter(c => c.version === item.version && c.book === item.book) : [item];
  const start = range === "bookRemaining" ? items.findIndex(c => c.number === item.number) : 0;
  if (start < 0 || !items.length) throw new Error("Livre introuvable dans cette version.");
  for (let chapter = start; chapter < items.length; chapter++) {
    const current = items[chapter];
    const slides = getSlides(current, split);
    const first = chapter === start && range !== "whole" && range !== "book" ? index : 0;
    for (let i = first; i < slides.length; i++) {
      const text = slideTextForSpeech(slides[i].split("\n"));
      if (text) yield { item: current, index: i, text };
      if (range === "slide") return;
    }
  }
}
