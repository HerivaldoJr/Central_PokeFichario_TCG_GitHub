import type {
  CardDetail,
  CardPricing,
  CardSnapshot,
  FxRates,
  MarketPreference,
  PriceEstimate,
  PriceRecord,
  TrendInfo,
  VariantKey,
} from "./card-types";

const FX_URL = "https://economia.awesomeapi.com.br/json/last/EUR-BRL,USD-BRL,JPY-BRL";
const FX_STORAGE_KEY = "pokefichario.fx.v2";
const FX_TTL = 60 * 60 * 1000;
const FALLBACK_FX: FxRates = {
  EURBRL: { bid: 5.6, timestamp: "Reserva offline" },
  USDBRL: { bid: 5.0, timestamp: "Reserva offline" },
  JPYBRL: { bid: 0.033, timestamp: "Reserva offline" },
  fetchedAt: 0,
  fallback: true,
};

function record(value: unknown): PriceRecord | undefined {
  return value && typeof value === "object" ? (value as PriceRecord) : undefined;
}

function numberValue(value: unknown): number | undefined {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

function textValue(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function parseRate(value: unknown): FxRates["EURBRL"] {
  const item = record(value);
  const bid = item ? numberValue(item.bid) : undefined;
  if (!item || !bid) return undefined;
  const timestamp = textValue(item.create_date) ?? textValue(item.timestamp) ?? new Date().toISOString();
  return { bid, timestamp };
}

function readSavedRates(): FxRates | undefined {
  try {
    const raw = localStorage.getItem(FX_STORAGE_KEY);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as FxRates;
    return parsed && typeof parsed.fetchedAt === "number" ? parsed : undefined;
  } catch {
    return undefined;
  }
}

export async function getFxRates(force = false): Promise<FxRates> {
  const saved = typeof window !== "undefined" ? readSavedRates() : undefined;
  if (!force && saved && Date.now() - saved.fetchedAt < FX_TTL) return saved;

  try {
    const response = await fetch(FX_URL, { headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error(`AwesomeAPI respondeu ${response.status}`);
    const raw = (await response.json()) as Record<string, unknown>;
    const rates: FxRates = {
      EURBRL: parseRate(raw.EURBRL) ?? FALLBACK_FX.EURBRL,
      USDBRL: parseRate(raw.USDBRL) ?? FALLBACK_FX.USDBRL,
      JPYBRL: parseRate(raw.JPYBRL) ?? FALLBACK_FX.JPYBRL,
      fetchedAt: Date.now(),
    };
    if (typeof window !== "undefined") localStorage.setItem(FX_STORAGE_KEY, JSON.stringify(rates));
    return rates;
  } catch {
    return saved ? { ...saved, stale: true } : { ...FALLBACK_FX, fetchedAt: Date.now() };
  }
}

function variantMarket(card: CardDetail | CardSnapshot, variant: VariantKey): CardPricing | undefined {
  const variants = card.variants_detailed ?? [];
  const normalized = variant.toLowerCase();
  const match = variants.find((item) => (item.type ?? "").toLowerCase() === normalized);
  return match?.pricing;
}

function readCardmarket(card: CardDetail | CardSnapshot, variant: VariantKey) {
  const variantPricing = variantMarket(card, variant);
  const cm = record(variantPricing?.cardmarket) ?? record(card.pricing?.cardmarket);
  if (!cm) return undefined;
  const isFoil = variant === "holo" || variant === "reverse";
  const amount = isFoil
    ? numberValue(cm["trend-holo"]) ?? numberValue(cm["avg-holo"]) ?? numberValue(cm["avg7-holo"]) ?? numberValue(cm.trend) ?? numberValue(cm.avg)
    : numberValue(cm.trend) ?? numberValue(cm.avg) ?? numberValue(cm.avg7) ?? numberValue(cm.avg30);

  const avg7 = isFoil ? numberValue(cm["avg7-holo"]) ?? numberValue(cm.avg7) : numberValue(cm.avg7);
  const avg30 = isFoil ? numberValue(cm["avg30-holo"]) ?? numberValue(cm.avg30) : numberValue(cm.avg30);
  const trend: TrendInfo | undefined =
    avg7 && avg30 ? { avg7, avg30, pct7vs30: ((avg7 - avg30) / avg30) * 100 } : avg7 || avg30 ? { avg7, avg30 } : undefined;

  if (!amount) return { trend };
  return {
    source: "Cardmarket" as const,
    sourceCurrency: "EUR" as const,
    amount,
    updated: textValue(cm.updated),
    trend,
  };
}

function readTcgplayer(card: CardDetail | CardSnapshot, variant: VariantKey) {
  const variantPricing = variantMarket(card, variant);
  const tp = record(variantPricing?.tcgplayer) ?? record(card.pricing?.tcgplayer);
  if (!tp) return undefined;

  const playerKey =
    variant === "reverse"
      ? "reverse-holofoil"
      : variant === "holo"
        ? "holofoil"
        : variant === "firstEdition"
          ? "1st-edition-holofoil"
          : "normal";

  const candidateKeys = [...new Set([playerKey, "holofoil", "normal", "reverse-holofoil", "unlimited-holofoil", "1st-edition"])];
  const playerVariant = record(tp[playerKey]) ?? candidateKeys.map((k) => record(tp[k])).find(Boolean);
  const amount =
    numberValue(playerVariant?.marketPrice) ??
    numberValue(playerVariant?.midPrice) ??
    numberValue(playerVariant?.lowPrice);

  if (!amount) return undefined;
  return {
    source: "TCGplayer" as const,
    sourceCurrency: "USD" as const,
    amount,
    updated: textValue(tp.updated) ?? textValue(playerVariant?.updated),
  };
}

export function priceFor(
  card: CardDetail | CardSnapshot,
  variant: VariantKey,
  rates?: FxRates,
  preference: MarketPreference = "cardmarket",
): PriceEstimate | undefined {
  const cm = readCardmarket(card, variant);
  const tp = readTcgplayer(card, variant);

  const cmValid = cm && "amount" in cm && typeof cm.amount === "number" ? cm : undefined;
  const primary = preference === "tcgplayer" ? tp ?? cmValid : cmValid ?? tp;
  const secondary = preference === "tcgplayer" ? cmValid : tp;

  if (!primary || !("amount" in primary) || typeof primary.amount !== "number") return undefined;

  const rate = primary.sourceCurrency === "EUR" ? rates?.EURBRL : rates?.USDBRL;
  const secRate = secondary ? (secondary.sourceCurrency === "EUR" ? rates?.EURBRL : rates?.USDBRL) : undefined;

  return {
    source: primary.source,
    sourceCurrency: primary.sourceCurrency,
    sourceAmount: primary.amount,
    brlAmount: rate ? primary.amount * rate.bid : undefined,
    sourceUpdated: primary.updated,
    fxUpdated: rate?.timestamp,
    altSource:
      secondary && "amount" in secondary && typeof secondary.amount === "number" && secondary.source !== primary.source
        ? {
            source: secondary.source,
            sourceCurrency: secondary.sourceCurrency,
            sourceAmount: secondary.amount,
            brlAmount: secRate ? secondary.amount * secRate.bid : undefined,
          }
        : undefined,
    trend: cm?.trend,
  };
}

export function suggestedSalePrice(brl?: number): number | undefined {
  if (!brl || !Number.isFinite(brl) || brl <= 0) return undefined;
  return Math.max(0.5, Math.round(brl * 2) / 2);
}

export function availableVariants(card: CardDetail | CardSnapshot): Array<{ key: VariantKey; label: string }> {
  const labels: Record<string, string> = {
    normal: "Normal",
    holo: "Holo",
    reverse: "Reverse holo",
    firstEdition: "1ª edição",
    wPromo: "Promo",
  };
  const order = ["normal", "holo", "reverse", "firstEdition", "wPromo"];
  const flags = card.variants ?? {};
  const known = order.filter((key) => flags[key]);
  const fromDetailed = (card.variants_detailed ?? [])
    .map((variant) => variant.type?.toLowerCase())
    .filter((type): type is string => Boolean(type));
  const keys = known.length ? known : [...new Set(fromDetailed)];
  const normalized = keys.length ? keys : ["normal"];
  return normalized.map((key) => ({ key, label: labels[key] ?? key.replace(/([a-z])([A-Z])/g, "$1 $2") }));
}

export function defaultVariant(card: CardDetail | CardSnapshot): VariantKey {
  const variants = availableVariants(card);
  return variants[0]?.key ?? "normal";
}

export function formatBRL(value: number): string {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
}

export function formatSourcePrice(amount: number, currency: "EUR" | "USD"): string {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency, maximumFractionDigits: 2 }).format(amount);
}

export function formatDate(value?: string): string | undefined {
  if (!value) return undefined;
  if (value === "Reserva offline") return value;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(date);
}
