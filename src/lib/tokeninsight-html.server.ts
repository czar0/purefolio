import { load } from "cheerio";
import { parseTokenInsightRating } from "./tokeninsight";
import type { AnalystRating } from "./types";

/** Select the actual rating DOM, excluding ticker prices, related coins and scripts. */
export function parseTokenInsightHtml(html: string, url: string): AnalystRating | null {
  const $ = load(html);
  $("script, style, noscript, .image-download").remove();
  const container = $(".rating-container").first();
  if (!container.length) return null;
  const text = [
    container.find(".rating-card h1").first().text(),
    container.find(".rating-card .level").first().text(),
    container.find(".rating-card .lookValue").first().text(),
    container.find(".review-time").first().text(),
    container.find(".rating-score").first().text(),
    ...container
      .find(".score-type")
      .toArray()
      .map((node) => `${$(node).find("h4").text()} ${$(node).find("b").text()}`),
  ].join(" ");
  return parseTokenInsightRating(text, url);
}
