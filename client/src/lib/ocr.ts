export interface OCRProgress {
  status: string;
  progress: number;
}

export interface OCRResult {
  text: string;
  confidence: number;
  headerText?: string;
  footerText?: string;
}

export interface OCRClues {
  name: string;
  collectorNumber: string;
  collectorTotal: string;
}

type TesseractApi = typeof import("tesseract.js");
type OCRWorker = Awaited<ReturnType<TesseractApi["createWorker"]>>;

let workerPromise: Promise<OCRWorker> | undefined;
const progressListeners = new Set<(progress: OCRProgress) => void>();

function getWorker(): Promise<OCRWorker> {
  if (!workerPromise) {
    workerPromise = import("tesseract.js").then(({ createWorker }) =>
      createWorker(["eng", "por"], 1, {
        logger: (message) => {
          const progress = typeof message.progress === "number" ? message.progress : 0;
          const status = typeof message.status === "string" ? message.status : "Preparando OCR";
          progressListeners.forEach((listener) => listener({ status, progress }));
        },
      }),
    );
  }
  return workerPromise;
}

function cropAndPrepareZone(
  source: HTMLCanvasElement,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  targetMinHeight = 140,
): HTMLCanvasElement {
  const sx = Math.max(0, Math.round(source.width * rx));
  const sy = Math.max(0, Math.round(source.height * ry));
  const sw = Math.max(10, Math.round(source.width * rw));
  const sh = Math.max(10, Math.round(source.height * rh));

  const scale = Math.max(2.2, targetMinHeight / sh);
  const w = Math.round(sw * scale);
  const h = Math.round(sh * scale);
  const pad = 20;

  const out = document.createElement("canvas");
  out.width = w + pad * 2;
  out.height = h + pad * 2;
  const ctx = out.getContext("2d", { willReadFrequently: true });
  if (!ctx) return out;

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, sx, sy, sw, sh, pad, pad, w, h);

  const imgData = ctx.getImageData(pad, pad, w, h);
  const d = imgData.data;
  let lumSum = 0;
  let minL = 255;
  let maxL = 0;
  const lums = new Float32Array(w * h);

  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    lums[p] = lum;
    lumSum += lum;
    if (lum < minL) minL = lum;
    if (lum > maxL) maxL = lum;
  }

  const avgLum = lumSum / (lums.length || 1);
  const invert = avgLum < 125;
  const span = Math.max(24, maxL - minL);

  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    let norm = ((lums[p] - minL) / span) * 255;
    if (invert) norm = 255 - norm;
    const v = Math.max(0, Math.min(255, Math.round((norm - 128) * 1.45 + 128)));
    d[i] = v;
    d[i + 1] = v;
    d[i + 2] = v;
    d[i + 3] = 255;
  }
  ctx.putImageData(imgData, pad, pad);
  return out;
}

export async function recognizeCardImage(
  image: HTMLCanvasElement,
  onProgress?: (progress: OCRProgress) => void,
): Promise<OCRResult> {
  if (onProgress) progressListeners.add(onProgress);
  const [{ PSM }, worker] = await Promise.all([import("tesseract.js"), getWorker()]);
  try {
    const headerStageCanvas = cropAndPrepareZone(image, 0.18, 0.025, 0.56, 0.085, 140);
    const headerBasicCanvas = cropAndPrepareZone(image, 0.04, 0.025, 0.68, 0.085, 140);
    const footerCanvas = cropAndPrepareZone(image, 0.14, 0.91, 0.26, 0.065, 120);

    // Passo 1: Cabeçalho em linha única (PSM 7 evita misturar "Evolui de..." com o nome)
    await worker.setParameters({
      tessedit_pageseg_mode: PSM.SINGLE_LINE,
      tessedit_char_whitelist: "",
    });
    const headerStageRes = await worker.recognize(headerStageCanvas);
    const headerBasicRes = await worker.recognize(headerBasicCanvas);

    // Passo 2: Rodapé restrito a dígitos e "/" para ler 054/086 com muito mais precisão
    await worker.setParameters({
      tessedit_pageseg_mode: PSM.SINGLE_LINE,
      tessedit_char_whitelist: "0123456789/|",
    });
    const footerRes = await worker.recognize(footerCanvas);

    // Passo 3: Leitura completa padrão (fallback de ataques / texto completo)
    await worker.setParameters({
      tessedit_pageseg_mode: PSM.AUTO,
      tessedit_char_whitelist: "",
    });
    const fullRes = await worker.recognize(image);

    const stageText = (headerStageRes.data.text ?? "").trim();
    const basicText = (headerBasicRes.data.text ?? "").trim();
    const headerText = [stageText, basicText].filter(Boolean).join("\n");
    const footerText = footerRes.data.text ?? "";
    const combined = [headerText, footerText, fullRes.data.text ?? ""].filter(Boolean).join("\n");

    return {
      text: combined,
      headerText,
      footerText,
      confidence: Math.max(fullRes.data.confidence ?? 0, headerStageRes.data.confidence ?? 0, headerBasicRes.data.confidence ?? 0),
    };
  } finally {
    await import("tesseract.js")
      .then(({ PSM }) =>
        worker.setParameters({
          tessedit_pageseg_mode: PSM.AUTO,
          tessedit_char_whitelist: "",
        }),
      )
      .catch(() => undefined);
    if (onProgress) progressListeners.delete(onProgress);
  }
}

function cleanLine(line: string): string {
  return line
    .replace(/\b(?:HP|PV|PS)\s*\d{1,3}\b.*$/i, "")
    .replace(/\b(?:BASIC|B[ÁA]SICO|EST[ÁA]GIO\s*\d?|STAGE\s*\d?)\b/gi, " ")
    .replace(/^[\s|:;,.\-©]+|[\s|:;,.\-]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function extractOCRClues(text: string, headerText?: string, footerText?: string): OCRClues {
  const headerLines = (headerText || text)
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const ignored =
    /^(?:basic|b[áa]sico|stage\s*\d?|est[áa]gio\s*\d?|evolui\s+de|evolves\s+from|pokemon|pok[eé]mon|trainer|treinador|supporter|apoiador|item|stadium|est[áa]dio|energy|energia|illustrator|ilust\.?|weakness|fraqueza|resistance|resist[êe]ncia|retreat|recuo|ability|habilidade|attack|n[°º]\s*\d+|no\.?|hp|pv|ps)\b/i;

  let name = "";
  for (const rawLine of headerLines.slice(0, 8)) {
    const candidate = cleanLine(rawLine);
    if (!candidate || ignored.test(candidate) || !/[a-záéíóúãõç]{2,}/i.test(candidate)) continue;
    if (/^\d{2,4}\s*$/.test(candidate)) continue;
    name = candidate;
    break;
  }

  const footerSource = `${footerText ?? ""}\n${text}`;
  const numberPattern = /(?:#|no\.?\s*)?\b(\d{1,3})\s*[\/|]\s*(\d{1,3})\b/gi;
  const matches = [...footerSource.matchAll(numberPattern)];
  const last = matches.length ? matches[matches.length - 1] : undefined;

  return {
    name,
    collectorNumber: last?.[1] ?? "",
    collectorTotal: last?.[2] ?? "",
  };
}

export function prepareImageCanvas(source: CanvasImageSource, width: number, height: number, maxWidth = 1400): HTMLCanvasElement {
  const scale = Math.min(1, maxWidth / width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Não consegui preparar essa imagem neste navegador.");
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export function captureGuideFromVideo(video: HTMLVideoElement, guide: HTMLElement): HTMLCanvasElement {
  const videoRect = video.getBoundingClientRect();
  const guideRect = guide.getBoundingClientRect();
  const sourceWidth = video.videoWidth;
  const sourceHeight = video.videoHeight;
  if (!sourceWidth || !sourceHeight || !videoRect.width || !videoRect.height) {
    throw new Error("A câmera ainda está iniciando. Aguarde um instante e tente de novo.");
  }

  const scale = Math.max(videoRect.width / sourceWidth, videoRect.height / sourceHeight);
  const renderedWidth = sourceWidth * scale;
  const renderedHeight = sourceHeight * scale;
  const offsetX = (renderedWidth - videoRect.width) / 2;
  const offsetY = (renderedHeight - videoRect.height) / 2;
  const sx = Math.max(0, (guideRect.left - videoRect.left + offsetX) / scale);
  const sy = Math.max(0, (guideRect.top - videoRect.top + offsetY) / scale);
  const sw = Math.min(sourceWidth - sx, guideRect.width / scale);
  const sh = Math.min(sourceHeight - sy, guideRect.height / scale);
  if (sw < 20 || sh < 20) throw new Error("Não consegui recortar a carta. Ajuste o enquadramento.");

  const canvas = document.createElement("canvas");
  const outputScale = Math.min(1.7, 1400 / sw);
  canvas.width = Math.round(sw * outputScale);
  canvas.height = Math.round(sh * outputScale);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Não consegui preparar a captura neste navegador.");
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(video, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export async function fileToCanvas(file: File): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file);
  try {
    return prepareImageCanvas(bitmap, bitmap.width, bitmap.height, 1600);
  } finally {
    bitmap.close();
  }
}
