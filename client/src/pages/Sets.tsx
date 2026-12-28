import { useEffect, useMemo, useState } from "react";
import { AlertCircle, ArrowLeft, Layers, LoaderCircle, Search } from "lucide-react";
import { toast } from "sonner";
import AppShell from "../components/AppShell";
import { CandidateCard } from "../components/CardArtwork";
import CardDetailsDialog from "../components/CardDetailsDialog";
import { useCollection } from "../contexts/CollectionContext";
import type { BinderShelf, CardCandidate, CardCondition, CardDetail, PokemonSetSummary, VariantKey } from "../lib/card-types";
import { getPokemonSetCards, getPokemonSets } from "../lib/tcg";

export default function SetsPage() {
  const { addCard } = useCollection();
  const [sets, setSets] = useState<PokemonSetSummary[]>([]);
  const [loadingSets, setLoadingSets] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("");

  const [selectedSet, setSelectedSet] = useState<PokemonSetSummary | null>(null);
  const [setCards, setSetCards] = useState<CardCandidate[]>([]);
  const [loadingCards, setLoadingCards] = useState(false);
  const [cardFilter, setCardFilter] = useState("");
  const [selectedCard, setSelectedCard] = useState<CardCandidate | null>(null);

  useEffect(() => {
    let active = true;
    setLoadingSets(true);
    getPokemonSets("pt")
      .then((list) => {
        if (active) setSets(list);
      })
      .catch((caught: unknown) => {
        if (active) setError(caught instanceof Error ? caught.message : "Não consegui carregar as coleções Pokémon.");
      })
      .finally(() => {
        if (active) setLoadingSets(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredSets = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return sets;
    return sets.filter((s) => `${s.name} ${s.id}`.toLowerCase().includes(q));
  }, [sets, filter]);

  const filteredCards = useMemo(() => {
    const q = cardFilter.trim().toLowerCase();
    if (!q) return setCards;
    return setCards.filter((c) => `${c.name} ${c.localId}`.toLowerCase().includes(q));
  }, [setCards, cardFilter]);

  const openSet = async (setSummary: PokemonSetSummary) => {
    setSelectedSet(setSummary);
    setCardFilter("");
    setLoadingCards(true);
    setError("");
    try {
      const result = await getPokemonSetCards(setSummary.id);
      setSelectedSet(result.set);
      setSetCards(result.cards);
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : "Não consegui carregar as cartas desta coleção.");
    } finally {
      setLoadingCards(false);
    }
  };

  const handleAdd = (
    detail: CardDetail,
    variant: VariantKey,
    options?: { shelf?: BinderShelf; condition?: CardCondition },
  ) => {
    addCard(detail, variant, options);
    toast.success(`${detail.name} adicionada (${options?.shelf === "wishlist" ? "Wishlist" : options?.shelf === "venda" ? "Venda" : "Fichário"}).`);
    setSelectedCard(null);
  };

  return (
    <AppShell>
      <div className="page-heading">
        <div>
          <span className="eyebrow">
            <Layers size={13} /> EXPLORADOR DE EXPANSÕES (PT-BR)
          </span>
          <h1>{selectedSet ? selectedSet.name : "Coleções oficiais Pokémon TCG"}</h1>
          <p>
            {selectedSet
              ? `${setCards.length} carta(s) carregada(s) em ${selectedSet.name}. Clique em qualquer carta para ver preço EUR/USD → BRL.`
              : "Navegue pelas expansões oficiais (Escarlate e Violeta, Megaevolução / Caos Ascendente, Espada e Escudo, Clássicas) com numeração oficial."}
          </p>
        </div>
        {selectedSet && (
          <button
            type="button"
            className="button-secondary"
            onClick={() => {
              setSelectedSet(null);
              setSetCards([]);
              setError("");
            }}
          >
            <ArrowLeft size={16} /> Todas as coleções
          </button>
        )}
      </div>

      {!selectedSet ? (
        <>
          <div className="collection-filter sets-filter">
            <Search size={15} />
            <input
              type="search"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filtrar expansão (ex.: Caos Ascendente, 151, Evoluções Prismáticas, me04)..."
              aria-label="Filtrar expansões"
            />
          </div>

          {loadingSets && (
            <div className="status-box">
              <LoaderCircle size={17} className="spin" /> Carregando expansões oficiais do TCGdex…
            </div>
          )}
          {error && (
            <div className="status-box status-error">
              <AlertCircle size={17} /> {error}
            </div>
          )}

          {!loadingSets && !error && (
            <div className="sets-grid">
              {filteredSets.map((s) => (
                <button key={s.id} type="button" className="set-tile" onClick={() => void openSet(s)}>
                  <div className="set-tile-logo">
                    {s.logo ? (
                      <img src={`${s.logo}.webp`} alt={s.name} loading="lazy" />
                    ) : (
                      <span className="set-fallback-code">{s.id.toUpperCase()}</span>
                    )}
                  </div>
                  <div className="set-tile-info">
                    <strong>{s.name}</strong>
                    <small>
                      {s.id.toUpperCase()} · {s.cardCount?.official ?? s.cardCount?.total ?? "?"} cartas
                    </small>
                  </div>
                </button>
              ))}
            </div>
          )}
        </>
      ) : (
        <>
          <div className="collection-filter sets-filter">
            <Search size={15} />
            <input
              type="search"
              value={cardFilter}
              onChange={(e) => setCardFilter(e.target.value)}
              placeholder="Filtrar dentro desta coleção por nome ou número (ex.: Skuntank ou 054)..."
              aria-label="Filtrar cartas da coleção"
            />
          </div>

          {loadingCards && (
            <div className="status-box">
              <LoaderCircle size={17} className="spin" /> Carregando lista oficial de {selectedSet.name}…
            </div>
          )}
          {error && (
            <div className="status-box status-error">
              <AlertCircle size={17} /> {error}
            </div>
          )}

          {!loadingCards && !error && (
            <div className="candidate-grid">
              {filteredCards.map((c) => (
                <CandidateCard key={c.id} candidate={c} onSelect={setSelectedCard} />
              ))}
            </div>
          )}
        </>
      )}

      <CardDetailsDialog candidate={selectedCard} onClose={() => setSelectedCard(null)} onAdd={handleAdd} />
    </AppShell>
  );
}
