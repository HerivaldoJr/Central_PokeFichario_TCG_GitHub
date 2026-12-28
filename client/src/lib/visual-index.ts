/**
 * Índice Visual Turbo em IndexedDB (< 30 ms sobre ~24.000 cartas Pokémon).
 * Usa tabela pré-computada de 128 KB (Uint16Array 256x256) para comparar pares de nibbles
 * sem descompactar o buffer inteiro em memória.
 */
import type { CardCandidate } from "./card-types";
import { compareMultiArt, type MultiArtFingerprint } from "./vision";
import { PACKED_VECTOR_BYTES, VECTOR_DIM, packNibbleVector, unpackNibbleVector } from "./vision-math";

const IDB_NAME = "pokefichario-turbo-v1";
const IDB_STORE = "visual_index";
const IDB_KEY = "pokemon_v1";
const HEADER_BYTES = 10;
const RECORD_BYTES = PACKED_VECTOR_BYTES * 2; // 144B std + 144B full

// [id, localId, name, setName, official, imageUrl, lang]
type MetaTuple = [string, string, string, string, number, string, "pt" | "en"];

export interface VisualIndexStats {
  ready: boolean;
  count: number;
  source: "indexeddb" | "network" | "none";
}

interface StoredIndex {
  key: string;
  count: number;
  bin: Uint8Array;
  meta: MetaTuple[];
}

let loadedIndex: { count: number; bin: Uint8Array; meta: MetaTuple[] } | null = null;
let loadPromise: Promise<VisualIndexStats> | null = null;
let pairSqTable: Uint16Array | null = null;

function getPairSqTable(): Uint16Array {
  if (pairSqTable) return pairSqTable;
  const tbl = new Uint16Array(65536);
  for (let a = 0; a < 256; a++) {
    const aHi = (a >> 4) - 8;
    const aLo = (a & 0x0f) - 8;
    const base = a << 8;
    for (let b = 0; b < 256; b++) {
      const dHi = aHi - ((b >> 4) - 8);
      const dLo = aLo - ((b & 0x0f) - 8);
      tbl[base | b] = dHi * dHi + dLo * dLo;
    }
  }
  pairSqTable = tbl;
  return tbl;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE, { keyPath: "key" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function readFromIdb(): Promise<StoredIndex | null> {
  if (typeof indexedDB === "undefined") return null;
  try {
    const db = await openDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).get(IDB_KEY);
      req.onsuccess = () => resolve((req.result as StoredIndex | undefined) ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function saveToIdb(payload: StoredIndex): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).put(payload);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore quota errors
  }
}

async function gunzipIfNeeded(buf: ArrayBuffer): Promise<Uint8Array> {
  const bytes = new Uint8Array(buf);
  if (bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b && typeof DecompressionStream !== "undefined") {
    const decompressed = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
    return new Uint8Array(decompressed);
  }
  return bytes;
}

function parseBinaryIndex(raw: Uint8Array): { count: number; vectors: Uint8Array } {
  if (raw.length < HEADER_BYTES) throw new Error("Índice visual inválido.");
  if (raw[0] !== 0x50 || raw[1] !== 0x46 || raw[2] !== 0x56 || raw[3] !== 0x58) {
    throw new Error("Assinatura PFVX ausente.");
  }
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const count = view.getUint32(6, true);
  const vectors = raw.subarray(HEADER_BYTES);
  if (vectors.length < count * RECORD_BYTES) {
    throw new Error("Índice visual truncado.");
  }
  return { count, vectors };
}

export function getVisualIndexStats(): VisualIndexStats {
  return loadedIndex
    ? { ready: true, count: loadedIndex.count, source: "indexeddb" }
    : { ready: false, count: 0, source: "none" };
}

export async function ensureVisualIndexLoaded(): Promise<VisualIndexStats> {
  if (loadedIndex) return { ready: true, count: loadedIndex.count, source: "indexeddb" };
  if (loadPromise) return loadPromise;

  loadPromise = (async (): Promise<VisualIndexStats> => {
    const cached = await readFromIdb();
    if (cached && cached.count > 0 && cached.bin?.length >= cached.count * RECORD_BYTES && cached.meta?.length === cached.count) {
      loadedIndex = { count: cached.count, bin: cached.bin, meta: cached.meta };
      return { ready: true, count: cached.count, source: "indexeddb" };
    }

    try {
      const [binRes, metaRes] = await Promise.all([
        fetch("./data/pokemon-art-index.bin.gz"),
        fetch("./data/pokemon-art-meta.json.gz"),
      ]);
      if (!binRes.ok || !metaRes.ok) return { ready: false, count: 0, source: "none" };

      const [binRaw, metaRaw] = await Promise.all([
        binRes.arrayBuffer().then(gunzipIfNeeded),
        metaRes.arrayBuffer().then(gunzipIfNeeded),
      ]);
      const parsedBin = parseBinaryIndex(binRaw);
      const parsedMeta = JSON.parse(new TextDecoder().decode(metaRaw)) as { items?: MetaTuple[] };
      const meta = parsedMeta.items ?? [];
      if (meta.length !== parsedBin.count || parsedBin.count === 0) {
        return { ready: false, count: 0, source: "none" };
      }

      loadedIndex = { count: parsedBin.count, bin: parsedBin.vectors, meta };
      await saveToIdb({ key: IDB_KEY, count: parsedBin.count, bin: parsedBin.vectors, meta });
      return { ready: true, count: parsedBin.count, source: "network" };
    } catch {
      return { ready: false, count: 0, source: "none" };
    } finally {
      loadPromise = null;
    }
  })();

  return loadPromise;
}

/**
 * Busca visual instantânea (< 30 ms) em todo o catálogo Pokémon pré-indexado sem depender de OCR.
 */
export function searchVisualIndex(captured: MultiArtFingerprint, limit = 24): CardCandidate[] {
  if (!loadedIndex) return [];
  const { count, bin, meta } = loadedIndex;
  const tbl = getPairSqTable();

  const pStd = packNibbleVector(captured.std);
  const pTight = packNibbleVector(captured.tight);
  const pFull = packNibbleVector(captured.full);

  const TOP_K = 64;
  const bestIdx = new Int32Array(TOP_K).fill(-1);
  const bestDist = new Int32Array(TOP_K).fill(0x7fffffff);
  let worstTopPos = 0;
  let worstTopVal = 0x7fffffff;

  const insertTop = (idx: number, dist: number) => {
    bestIdx[worstTopPos] = idx;
    bestDist[worstTopPos] = dist;
    let wPos = 0;
    let wVal = bestDist[0];
    for (let k = 1; k < TOP_K; k++) {
      if (bestDist[k] > wVal) {
        wVal = bestDist[k];
        wPos = k;
      }
    }
    worstTopPos = wPos;
    worstTopVal = wVal;
  };

  for (let i = 0; i < count; i++) {
    const offStd = i * RECORD_BYTES;
    const offFull = offStd + PACKED_VECTOR_BYTES;

    // Passo rápido 1: std vs pStd (c/ corte antecipado a cada 24 bytes)
    let dStd = 0;
    for (let j = 0; j < PACKED_VECTOR_BYTES; j++) {
      dStd += tbl[(pStd[j] << 8) | bin[offStd + j]];
      if (dStd >= worstTopVal) break;
    }

    // Passo rápido 2: std vs pTight (para zoom leve)
    let dTight = 0;
    for (let j = 0; j < PACKED_VECTOR_BYTES; j++) {
      dTight += tbl[(pTight[j] << 8) | bin[offStd + j]];
      if (dTight >= worstTopVal) break;
    }

    // Passo rápido 3: full vs pFull (Full-Art / V / VMAX)
    let dFull = 0;
    for (let j = 0; j < PACKED_VECTOR_BYTES; j++) {
      dFull += tbl[(pFull[j] << 8) | bin[offFull + j]];
      if (dFull >= worstTopVal) break;
    }

    const bestCardDist = Math.min(dStd, dTight, Math.round(dFull * 1.08));
    if (bestCardDist < worstTopVal) {
      insertTop(i, bestCardDist);
    }
  }

  // Passa filtro fino 75% trimmed mean (compareMultiArt) nos TOP_K candidatos
  const refStdBuf = new Int8Array(VECTOR_DIM);
  const refFullBuf = new Int8Array(VECTOR_DIM);
  const results: CardCandidate[] = [];

  for (let k = 0; k < TOP_K; k++) {
    const idx = bestIdx[k];
    if (idx < 0) continue;
    const offStd = idx * RECORD_BYTES;
    unpackNibbleVector(bin, offStd, refStdBuf);
    unpackNibbleVector(bin, offStd + PACKED_VECTOR_BYTES, refFullBuf);
    const score = compareMultiArt(captured, { std: refStdBuf, full: refFullBuf });

    const [id, localId, name, setName, official, image, lang] = meta[idx];
    const setId = id.includes("-") ? id.slice(0, id.lastIndexOf("-")) : id;
    results.push({
      id,
      localId,
      name,
      image,
      language: lang,
      game: "pokemon",
      visualScore: score,
      matchReason: "Índice Turbo Instantâneo",
      set: {
        id: setId,
        name: setName,
        cardCount: official > 0 ? { official } : undefined,
      },
    });
  }

  return results.sort((a, b) => (b.visualScore ?? 0) - (a.visualScore ?? 0)).slice(0, limit);
}
