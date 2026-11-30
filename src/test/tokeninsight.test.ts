import { describe, expect, it } from "vitest";
import { parseTokenInsightRating, tokenInsightSlug } from "@/lib/tokeninsight";
import { parseTokenInsightHtml } from "@/lib/tokeninsight-html.server";
import ethereumHtml from "@/lib/data/tokeninsight-ethereum.html?raw";

describe("Public TokenInsight ratings", () => {
  it("extracts the real uploaded Ethereum DOM without confusing market prices with scores", () => {
    const rating = parseTokenInsightHtml(
      `<div>BTC Rating Score: 99 /100</div>${ethereumHtml}`,
      "https://tokeninsight.com/en/coins/ethereum/rating",
    );
    expect(rating?.score).toBe(80.8);
    expect(rating?.grade).toBe("AAA");
    expect(rating?.outlook).toBe("Stable");
    expect(rating?.reviewDate).toBe("April 15, 2025");
    expect(rating?.breakdown).toEqual([
      { label: "Underlying Technology & Security", score: 77.5 },
      { label: "Token Performance", score: 63.13 },
      { label: "Ecosystem Development", score: 72.4 },
      { label: "Team, Partners & Investors", score: 95 },
      { label: "Token Economics", score: 90 },
      { label: "Roadmap & Progress", score: 90.67 },
    ]);
  });
  it("rejects verification pages and scores outside the rating container", () => {
    expect(
      parseTokenInsightHtml("<h1>Verify you are human</h1>", "https://tokeninsight.com/"),
    ).toBeNull();
    expect(
      parseTokenInsightHtml(
        '<div class="rating-score">Rating Score: 80.80 /100</div>',
        "https://tokeninsight.com/",
      ),
    ).toBeNull();
  });
  it("resolves coin-specific rating slugs", () => {
    expect(tokenInsightSlug("ETH-USD", "Ethereum USD")).toBe("ethereum");
    expect(tokenInsightSlug("BTC-USD", "Bitcoin USD")).toBe("bitcoin");
    expect(tokenInsightSlug("BNB-USD", "BNB USD")).toBe("binance-coin");
  });
  it("extracts Ethereum's published grade, scores and review date", () => {
    const rating = parseTokenInsightRating(
      "Ethereum (ETH) Rating AAA Stable Rating Methodology Last Rating Review: April 15, 2025 Ethereum (ETH) Rating Breakdown Rating Score: 80.80 /100 Underlying Technology & Security 77.50% Token Performance 63.13% Ecosystem Development 72.40% Team, Partners & Investors 95.00% Token Economics 90.00% Roadmap & Progress 90.67%",
      "https://tokeninsight.com/en/coins/ethereum/rating",
    );
    expect(rating?.grade).toBe("AAA");
    expect(rating?.score).toBe(80.8);
    expect(rating?.reviewDate).toBe("April 15, 2025");
    expect(rating?.breakdown.map((item) => item.score)).toEqual([77.5, 63.13, 72.4, 95, 90, 90.67]);
  });
  it("does not invent ratings for ungraded or blocked pages", () => {
    expect(
      parseTokenInsightRating("Access denied ETH $2000", "https://tokeninsight.com/"),
    ).toBeNull();
    expect(
      parseTokenInsightRating("Rating Score: 150 /100", "https://tokeninsight.com/"),
    ).toBeNull();
  });
});
