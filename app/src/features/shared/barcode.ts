import type { LibraryItem } from '../../lib/types';
import { normalizeKey } from '../../lib/normalize';
import { fetchOffProduct } from '../../lib/off';
import { estimateProductPurines } from '../../ai/analyze';
import { aiStatus } from '../../ai/provider';
import { findReference, matchReference } from '../../ai/resolve';
import { NO_PURINE_DATA, REFERENCE_CITATION } from '../../data/purineReference';

interface Detector {
  detect(source: CanvasImageSource): Promise<{ rawValue: string }[]>;
}

let detectorPromise: Promise<Detector> | null = null;

/** Native BarcodeDetector when available (Chrome/Android); a self-hosted WASM port otherwise (Safari/iOS). */
export function getDetector(): Promise<Detector> {
  detectorPromise ??= (async () => {
    const formats = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'];
    const native = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => Detector }).BarcodeDetector;
    if (native) return new native({ formats });
    const [{ BarcodeDetector, prepareZXingModule }, { default: wasmUrl }] = await Promise.all([
      import('barcode-detector/ponyfill'),
      import('zxing-wasm/reader/zxing_reader.wasm?url'),
    ]);
    prepareZXingModule({ overrides: { locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasmUrl : prefix + path) } });
    return new BarcodeDetector({ formats: formats as never }) as unknown as Detector;
  })();
  return detectorPromise;
}

export type BarcodeResult =
  | { kind: 'pantry'; item: LibraryItem }
  | { kind: 'new'; item: LibraryItem; brand?: string; servingLabel?: string; purineNote: string }
  | { kind: 'missing'; code: string };

/** Pantry first (no network), then Open Food Facts, then purines from the reference table or the AI. */
export async function lookupBarcode(code: string, library: Map<string, LibraryItem>): Promise<BarcodeResult> {
  for (const item of library.values()) if (item.barcode === code) return { kind: 'pantry', item };
  const product = await fetchOffProduct(code);
  if (!product) return { kind: 'missing', code };

  const per100 = { ...product.per100 };
  const ref = findReference(product.name);
  let purineSource = NO_PURINE_DATA;
  let purineNote = 'No hay dato de purinas para este producto; cuenta como 0 hasta que lo corrijas en la despensa.';
  let estimated = false;
  if (ref) {
    per100.purines = ref.mg;
    purineSource = REFERENCE_CITATION;
    purineNote = `Purinas de la tabla de referencia (${ref.name}).`;
    estimated = true;
  } else if (aiStatus().available) {
    try {
      const est = await estimateProductPurines(product);
      per100.purines = est.mg;
      purineSource = est.referenceId ? REFERENCE_CITATION : 'Estimado con IA';
      purineNote = est.note || 'Purinas estimadas con IA a partir del tipo de producto.';
      estimated = true;
    } catch {
      // fall through to the name match below
    }
  }
  if (!estimated) {
    // No AI answer: a reference food named in the product beats counting purines as 0.
    const near = matchReference(product.name);
    if (near) {
      per100.purines = near.mg;
      purineSource = REFERENCE_CITATION;
      purineNote = `Purinas de la tabla de referencia (${near.name}), por el nombre del producto. Corrígelo en la despensa si no corresponde.`;
    }
  }
  const now = Date.now();
  const name = product.brand && !product.name.toLowerCase().includes(product.brand.toLowerCase()) ? `${product.name} (${product.brand})` : product.name;
  const item: LibraryItem = {
    key: normalizeKey(name),
    name,
    aliases: [],
    per100,
    source: 'barcode',
    purineSource,
    barcode: code,
    portions: product.servingGrams ? { porción: Math.round(product.servingGrams) } : undefined,
    uses: 0,
    lastUsed: now,
    updatedAt: now,
  };
  return { kind: 'new', item, brand: product.brand, servingLabel: product.servingLabel, purineNote };
}
