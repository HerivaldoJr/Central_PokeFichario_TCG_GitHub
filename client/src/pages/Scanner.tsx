import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  LoaderCircle,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import AppShell from "../components/AppShell";
import { CardArtwork, CandidateCard } from "../components/CardArtwork";
import CardDetailsDialog from "../components/CardDetailsDialog";
import { useCollection } from "../contexts/CollectionContext";
import type { BinderShelf, CardCandidate, CardCondition, CardDetail, FxRates, VariantKey } from "../lib/card-types";
import {
  captureGuideFromVideo,
  extractOCRClues,
  fileToCanvas,
  recognizeCardImage,
  type OCRProgress,
} from "../lib/ocr";
import { defaultVariant, formatBRL, formatSourcePrice, getFxRates, priceFor } from "../lib/pricing";
import { cardImageUrl, getCardDetail, normalizeCollectorNumber, scoreCandidate, searchCards } from "../lib/tcg";
import { compareFingerprints, computeArtFingerprint, fingerprintFromUrl, selectPrimaryMatches } from "../lib/vision";

const TIPS = [
  "Apoie a carta sobre superfície neutra com boa luz, evitando reflexo direto no foil.",
  "Alinhe a moldura com o título no topo (ESTÁGIO / Nome) e o número no rodapé (ex.: 054/086).",
  "O scanner combina leitura OCR multi-zona + assinatura visual da arte para achar o set exato.",
];

export default function ScannerPage() {
  const { addCard, marketPref } = useCollection();
  const videoRef = useRef<HTMLVideoElement>(null);
  const guideRef = useRef<HTMLDivElement>(null);
  const uploadRef = useRef<HTMLInputElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const resultsRef = useRef<HTMLElement>(null);

  const [cameraOn, setCameraOn] = useState(false);
  const [facingMode, setFacingMode] = useState<"environment" | "user">("environment");
  const [cameraError, setCameraError] = useState("");
  const [processing, setProcessing] = useState(false);
  const [ocrProgress, setOcrProgress] = useState<OCRProgress>({ status: "", progress: 0 });
  const [previewUrl, setPreviewUrl] = useState("");
  const [capturedFp, setCapturedFp] = useState<Int8Array | null>(null);

  const [recognizedText, setRecognizedText] = useState("");
  const [confidence, setConfidence] = useState(0);
  const [nameQuery, setNameQuery] = useState("");
  const [numberQuery, setNumberQuery] = useState("");
  const [totalQuery, setTotalQuery] = useState("");

  const [candidates, setCandidates] = useState<CardCandidate[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [selected, setSelected] = useState<CardCandidate | null>(null);
  const [showAlternatives, setShowAlternatives] = useState(false);
  const [winnerDetail, setWinnerDetail] = useState<CardDetail | null>(null);
  const [rates, setRates] = useState<FxRates>();

  const partitioned = useMemo(() => selectPrimaryMatches(candidates), [candidates]);

  useEffect(() => {
    void getFxRates(false).then(setRates).catch(() => undefined);
  }, []);

  useEffect(() => {
    const top = partitioned.primary[0];
    if (!top || !partitioned.isExact) {
      setWinnerDetail(null);
      return;
    }
    let active = true;
    void getCardDetail(top)
      .then((detail) => {
        if (active) setWinnerDetail(detail);
      })
      .catch(() => {
        if (active) setWinnerDetail(null);
      });
    return () => {
      active = false;
    };
  }, [partitioned.primary, partitioned.isExact]);

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraOn(false);
  };

  useEffect(() => () => stopCamera(), []);

  const startCamera = async (nextFacing = facingMode) => {
    setCameraError("");
    stopCamera();
    if (!window.isSecureContext && location.hostname !== "localhost" && location.hostname !== "127.0.0.1") {
      setCameraError("A câmera ao vivo exige HTTPS fora do computador principal. Clique em 'Enviar foto' ao lado para tirar a foto direto pela câmera do celular!");
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("Este navegador não liberou acesso à câmera ao vivo. Use a opção Enviar foto.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: nextFacing }, width: { ideal: 1280 }, height: { ideal: 960 } },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraOn(true);
    } catch {
      setCameraError("Não consegui abrir a câmera. Verifique as permissões ou envie uma foto da carta.");
    }
  };

  const rankWithVisual = async (
    rawList: CardCandidate[],
    fp: Int8Array | null,
    targetNum?: string,
    targetTotal?: number,
    cleanName?: string,
  ): Promise<CardCandidate[]> => {
    const wantedNum = targetNum ? normalizeCollectorNumber(targetNum) : "";

    // Enriquece até 24 melhores candidatos textuais com similaridade visual da arte + selo de match
    const topHead = rawList.slice(0, 24);
    const tail = rawList.slice(24);

    const enrichedHead = await Promise.all(
      topHead.map(async (c) => {
        const reasons: string[] = [];
        const actualNum = normalizeCollectorNumber(c.localId);
        const setOfficial = c.set?.cardCount?.official;
        if (wantedNum && actualNum === wantedNum) {
          reasons.push(targetTotal && setOfficial === targetTotal ? "Nº + Total batem" : "Nº bate");
        }

        let visualScore: number | undefined;
        if (fp && c.image) {
          const url = cardImageUrl(c.image, "low");
          if (url) {
            const refFp = await fingerprintFromUrl(url);
            if (refFp) {
              visualScore = compareFingerprints(fp, refFp);
            }
          }
        }

        return {
          ...c,
          visualScore,
          matchReason: reasons.join(" · ") || undefined,
        };
      }),
    );

    return [...enrichedHead, ...tail].sort(
      (a, b) => scoreCandidate(b, cleanName ?? "", targetNum, targetTotal) - scoreCandidate(a, cleanName ?? "", targetNum, targetTotal),
    );
  };

  const lookupCandidates = async (
    term: string,
    collectorNumber?: string,
    collectorTotalStr?: string,
    fp: Int8Array | null = capturedFp,
    fillMissingMeta = false,
  ) => {
    const clean = term.trim();
    const num = collectorNumber?.trim();
    const tot = collectorTotalStr ? Number(collectorTotalStr) || undefined : undefined;
    if (!clean && !num) return;

    setSearching(true);
    setSearchError("");
    setShowAlternatives(false);
    setWinnerDetail(null);
    try {
      const initial = await searchCards(clean, num, tot, "pokemon");
      const ranked = await rankWithVisual(initial, fp, num, tot, clean);
      setCandidates(ranked);

      if (fillMissingMeta) {
        const part = selectPrimaryMatches(ranked);
        const top = part.primary[0];
        if (part.isExact && part.primary.length === 1 && top) {
          const strongArt = (top.visualScore ?? 0) >= 90;
          if ((!num || strongArt) && top.localId) setNumberQuery(top.localId);
          if ((!tot || strongArt) && top.set?.cardCount?.official) {
            setTotalQuery(String(top.set.cardCount.official).padStart(3, "0"));
          }
        }
      }
    } catch (error) {
      setCandidates([]);
      setSearchError(error instanceof Error ? error.message : "Não consegui consultar o catálogo.");
    } finally {
      setSearching(false);
    }
  };

  const scanCanvas = async (canvas: HTMLCanvasElement) => {
    setProcessing(true);
    setCandidates([]);
    setSearchError("");
    setShowAlternatives(false);
    setWinnerDetail(null);
    setPreviewUrl(canvas.toDataURL("image/jpeg", 0.9));

    const artFp = computeArtFingerprint(canvas, canvas.width, canvas.height);
    setCapturedFp(artFp);

    try {
      const result = await recognizeCardImage(canvas, setOcrProgress);
      const clues = extractOCRClues(result.text, result.headerText, result.footerText);
      setRecognizedText(result.text);
      setConfidence(Math.round(result.confidence));
      setNameQuery(clues.name);
      setNumberQuery(clues.collectorNumber);
      setTotalQuery(clues.collectorTotal);

      setTimeout(() => resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);

      if (clues.name || clues.collectorNumber) {
        await lookupCandidates(clues.name, clues.collectorNumber, clues.collectorTotal, artFp, true);
      } else {
        setSearchError("Não consegui ler nome ou número nítidos. Digite o nome ou número abaixo e clique em Buscar.");
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Não consegui analisar esta imagem.";
      setSearchError(msg);
      toast.error(msg);
    } finally {
      setProcessing(false);
    }
  };

  const handleCapture = async () => {
    if (!videoRef.current || !guideRef.current) return;
    try {
      await scanCanvas(captureGuideFromVideo(videoRef.current, guideRef.current));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Ajuste a câmera e tente de novo.");
    }
  };

  const handleUpload = async (file?: File) => {
    if (!file) return;
    try {
      await scanCanvas(await fileToCanvas(file));
    } catch {
      toast.error("Não consegui ler essa imagem.");
    }
  };

  const handleAdd = (
    detail: CardDetail,
    variant: VariantKey,
    options?: { shelf?: BinderShelf; condition?: CardCondition },
  ) => {
    addCard(detail, variant, options);
    toast.success(`${detail.name} adicionada (${options?.shelf === "wishlist" ? "Wishlist" : options?.shelf === "venda" ? "Venda" : "Fichário"}).`);
    setSelected(null);
  };

  return (
    <AppShell>
      <div className="page-heading scanner-heading">
        <div>
          <span className="eyebrow">
            <Camera size={13} /> LEITURA INTELIGENTE (OCR + ARTE)
          </span>
          <h1>Escanear carta física</h1>
          <p>
            Capture pela câmera ou envie uma foto nítida. O scanner lê cabeçalho + rodapé (ex.: <code>054/086</code>) e
            ranqueia os resultados comparando a ilustração.
          </p>
        </div>
        <span className="privacy-pill">
          <ShieldCheck size={14} /> Processamento local no navegador
        </span>
      </div>

      <section className="scanner-layout">
        <div className="scanner-camera-card">
          <div className="camera-card-head">
            <div>
              <span className="camera-step">ETAPA 1</span>
              <h2>Enquadre ou envie a foto</h2>
            </div>
            <span className="camera-status">
              <i className={cameraOn ? "status-live" : ""} />
              {cameraOn ? "Câmera ligada" : "Câmera desligada"}
            </span>
          </div>

          <div className="camera-viewport-wrap">
            <video ref={videoRef} playsInline muted className="camera-video" />
            {!cameraOn && (
              <div className="camera-placeholder">
                <div className="camera-placeholder-icon">
                  <Camera size={28} />
                </div>
                <strong>A câmera está desligada</strong>
                <span>Ligue quando estiver pronto ou envie uma imagem da carta.</span>
              </div>
            )}
            <div ref={guideRef} className="scan-guide" aria-hidden="true">
              <span className="guide-corner corner-tl" />
              <span className="guide-corner corner-tr" />
              <span className="guide-corner corner-bl" />
              <span className="guide-corner corner-br" />
              <span className="guide-caption">ALINHE NOME NO TOPO E Nº NO RODAPÉ</span>
            </div>
          </div>

          <div className="camera-actions">
            {cameraOn ? (
              <>
                <button
                  type="button"
                  className="button-primary camera-main-button"
                  onClick={() => void handleCapture()}
                  disabled={processing}
                >
                  {processing ? <LoaderCircle size={17} className="spin" /> : <Camera size={17} />}
                  {processing ? "Lendo…" : "Capturar"}
                </button>
                <button
                  type="button"
                  className="button-icon-secondary"
                  onClick={() => {
                    const next = facingMode === "environment" ? "user" : "environment";
                    setFacingMode(next);
                    void startCamera(next);
                  }}
                  aria-label="Trocar câmera"
                >
                  <RefreshCw size={16} />
                </button>
                <button type="button" className="button-secondary" onClick={stopCamera}>
                  Desligar
                </button>
              </>
            ) : (
              <button
                type="button"
                className="button-primary camera-main-button"
                onClick={() => void startCamera()}
                disabled={processing}
              >
                <Camera size={17} /> Abrir câmera
              </button>
            )}
            <span className="camera-or">ou</span>
            <button
              type="button"
              className="button-secondary"
              onClick={() => uploadRef.current?.click()}
              disabled={processing}
            >
              <Upload size={16} /> Enviar foto
            </button>
            <input
              ref={uploadRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="visually-hidden"
              onChange={(event) => {
                void handleUpload(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
          </div>
          <p className="camera-hint">Dica: use fotos nítidas e evite reflexo direto sobre o texto inferior.</p>
          {cameraError && (
            <p className="inline-error">
              <AlertCircle size={15} /> {cameraError}
            </p>
          )}
        </div>

        <aside className="scanner-guide-card">
          <div className="guide-icon">
            <Sparkles size={18} />
          </div>
          <h2>Precisão máxima em 3 passos</h2>
          <ol className="scan-tips">
            {TIPS.map((tip, index) => (
              <li key={tip}>
                <span>0{index + 1}</span>
                <p>{tip}</p>
              </li>
            ))}
          </ol>
          <div className="local-ocr-note">
            <ShieldCheck size={16} />
            <p>
              O motor Tesseract PT+EN e a impressão visual da arte rodam no seu próprio computador — nenhuma foto sua é
              enviada para fora.
            </p>
          </div>
        </aside>
      </section>

      {processing && (
        <section className="ocr-progress-card">
          <div className="progress-heading">
            <LoaderCircle size={18} className="spin" />
            <div>
              <strong>Lendo cabeçalho, rodapé e assinatura visual…</strong>
              <small>{ocrProgress.status || "Analisando zonas da carta"}</small>
            </div>
            <span>{Math.round((ocrProgress.progress || 0.25) * 100)}%</span>
          </div>
          <div className="progress-track">
            <span style={{ width: `${Math.max(12, Math.round((ocrProgress.progress || 0.25) * 100))}%` }} />
          </div>
        </section>
      )}

      {(previewUrl || candidates.length > 0 || searchError) && (
        <section ref={resultsRef} className="scan-results-section">
          <div className="section-title-row">
            <div>
              <span className="eyebrow">ETAPA 2</span>
              <h2>Confirme a carta identificada</h2>
            </div>
          </div>

          <div className="scan-review-card">
            {previewUrl && <img src={previewUrl} alt="Imagem recortada da carta" className="scan-preview" />}
            <form
              className="scan-review-fields scan-review-fields-3"
              onSubmit={(event) => {
                event.preventDefault();
                void lookupCandidates(nameQuery, numberQuery, totalQuery, capturedFp);
              }}
            >
              <div className={`confidence-chip ${confidence < 50 ? "confidence-low" : ""}`}>
                <CheckCircle2 size={14} /> Confiança OCR: {confidence}% (revise se precisar)
              </div>
              <label className="field-label">
                <span>Nome detectado</span>
                <input
                  value={nameQuery}
                  onChange={(event) => setNameQuery(event.target.value)}
                  placeholder="Ex.: Skuntank"
                />
              </label>
              <label className="field-label">
                <span>Número</span>
                <input
                  value={numberQuery}
                  onChange={(event) => setNumberQuery(event.target.value)}
                  placeholder="Ex.: 054"
                />
              </label>
              <label className="field-label">
                <span>Total do Set</span>
                <input
                  value={totalQuery}
                  onChange={(event) => setTotalQuery(event.target.value)}
                  placeholder="Ex.: 086"
                />
              </label>
              <button type="submit" className="button-primary" disabled={searching}>
                {searching ? "Buscando…" : "Atualizar candidatos"}
              </button>
              {recognizedText && (
                <details className="recognized-text">
                  <summary>Ver texto bruto lido pelo OCR</summary>
                  <pre>{recognizedText}</pre>
                </details>
              )}
            </form>
          </div>

          {searching && (
            <div className="status-box" style={{ marginTop: 14 }}>
              <LoaderCircle size={17} className="spin" /> Buscando candidatos e comparando arte visual…
            </div>
          )}
          {searchError && (
            <div className="status-box status-error" style={{ marginTop: 14 }}>
              <AlertCircle size={17} /> {searchError}
            </div>
          )}
          {!searching && candidates.length > 0 && (
            <>
              {partitioned.isExact && partitioned.primary.length === 1 ? (
                <div className="exact-match-panel">
                  <div className="candidate-heading">
                    <strong>
                      <Sparkles size={14} className="best-sparkle" /> Carta identificada com precisão (
                      {partitioned.primary[0].visualScore ?? 100}% arte)
                    </strong>
                    <span>
                      {partitioned.alternatives.length > 0
                        ? `${partitioned.alternatives.length} variação(ões) de outras coleções ocultada(s)`
                        : "Correspondência única encontrada"}
                    </span>
                  </div>

                  {(() => {
                    const top = partitioned.primary[0];
                    const totalTxt = top.set?.cardCount?.official
                      ? `/${String(top.set.cardCount.official).padStart(3, "0")}`
                      : "";
                    const vKey = winnerDetail ? defaultVariant(winnerDetail) : "normal";
                    const est = winnerDetail ? priceFor(winnerDetail, vKey, rates, marketPref) : undefined;
                    return (
                      <div className="exact-match-card">
                        <div className="exact-match-art" onClick={() => setSelected(top)}>
                          <CardArtwork image={top.image} alt={top.name} quality="high" />
                        </div>
                        <div className="exact-match-info">
                          <span className="eyebrow">{top.set?.name ?? top.id}</span>
                          <h3>{top.name}</h3>
                          <p className="exact-match-meta">
                            #{top.localId}
                            {totalTxt} · {top.language === "pt" || top.language === "pt-br" ? "PT-BR" : "EN"}
                            {winnerDetail?.rarity ? ` · ${winnerDetail.rarity}` : ""}
                          </p>
                          <div className="exact-match-badges">
                            <span className="visual-badge">{top.visualScore ?? 100}% arte</span>
                            {top.matchReason && <span className="reason-badge">{top.matchReason}</span>}
                            {est?.brlAmount !== undefined && (
                              <span className="exact-price-pill">
                                {formatBRL(est.brlAmount)} ({est.source}:{" "}
                                {formatSourcePrice(est.sourceAmount, est.sourceCurrency)})
                              </span>
                            )}
                          </div>
                          <div className="exact-match-actions">
                            {winnerDetail && (
                              <button
                                type="button"
                                className="button-primary"
                                onClick={() => handleAdd(winnerDetail, vKey, { shelf: "colecao", condition: "NM" })}
                              >
                                <Check size={16} /> Guardar direto no Fichário
                              </button>
                            )}
                            <button type="button" className="button-secondary" onClick={() => setSelected(top)}>
                              Ver ficha &amp; cotações
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  {partitioned.alternatives.length > 0 && (
                    <div className="alternatives-wrap">
                      <button
                        type="button"
                        className="alternatives-toggle"
                        onClick={() => setShowAlternatives((prev) => !prev)}
                      >
                        {showAlternatives ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                        {showAlternatives
                          ? `Ocultar outras ${partitioned.alternatives.length} candidatas`
                          : `Ver outras ${partitioned.alternatives.length} candidatas (menor similaridade)`}
                      </button>

                      {showAlternatives && (
                        <div className="candidate-grid" style={{ marginTop: 12 }}>
                          {partitioned.alternatives.map((candidate) => (
                            <CandidateCard
                              key={`${candidate.language}:${candidate.id}`}
                              candidate={candidate}
                              onSelect={setSelected}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <>
                  <div className="candidate-heading">
                    <strong>
                      {partitioned.primary.length} melhor(es) correspondência(s)
                      {partitioned.alternatives.length > 0 ? ` de ${candidates.length}` : ""}
                    </strong>
                    <span>Clique na carta para ver cotação EUR/USD → BRL e salvar no fichário</span>
                  </div>
                  <div className="candidate-grid">
                    {partitioned.primary.map((candidate, index) => (
                      <CandidateCard
                        key={`${candidate.language}:${candidate.id}`}
                        candidate={candidate}
                        onSelect={setSelected}
                        highlightTop={index === 0 && (candidate.visualScore ?? 0) >= 65}
                      />
                    ))}
                  </div>
                  {partitioned.alternatives.length > 0 && (
                    <div className="alternatives-wrap">
                      <button
                        type="button"
                        className="alternatives-toggle"
                        onClick={() => setShowAlternatives((prev) => !prev)}
                      >
                        {showAlternatives ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                        {showAlternatives
                          ? `Ocultar outras ${partitioned.alternatives.length} candidatas`
                          : `Ver outras ${partitioned.alternatives.length} candidatas`}
                      </button>
                      {showAlternatives && (
                        <div className="candidate-grid" style={{ marginTop: 12 }}>
                          {partitioned.alternatives.map((candidate) => (
                            <CandidateCard
                              key={`${candidate.language}:${candidate.id}`}
                              candidate={candidate}
                              onSelect={setSelected}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </section>
      )}

      <CardDetailsDialog candidate={selected} onClose={() => setSelected(null)} onAdd={handleAdd} />
    </AppShell>
  );
}
