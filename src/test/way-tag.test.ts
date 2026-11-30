import { describe, expect, it } from "vitest";
import { directionFor } from "@/components/app/way-tag";

describe("transfer From/To picker", () => {
  it("keeps exchange ↔ My Wallet internal", () =>
    expect(directionFor("EXCHANGE", "MY_WALLET")).toBe("INTERNAL"));
  it("adds airdrops received in My Wallet", () =>
    expect(directionFor("AIRDROP", "MY_WALLET")).toBe("IN"));
  it("removes coins sent to another wallet", () =>
    expect(directionFor("MY_WALLET", "OTHER_WALLET")).toBe("OUT"));
});
