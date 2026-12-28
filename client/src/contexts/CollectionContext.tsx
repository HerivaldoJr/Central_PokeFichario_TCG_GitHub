import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { BinderShelf, CardCondition, CardDetail, CardEntry, MarketPreference, VariantKey } from "../lib/card-types";
import {
  addToCollection,
  loadCollection,
  loadMarketPreference,
  mergeCollections,
  removeEntry,
  saveCollection,
  saveMarketPreference,
  setEntryQuantity,
  updateEntryMeta,
} from "../lib/collection";

interface CollectionContextValue {
  entries: CardEntry[];
  marketPref: MarketPreference;
  setMarketPref: (pref: MarketPreference) => void;
  addCard: (
    card: CardDetail,
    variant: VariantKey,
    options?: { shelf?: BinderShelf; condition?: CardCondition; paidBrl?: number; askingBrl?: number },
  ) => void;
  setQuantity: (key: string, quantity: number) => void;
  updateMeta: (
    key: string,
    patch: Partial<Pick<CardEntry, "shelf" | "condition" | "paidBrl" | "askingBrl" | "notes">>,
  ) => void;
  removeCard: (key: string) => void;
  importEntries: (incoming: CardEntry[]) => void;
}

const CollectionContext = createContext<CollectionContextValue | null>(null);

export function CollectionProvider({ children }: { children: ReactNode }) {
  const [entries, setEntries] = useState<CardEntry[]>(() => loadCollection());
  const [marketPref, setMarketPrefState] = useState<MarketPreference>(() => loadMarketPreference());

  useEffect(() => {
    try {
      saveCollection(entries);
    } catch (error) {
      console.error(error);
    }
  }, [entries]);

  const setMarketPref = useCallback((pref: MarketPreference) => {
    setMarketPrefState(pref);
    saveMarketPreference(pref);
  }, []);

  const addCard = useCallback(
    (
      card: CardDetail,
      variant: VariantKey,
      options?: { shelf?: BinderShelf; condition?: CardCondition; paidBrl?: number; askingBrl?: number },
    ) => {
      setEntries((current) => addToCollection(current, card, variant, options));
    },
    [],
  );

  const setQuantity = useCallback((key: string, quantity: number) => {
    setEntries((current) => setEntryQuantity(current, key, quantity));
  }, []);

  const updateMeta = useCallback(
    (key: string, patch: Partial<Pick<CardEntry, "shelf" | "condition" | "paidBrl" | "askingBrl" | "notes">>) => {
      setEntries((current) => updateEntryMeta(current, key, patch));
    },
    [],
  );

  const removeCard = useCallback((key: string) => {
    setEntries((current) => removeEntry(current, key));
  }, []);

  const importEntries = useCallback((incoming: CardEntry[]) => {
    setEntries((current) => mergeCollections(current, incoming));
  }, []);

  const value = useMemo(
    () => ({ entries, marketPref, setMarketPref, addCard, setQuantity, updateMeta, removeCard, importEntries }),
    [entries, marketPref, setMarketPref, addCard, setQuantity, updateMeta, removeCard, importEntries],
  );

  return <CollectionContext.Provider value={value}>{children}</CollectionContext.Provider>;
}

export function useCollection(): CollectionContextValue {
  const value = useContext(CollectionContext);
  if (!value) throw new Error("useCollection precisa estar dentro de CollectionProvider");
  return value;
}
