import type { BinderShelf, CardCondition, CardDetail, CardEntry, CardSnapshot, FxRates, MarketPreference, VariantKey } from "./card-types";
import { priceFor } from "./pricing";

const STORAGE_KEY = "pokefichario.collection.v1";
const PREF_KEY = "pokefichario.market_pref.v1";
const SCHEMA_VERSION = 1;

export const CONDITION_LABELS: CardCondition[] = ["NM", "M", "LP", "MP", "HP", "DMG", "Graduada"];

export function loadMarketPreference(): MarketPreference {
  try {
    const raw = localStorage.getItem(PREF_KEY);
    return raw === "tcgplayer" ? "tcgplayer" : "cardmarket";
  } catch {
    return "cardmarket";
  }
}

export function saveMarketPreference(pref: MarketPreference): void {
  try {
    localStorage.setItem(PREF_KEY, pref);
  } catch {
    // ignore storage errors
  }
}

export function snapshotCard(card: CardDetail): CardSnapshot {
  return {
    id: card.id,
    localId: card.localId,
    name: card.name,
    image: card.image,
    set: card.set,
    rarity: card.rarity,
    language: card.language,
    game: card.game ?? "pokemon",
    usdHint: card.usdHint,
    variants: card.variants,
    variants_detailed: card.variants_detailed,
    pricing: card.pricing,
  };
}

function validEntry(value: unknown): value is CardEntry {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<CardEntry>;
  return Boolean(
    typeof item.key === "string" &&
      item.card &&
      typeof item.card.id === "string" &&
      typeof item.card.name === "string" &&
      typeof item.variant === "string" &&
      Number.isInteger(item.quantity) &&
      (item.quantity ?? 0) > 0,
  );
}

export function loadCollection(): CardEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { schemaVersion?: number; entries?: unknown };
    if (parsed.schemaVersion !== SCHEMA_VERSION || !Array.isArray(parsed.entries)) return [];
    return parsed.entries.filter(validEntry).map((e) => ({
      ...e,
      shelf: e.shelf ?? "colecao",
      condition: e.condition ?? "NM",
    }));
  } catch {
    return [];
  }
}

export function saveCollection(entries: CardEntry[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ schemaVersion: SCHEMA_VERSION, entries }));
  } catch {
    throw new Error("O navegador não conseguiu salvar mais dados. Exporte um backup ou libere espaço.");
  }
}

export function addToCollection(
  entries: CardEntry[],
  card: CardDetail,
  variant: VariantKey,
  options?: { shelf?: BinderShelf; condition?: CardCondition; paidBrl?: number; askingBrl?: number },
): CardEntry[] {
  const shelf = options?.shelf ?? "colecao";
  const snapshot = snapshotCard(card);
  const key = `${shelf}:${card.game ?? "pokemon"}:${card.language}:${card.id}:${variant}`;
  const existing = entries.find((entry) => entry.key === key);
  if (existing) {
    return entries.map((entry) =>
      entry.key === key
        ? {
            ...entry,
            card: snapshot,
            quantity: entry.quantity + 1,
            condition: options?.condition ?? entry.condition ?? "NM",
            paidBrl: options?.paidBrl ?? entry.paidBrl,
            askingBrl: options?.askingBrl ?? entry.askingBrl,
          }
        : entry,
    );
  }
  return [
    ...entries,
    {
      key,
      card: snapshot,
      variant,
      quantity: 1,
      addedAt: new Date().toISOString(),
      shelf,
      condition: options?.condition ?? "NM",
      paidBrl: options?.paidBrl,
      askingBrl: options?.askingBrl,
    },
  ];
}

export function setEntryQuantity(entries: CardEntry[], key: string, quantity: number): CardEntry[] {
  if (quantity <= 0) return entries.filter((entry) => entry.key !== key);
  return entries.map((entry) => (entry.key === key ? { ...entry, quantity } : entry));
}

export function updateEntryMeta(
  entries: CardEntry[],
  key: string,
  patch: Partial<Pick<CardEntry, "shelf" | "condition" | "paidBrl" | "askingBrl" | "notes">>,
): CardEntry[] {
  return entries.map((entry) => (entry.key === key ? { ...entry, ...patch } : entry));
}

export function removeEntry(entries: CardEntry[], key: string): CardEntry[] {
  return entries.filter((entry) => entry.key !== key);
}

export function exportCollection(entries: CardEntry[]): string {
  return JSON.stringify(
    { app: "PokéFichário Pro", schemaVersion: SCHEMA_VERSION, exportedAt: new Date().toISOString(), entries },
    null,
    2,
  );
}

export function exportCollectionCsv(entries: CardEntry[], rates?: FxRates, pref: MarketPreference = "cardmarket"): string {
  const esc = (v: string | number | undefined) => {
    const s = typeof v === "number" ? v.toFixed(2).replace(".", ",") : String(v ?? "");
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = ["Estante", "Jogo", "Coleção", "Número", "Nome", "Variante", "Condição", "Qtd", "Unitário R$", "Total R$", "Fonte"];
  const rows = entries.map((e) => {
    const est = priceFor(e.card, e.variant, rates, pref);
    const unit = e.askingBrl ?? est?.brlAmount;
    const total = unit !== undefined ? unit * e.quantity : undefined;
    return [
      e.shelf ?? "colecao",
      e.card.game ?? "pokemon",
      e.card.set?.name ?? e.card.id,
      e.card.localId,
      e.card.name,
      e.variant,
      e.condition ?? "NM",
      String(e.quantity),
      unit,
      total,
      est?.source ?? "",
    ]
      .map(esc)
      .join(";");
  });
  return "\uFEFF" + [header.join(";"), ...rows].join("\r\n");
}

export function parseCollectionImport(text: string): CardEntry[] {
  let parsed: { schemaVersion?: number; entries?: unknown };
  try {
    parsed = JSON.parse(text) as { schemaVersion?: number; entries?: unknown };
  } catch {
    throw new Error("Esse arquivo não parece ser um JSON válido.");
  }
  if (parsed.schemaVersion !== SCHEMA_VERSION || !Array.isArray(parsed.entries)) {
    throw new Error("O arquivo não é um backup reconhecido do PokéFichário.");
  }
  const entries = parsed.entries.filter(validEntry).map((e) => ({
    ...e,
    shelf: e.shelf ?? "colecao",
    condition: e.condition ?? "NM",
  }));
  if (entries.length === 0 && parsed.entries.length > 0) {
    throw new Error("Não encontrei cartas válidas nesse backup.");
  }
  return entries;
}

export function mergeCollections(current: CardEntry[], imported: CardEntry[]): CardEntry[] {
  const merged = new Map(current.map((entry) => [entry.key, entry]));
  for (const entry of imported) {
    const previous = merged.get(entry.key);
    merged.set(
      entry.key,
      previous
        ? { ...previous, card: entry.card, quantity: previous.quantity + entry.quantity }
        : entry,
    );
  }
  return [...merged.values()];
}
