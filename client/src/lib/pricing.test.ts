import { describe, expect, it } from "vitest";
import { extractOCRClues } from "./ocr";
import type { CardCandidate, CardDetail, FxRates } from "./card-types";
import { exportCollectionCsv } from "./collection";
import { priceFor, suggestedSalePrice } from "./pricing";
import { parseQueryInput, scoreCandidate } from "./tcg";
import { compareMultiArt, selectPrimaryMatches, type MultiArtFingerprint, type RefArtFingerprint } from "./vision";
import { packNibbleVector, quantizeVectorFromRgba, unpackNibbleVector } from "./vision-math";

const rates: FxRates = {
  EURBRL: { bid: 6, timestamp: "2026-12-27T10:00:00Z" },
  USDBRL: { bid: 5, timestamp: "2026-12-27T10:00:00Z" },
  JPYBRL: { bid: 0.035, timestamp: "2026-12-27T10:00:00Z" },
  fetchedAt: Date.now(),
};

const card: CardDetail = {
  id: "me04-054",
  name: "Skuntank",
  localId: "054",
  language: "pt",
  game: "pokemon",
  variants: { normal: true, reverse: true },
  pricing: {
    cardmarket: { unit: "EUR", updated: "2026-12-27T10:00:00Z", trend: 0.02, avg7: 0.07, avg30: 0.05, "trend-holo": 0.09 },
    tcgplayer: {
      unit: "USD",
      updated: "2026-12-27T10:00:00Z",
      normal: { marketPrice: 0.07 },
      "reverse-holofoil": { marketPrice: 0.16 },
    },
  },
};

describe("priceFor", () => {
  it("converts Cardmarket trend to BRL by default and exposes TCGplayer + 7d/30d trend", () => {
    const estimate = priceFor(card, "normal", rates, "cardmarket");
    expect(estimate).toMatchObject({ source: "Cardmarket", sourceCurrency: "EUR", sourceAmount: 0.02 });
    expect(estimate?.brlAmount).toBeCloseTo(0.12);
    expect(estimate?.altSource?.source).toBe("TCGplayer");
    expect(estimate?.trend?.pct7vs30).toBeCloseTo(40);
  });

  it("supports TCGplayer preference as primary source", () => {
    const estimate = priceFor(card, "reverse", rates, "tcgplayer");
    expect(estimate).toMatchObject({ source: "TCGplayer", sourceCurrency: "USD", sourceAmount: 0.16 });
    expect(estimate?.brlAmount).toBeCloseTo(0.8);
    expect(estimate?.altSource?.source).toBe("Cardmarket");
  });

  it("rounds suggested sale price to 0.50 BRL floor", () => {
    expect(suggestedSalePrice(0.12)).toBe(0.5);
    expect(suggestedSalePrice(12.37)).toBe(12.5);
  });
});

describe("extractOCRClues and query parsing", () => {
  it("handles Portuguese Pokémon card OCR with ESTÁGIO 1 and 054/086", () => {
    const clues = extractOCRClues(
      "ESTÁGIO 1\nSkuntank PS 110\nEvolui de Stunky\nChute Traseiro 40\n054/086",
      "ESTÁGIO 1\nSkuntank",
      "J CRIm 054/086",
    );
    expect(clues).toEqual({ name: "Skuntank", collectorNumber: "054", collectorTotal: "086" });
  });

  it("parses 054/086 and prioritizes matching official cardCount in candidate ranking", () => {
    const parsed = parseQueryInput("Skuntank 054/086");
    expect(parsed).toMatchObject({ cleanTerm: "Skuntank", collectorNumber: "54", collectorTotal: 86 });

    const exact: CardCandidate = {
      id: "me04-054",
      localId: "054",
      name: "Skuntank",
      language: "pt",
      image: "https://assets.tcgdex.net/pt/me/me04/054",
      set: { id: "me04", name: "Caos Ascendente", cardCount: { official: 86, total: 122 } },
    };
    const other: CardCandidate = {
      id: "xy2-55",
      localId: "55",
      name: "Skuntank",
      language: "pt",
      set: { id: "xy2", name: "Flashfire", cardCount: { official: 106, total: 109 } },
    };
    expect(scoreCandidate(exact, "Skuntank", "054", 86)).toBeGreaterThan(scoreCandidate(other, "Skuntank", "054", 86));
  });
});

describe("collection CSV export", () => {
  it("exports PT-BR semicolon CSV with decimal commas", () => {
    const csv = exportCollectionCsv(
      [{ key: "k1", card, variant: "normal", quantity: 2, addedAt: "2026-12-27T00:00:00Z", shelf: "colecao", condition: "NM" }],
      rates,
      "cardmarket",
    );
    expect(csv).toContain("Skuntank");
    expect(csv).toContain("0,12;0,24;Cardmarket");
  });
});

describe("selectPrimaryMatches", () => {
  const make = (id: string, visualScore: number, matchReason?: string): CardCandidate => ({
    id,
    localId: "054",
    name: "Skuntank",
    language: "pt",
    visualScore,
    matchReason,
  });

  it("isolates single 100% match and hides low-similarity cards under alternatives", () => {
    const res = selectPrimaryMatches([make("me04-054", 100), make("sm5-76", 37), make("swsh2-115", 26)]);
    expect(res.isExact).toBe(true);
    expect(res.primary.map((c) => c.id)).toEqual(["me04-054"]);
    expect(res.alternatives.map((c) => c.id)).toEqual(["sm5-76", "swsh2-115"]);
  });

  it("keeps visual twins when both have near-identical high artwork similarity", () => {
    const res = selectPrimaryMatches([make("me04-054", 95), make("sv8-054", 90), make("xy2-55", 20)]);
    expect(res.isExact).toBe(true);
    expect(res.primary.map((c) => c.id)).toEqual(["me04-054", "sv8-054"]);
    expect(res.alternatives.map((c) => c.id)).toEqual(["xy2-55"]);
  });

  it("returns all candidates when no strong visual winner is found", () => {
    const res = selectPrimaryMatches([make("a-1", 45), make("b-2", 40)]);
    expect(res.isExact).toBe(false);
    expect(res.primary).toHaveLength(2);
    expect(res.alternatives).toHaveLength(0);
  });

  it("scores multi-crop match using tight/wide/full-art windows", () => {
    const zeros = new Int8Array(288);
    const matching = new Int8Array(288).fill(3);
    const captured: MultiArtFingerprint = {
      std: zeros,
      tight: matching,
      wide: zeros,
      full: zeros,
    };
    const ref: RefArtFingerprint = {
      std: matching,
      full: zeros,
    };
    expect(compareMultiArt(captured, ref)).toBe(100);
  });

  it("packs and unpacks 288-dim perceptual vectors into 144 bytes losslessly", () => {
    const vec = new Int8Array(288);
    for (let i = 0; i < 288; i++) vec[i] = (i % 16) - 8;
    const packed = packNibbleVector(vec);
    expect(packed.length).toBe(144);
    const unpacked = unpackNibbleVector(packed, 0);
    expect(Array.from(unpacked)).toEqual(Array.from(vec));

    const rgba = new Uint8ClampedArray(96 * 64 * 4);
    for (let i = 0; i < rgba.length; i += 4) {
      rgba[i] = (i * 7) % 240;
      rgba[i + 1] = (i * 3) % 220;
      rgba[i + 2] = (i * 11) % 230;
      rgba[i + 3] = 255;
    }
    const q = quantizeVectorFromRgba(rgba, 96, 64);
    expect(q.length).toBe(288);
  });
});
