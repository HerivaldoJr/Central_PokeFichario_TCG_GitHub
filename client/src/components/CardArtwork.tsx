import { ArrowUpRight, ImageOff, Sparkles } from "lucide-react";
import type { CardCandidate } from "../lib/card-types";
import { cardImageUrl, setIdFromCardId } from "../lib/tcg";

export function CardArtwork({ image, alt, quality = "low" }: { image?: string; alt: string; quality?: "low" | "high" }) {
  const src = cardImageUrl(image, quality);
  if (!src) {
    return (
      <div className="card-art-placeholder" aria-label={`Imagem indisponível: ${alt}`}>
        <ImageOff size={21} />
        <span>Sem imagem</span>
      </div>
    );
  }
  return <img className="card-art-image" src={src} alt={alt} loading="lazy" decoding="async" />;
}

export function CandidateCard({
  candidate,
  onSelect,
  highlightTop,
}: {
  candidate: CardCandidate;
  onSelect: (candidate: CardCandidate) => void;
  highlightTop?: boolean;
}) {
  const setLabel = candidate.set?.name ?? setIdFromCardId(candidate.id).toUpperCase();
  const totalTxt = candidate.set?.cardCount?.official ? `/${String(candidate.set.cardCount.official).padStart(3, "0")}` : "";
  return (
    <button type="button" className={`candidate-card ${highlightTop ? "candidate-best" : ""}`} onClick={() => onSelect(candidate)}>
      <span className="candidate-art">
        <CardArtwork image={candidate.image} alt={candidate.name} />
      </span>
      <span className="candidate-details">
        <span className="candidate-name">
          {highlightTop && <Sparkles size={13} className="best-sparkle" />}
          {candidate.name}
        </span>
        <span className="candidate-set">
          {setLabel} <i>·</i> #{candidate.localId}{totalTxt}
        </span>
        <span className="candidate-badges">
          <span className="candidate-language">{candidate.language === "pt" || candidate.language === "pt-br" ? "PT-BR" : "EN"}</span>
          {typeof candidate.visualScore === "number" && (
            <span className="visual-badge">{candidate.visualScore}% arte</span>
          )}
          {candidate.matchReason && <span className="reason-badge">{candidate.matchReason}</span>}
        </span>
      </span>
      <ArrowUpRight className="candidate-arrow" size={17} />
    </button>
  );
}
