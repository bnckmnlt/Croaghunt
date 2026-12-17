import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ClipboardPaste,
  Eraser,
  FileImage,
  FileText,
  Lock,
  Paintbrush,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  CardFinish,
  CardGame,
  ExpectedManifest,
  ExpectedManifestItem,
  OrderSourceAsset,
} from '../types/domain';
import {
  createSampleManifest,
  generateSampleOrderSourceImage,
  SAMPLE_ORDER_RAW_TEXT,
} from '../media/demoFixtureGenerator';
import { getAuthHeaders } from '../utils/authClient';

interface Step1OrderSourceProps {
  defaultGame: CardGame;
  orderSources: OrderSourceAsset[];
  onOrderSourcesChange: (sources: OrderSourceAsset[]) => void;
  rawText: string;
  onRawTextChange: (text: string) => void;
  manifest: ExpectedManifest | null;
  onManifestChange: (manifest: ExpectedManifest | null) => void;
  onLockManifestAndProceed: (manifest: ExpectedManifest, isDemoPreset: boolean) => void;
  onLoadSamplePreset: (
    sampleAsset: OrderSourceAsset,
    sampleText: string,
    sampleManifest: ExpectedManifest
  ) => void;
}

interface MaskStroke {
  points: Array<{ x: number; y: number }>;
  radius: number;
}

type IntakeMode = 'files' | 'text';

export function Step1OrderSource({
  defaultGame,
  orderSources,
  onOrderSourcesChange,
  rawText,
  onRawTextChange,
  manifest,
  onManifestChange,
  onLockManifestAndProceed,
  onLoadSamplePreset,
}: Step1OrderSourceProps) {
  const [intakeMode, setIntakeMode] = useState<IntakeMode>(() =>
    orderSources.length === 0 && rawText.trim().length > 0 ? 'text' : 'files'
  );
  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(
    orderSources[0]?.id ?? null
  );
  const [brushSize, setBrushSize] = useState<number>(28);
  const [isDrawing, setIsDrawing] = useState(false);
  const [strokesByAsset, setStrokesByAsset] = useState<Record<string, MaskStroke[]>>({});
  const [gameHint, setGameHint] = useState<CardGame>(defaultGame);
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [parseModelNote, setParseModelNote] = useState<string | null>(null);
  const [usedSamplePreset, setUsedSamplePreset] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeStrokeRef = useRef<MaskStroke | null>(null);
  const loadedImageRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    setGameHint(defaultGame);
  }, [defaultGame]);

  const selectedAsset =
    orderSources.find((a) => a.id === selectedAssetId) ?? orderSources[0] ?? null;

  useEffect(() => {
    if (!selectedAssetId && orderSources.length > 0) {
      setSelectedAssetId(orderSources[0].id);
    }
  }, [orderSources, selectedAssetId]);

  useEffect(() => {
    if (intakeMode !== 'files' || !selectedAsset?.originalDataUrl || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const img = new Image();
    img.onload = () => {
      loadedImageRef.current = img;
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      redrawMaskCanvas(ctx, img, strokesByAsset[selectedAsset.id] ?? []);
    };
    img.src = selectedAsset.originalDataUrl;
  }, [intakeMode, selectedAsset?.id, selectedAsset?.originalDataUrl, strokesByAsset]);

  function redrawMaskCanvas(
    ctx: CanvasRenderingContext2D,
    img: HTMLImageElement,
    strokes: MaskStroke[]
  ) {
    ctx.clearRect(0, 0, img.naturalWidth, img.naturalHeight);
    ctx.drawImage(img, 0, 0);
    ctx.save();
    ctx.fillStyle = '#000000';
    ctx.strokeStyle = '#000000';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const stroke of strokes) {
      if (stroke.points.length === 0) continue;
      ctx.lineWidth = stroke.radius * 2;
      ctx.beginPath();
      ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
      for (let i = 1; i < stroke.points.length; i++) {
        ctx.lineTo(stroke.points[i].x, stroke.points[i].y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  function getCanvasCoords(e: React.PointerEvent<HTMLCanvasElement>): { x: number; y: number } {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  }

  function commitCanvasMaskToAsset(assetId: string, strokes: MaskStroke[]) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const maskedDataUrl = canvas.toDataURL('image/png');
    onOrderSourcesChange(
      orderSources.map((a) =>
        a.id === assetId
          ? { ...a, maskedDataUrl, maskStrokeCount: strokes.length }
          : a
      )
    );
  }

  function handlePointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!selectedAsset || !loadedImageRef.current || !canvasRef.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getCanvasCoords(e);
    const stroke: MaskStroke = { points: [pt], radius: brushSize };
    activeStrokeRef.current = stroke;
    setIsDrawing(true);

    // Draw initial circular brush cap directly in O(1) without redrawing full image + stroke history
    const ctx = canvasRef.current.getContext('2d');
    if (ctx) {
      ctx.save();
      ctx.fillStyle = '#000000';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, brushSize, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function handlePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (
      !isDrawing ||
      !activeStrokeRef.current ||
      !selectedAsset ||
      !loadedImageRef.current ||
      !canvasRef.current
    ) {
      return;
    }
    const pts = activeStrokeRef.current.points;
    const prevPt = pts[pts.length - 1];
    const pt = getCanvasCoords(e);
    pts.push(pt);

    // O(1) incremental segment draw on high-Hz pointermove (120-240Hz trackpads/mice)
    const ctx = canvasRef.current.getContext('2d');
    if (ctx && prevPt) {
      ctx.save();
      ctx.strokeStyle = '#000000';
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = activeStrokeRef.current.radius * 2;
      ctx.beginPath();
      ctx.moveTo(prevPt.x, prevPt.y);
      ctx.lineTo(pt.x, pt.y);
      ctx.stroke();
      ctx.restore();
    }
  }

  function handlePointerUp() {
    if (!isDrawing || !activeStrokeRef.current || !selectedAsset) return;
    const finished = activeStrokeRef.current;
    activeStrokeRef.current = null;
    setIsDrawing(false);

    const nextStrokes = [...(strokesByAsset[selectedAsset.id] ?? []), finished];
    setStrokesByAsset((prev) => ({ ...prev, [selectedAsset.id]: nextStrokes }));
    commitCanvasMaskToAsset(selectedAsset.id, nextStrokes);
  }

  function handleUndoMask() {
    if (!selectedAsset || !loadedImageRef.current || !canvasRef.current) return;
    const curr = strokesByAsset[selectedAsset.id] ?? [];
    if (curr.length === 0) return;
    const next = curr.slice(0, -1);
    setStrokesByAsset((prev) => ({ ...prev, [selectedAsset.id]: next }));
    const ctx = canvasRef.current.getContext('2d')!;
    redrawMaskCanvas(ctx, loadedImageRef.current, next);
    commitCanvasMaskToAsset(selectedAsset.id, next);
  }

  function handleClearMasks() {
    if (!selectedAsset || !loadedImageRef.current || !canvasRef.current) return;
    setStrokesByAsset((prev) => ({ ...prev, [selectedAsset.id]: [] }));
    const ctx = canvasRef.current.getContext('2d')!;
    redrawMaskCanvas(ctx, loadedImageRef.current, []);
    commitCanvasMaskToAsset(selectedAsset.id, []);
  }

  function handleQuickMaskAddressBar() {
    if (!selectedAsset || !loadedImageRef.current || !canvasRef.current) return;
    const stroke: MaskStroke = {
      points: [
        { x: 52, y: 156 },
        { x: 640, y: 156 },
        { x: 640, y: 184 },
        { x: 52, y: 184 },
      ],
      radius: 22,
    };
    const next = [...(strokesByAsset[selectedAsset.id] ?? []), stroke];
    setStrokesByAsset((prev) => ({ ...prev, [selectedAsset.id]: next }));
    const ctx = canvasRef.current.getContext('2d')!;
    redrawMaskCanvas(ctx, loadedImageRef.current, next);
    commitCanvasMaskToAsset(selectedAsset.id, next);
  }

  async function handleFilesSelected(files: FileList | null) {
    if (!files || files.length === 0) return;
    setUsedSamplePreset(false);
    const added: OrderSourceAsset[] = [];

    for (const file of Array.from(files)) {
      if (
        file.type === 'text/plain' ||
        file.type === 'text/csv' ||
        file.name.endsWith('.csv') ||
        file.name.endsWith('.txt')
      ) {
        const text = await file.text();
        onRawTextChange(rawText ? `${rawText}\n${text}` : text);
        setIntakeMode('text');
        continue;
      }
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
        reader.readAsDataURL(file);
      });
      added.push({
        id: `src_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: file.name,
        mimeType: file.type || 'image/png',
        originalDataUrl: dataUrl,
        maskedDataUrl: dataUrl,
        maskStrokeCount: 0,
      });
    }

    if (added.length > 0) {
      const next = [...orderSources, ...added];
      onOrderSourcesChange(next);
      setSelectedAssetId(added[0].id);
      setIntakeMode('files');
    }
  }

  function handleLoadSample() {
    setParseError(null);
    const sampleImg = generateSampleOrderSourceImage();
    const sampleManifest = createSampleManifest();
    setUsedSamplePreset(true);
    setSelectedAssetId(sampleImg.id);
    setStrokesByAsset({});
    setIntakeMode('files');
    setParseModelNote(
      'Sample Order Source loaded — redact the shipping address if desired, then lock your Expected Manifest.'
    );
    onLoadSamplePreset(sampleImg, SAMPLE_ORDER_RAW_TEXT, sampleManifest);
  }

  async function handleParseWithGemini() {
    if (orderSources.length === 0 && rawText.trim().length === 0) {
      setParseError('Add an Order Source screenshot/PDF or paste your order list first.');
      return;
    }

    setParsing(true);
    setParseError(null);
    setParseModelNote(null);

    try {
      const imagesPayload = orderSources
        .filter((s) => s.maskedDataUrl || s.originalDataUrl)
        .map((s) => ({
          mimeType: s.mimeType,
          base64Data: s.maskedDataUrl || s.originalDataUrl!,
          name: s.name,
        }));

      const res = await fetch('/api/sessions/parse-order', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({
          images: imagesPayload,
          rawText: rawText.trim() || undefined,
          gameHint,
        }),
      });

      const data = (await res.json()) as {
        game?: CardGame;
        orderReference?: string;
        items?: ExpectedManifestItem[];
        deduplicatedRowCount?: number;
        error?: string;
      };

      if (!res.ok) {
        throw new Error(data.error || 'Could not read Order Source.');
      }

      onManifestChange({
        game: data.game || gameHint,
        orderReference: data.orderReference,
        items: data.items || [],
        deduplicatedRowCount: data.deduplicatedRowCount || 0,
        locked: false,
      });
      setParseModelNote(
        `Parsed ${data.items?.length ?? 0} line items (${data.deduplicatedRowCount || 0} overlapping scroll rows deduplicated).`
      );
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Order Source parse failed.');
    } finally {
      setParsing(false);
    }
  }

  function updateManifestItem(id: string, patch: Partial<ExpectedManifestItem>) {
    if (!manifest) return;
    onManifestChange({
      ...manifest,
      locked: false,
      items: manifest.items.map((item) =>
        item.id === id ? { ...item, ...patch } : item
      ),
    });
  }

  function removeManifestItem(id: string) {
    if (!manifest) return;
    onManifestChange({
      ...manifest,
      locked: false,
      items: manifest.items.filter((i) => i.id !== id),
    });
  }

  function addBlankManifestRow() {
    const base: ExpectedManifest = manifest ?? {
      game: gameHint,
      deduplicatedRowCount: 0,
      locked: false,
      items: [],
    };
    const newItem: ExpectedManifestItem = {
      id: `manual_${Date.now()}`,
      cardName: '',
      setCode: undefined,
      collectorNumber: undefined,
      finish: 'NON_FOIL',
      expectedQty: 1,
      qtyWasImplicit: false,
    };
    onManifestChange({
      ...base,
      locked: false,
      items: [...base.items, newItem],
    });
  }

  function handleLockManifest() {
    if (!manifest || manifest.items.length === 0) {
      setParseError('Add or parse at least one Expected Manifest item before locking.');
      return;
    }
    const invalidRow = manifest.items.find((i) => !i.cardName.trim() || i.expectedQty < 1);
    if (invalidRow) {
      setParseError('Every Expected Manifest row needs a card name and quantity of at least 1.');
      return;
    }
    const lockedManifest: ExpectedManifest = {
      ...manifest,
      locked: true,
      lockedAtUtc: new Date().toISOString(),
    };
    onLockManifestAndProceed(lockedManifest, usedSamplePreset);
  }

  const totalExpectedCards = (manifest?.items ?? []).reduce(
    (sum, i) => sum + Math.max(0, i.expectedQty),
    0
  );
  const activeGame = manifest?.game ?? gameHint;

  return (
    <div className="space-y-4">
      {/* Compact Single-Line Native Workspace Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3 border-b border-[#1C263E] pb-3.5">
        <div>
          <p className="font-mono text-xs text-[#F5B82E] tabular-nums">01 / Order Source</p>
          <h1 className="mt-0.5 text-xl font-bold text-white">
            Order Source &amp; Expected Manifest
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#8E9DC0]">
            <span className={orderSources.length > 0 || rawText.trim() ? 'text-[#22C55E]' : 'text-[#C6D1EA]'}>
              1. Add or load sample order
            </span>
            <span aria-hidden="true" className="text-[#2E3D61]">/</span>
            <span>2. Redact personal address</span>
            <span aria-hidden="true" className="text-[#2E3D61]">/</span>
            <span className={manifest && manifest.items.length > 0 ? 'text-[#F5B82E] font-medium' : ''}>
              3. Lock Expected Manifest
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {/* Clean Segmented Game Switch */}
          <div
            role="group"
            aria-label="Card game catalog"
            className="flex items-center gap-0.5 rounded-lg border border-[#1E2A45] bg-[#0B101E]/85 p-1"
          >
            {(
              [
                ['MTG', 'Magic: The Gathering'],
                ['POKEMON', 'Pokémon TCG'],
              ] as const
            ).map(([code, label]) => (
              <button
                key={code}
                type="button"
                onClick={() => {
                  setGameHint(code);
                  if (manifest) onManifestChange({ ...manifest, game: code });
                }}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  activeGame === code
                    ? 'bg-[#1A2644] text-white'
                    : 'text-[#8E9DC0] hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleLoadSample}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#F5B82E]/40 bg-[#F5B82E]/10 px-3 py-1.5 text-xs font-semibold text-[#F5B82E] hover:bg-[#F5B82E]/18 transition-colors whitespace-nowrap shrink-0"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Load Sample Order &amp; Demo Stack</span>
          </button>
        </div>
      </div>

      {/* De-Containerized Two-Pane Desktop Split (Single Vertical Hairline, Zero Outer Card Boxes) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 items-start">
        {/* LEFT PANE: Progressive Order Source Intake */}
        <section className="xl:col-span-5 xl:pr-8 xl:border-r xl:border-[#1C263E] space-y-4">
          {/* Progressive Disclosure Segmented Switch — prevents showing dropzone + brush + textarea all at once */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-1 rounded-lg border border-[#1E2A45] bg-[#0B101E]/85 p-1">
              <button
                type="button"
                onClick={() => setIntakeMode('files')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  intakeMode === 'files'
                    ? 'bg-[#4F7CFF] text-white'
                    : 'text-[#8E9DC0] hover:text-white'
                }`}
              >
                <FileImage className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  Screenshots / PDF{orderSources.length > 0 ? ` (${orderSources.length})` : ''}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setIntakeMode('text')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  intakeMode === 'text'
                    ? 'bg-[#4F7CFF] text-white'
                    : 'text-[#8E9DC0] hover:text-white'
                }`}
              >
                <ClipboardPaste className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Paste Text / CSV{rawText.trim() ? ' (Ready)' : ''}</span>
              </button>
            </div>

            {intakeMode === 'files' && orderSources.length > 0 && (
              <label
                htmlFor="order-source-add-more"
                className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-[#8FB0FF] hover:text-white transition-colors whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add Page</span>
                <input
                  id="order-source-add-more"
                  type="file"
                  aria-label="Add additional Order Source page"
                  multiple
                  accept="image/*,application/pdf,.csv,.txt"
                  onChange={(e) => handleFilesSelected(e.target.files)}
                  className="sr-only"
                />
              </label>
            )}
          </div>

          {intakeMode === 'files' ? (
            <div className="space-y-3.5">
              {orderSources.length === 0 ? (
                <label
                  htmlFor="order-source-upload"
                  className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-[#273657] bg-[#0B101E]/55 px-5 py-10 text-center hover:border-[#4F7CFF] hover:bg-[#0D1426]/75 transition-colors"
                >
                  <Upload className="h-5 w-5 text-[#668EFF]" aria-hidden="true" />
                  <p className="mt-2.5 text-sm font-semibold text-white">
                    Drop order screenshots or a packing slip PDF
                  </p>
                  <p className="mt-1 max-w-xs text-xs leading-relaxed text-[#7E8FB4]">
                    Scrolling screenshots deduplicate automatically, and you can brush over your
                    street address before parsing.
                  </p>
                  <input
                    id="order-source-upload"
                    type="file"
                    aria-label="Upload Order Source files"
                    multiple
                    accept="image/*,application/pdf,.csv,.txt"
                    onChange={(e) => handleFilesSelected(e.target.files)}
                    className="sr-only"
                  />
                </label>
              ) : (
                <>
                  {/* Multi-page tabs only when >1 file uploaded */}
                  {orderSources.length > 1 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {orderSources.map((src) => (
                        <button
                          key={src.id}
                          type="button"
                          onClick={() => setSelectedAssetId(src.id)}
                          className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-mono transition-colors ${
                            selectedAsset?.id === src.id
                              ? 'border-[#4F7CFF] bg-[#4F7CFF]/15 text-white'
                              : 'border-[#1E2A45] bg-[#0B101E]/70 text-[#8E9DC0] hover:text-white'
                          }`}
                        >
                          <FileText className="h-3 w-3" aria-hidden="true" />
                          <span className="max-w-[150px] truncate">{src.name}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Privacy Masking Brush Workbench */}
                  {selectedAsset && selectedAsset.mimeType.startsWith('image/') ? (
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs">
                          <Paintbrush className="h-3.5 w-3.5 text-[#F5B82E]" aria-hidden="true" />
                          <span className="font-medium text-white">Privacy Masking Brush</span>
                          {selectedAsset.maskStrokeCount > 0 && (
                            <span className="font-mono text-[11px] text-[#22C55E] tabular-nums">
                              ({selectedAsset.maskStrokeCount} masked)
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5">
                          <label htmlFor="brush-size" className="sr-only">
                            Mask brush size
                          </label>
                          <input
                            id="brush-size"
                            type="range"
                            min={12}
                            max={56}
                            value={brushSize}
                            onChange={(e) => setBrushSize(Number(e.target.value))}
                            title={`Brush size: ${brushSize}px`}
                            className="w-16 accent-[#4F7CFF]"
                          />
                          <button
                            type="button"
                            onClick={handleQuickMaskAddressBar}
                            className="rounded-md border border-[#1E2A45] bg-[#0B101E] px-2.5 py-1 text-xs font-medium text-[#E6ECF8] hover:border-[#F5B82E] hover:text-white transition-colors whitespace-nowrap"
                          >
                            Quick Redact Address
                          </button>
                          <button
                            type="button"
                            onClick={handleUndoMask}
                            aria-label="Undo last mask stroke"
                            className="rounded-md border border-[#1E2A45] bg-[#0B101E] p-1.5 text-[#8E9DC0] hover:text-white transition-colors"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={handleClearMasks}
                            aria-label="Clear all privacy masks"
                            className="rounded-md border border-[#1E2A45] bg-[#0B101E] p-1.5 text-[#8E9DC0] hover:text-white transition-colors"
                          >
                            <Eraser className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="overflow-hidden rounded-xl border border-[#1E2A45] bg-black shadow-[0_12px_32px_rgba(0,0,0,0.4)]">
                        <canvas
                          ref={canvasRef}
                          data-testid="privacy-mask-canvas"
                          onPointerDown={handlePointerDown}
                          onPointerMove={handlePointerMove}
                          onPointerUp={handlePointerUp}
                          onPointerCancel={handlePointerUp}
                          className="block w-full h-auto cursor-crosshair touch-none"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-[#1E2A45] bg-[#0B101E]/70 px-4 py-8 text-center text-xs text-[#9BA8C7]">
                      Loaded document: <span className="font-mono text-white">{selectedAsset?.name}</span>
                    </div>
                  )}
                </>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              <label
                htmlFor="order-source-text"
                className="block text-xs font-medium text-[#9BA8C7]"
              >
                Paste order confirmation lines, P2P trade list, or CSV
              </label>
              <textarea
                id="order-source-text"
                rows={10}
                value={rawText}
                onChange={(e) => {
                  setUsedSamplePreset(false);
                  onRawTextChange(e.target.value);
                }}
                placeholder="e.g.&#10;2x Lightning Bolt 2X2 #117 Non-Foil&#10;1x Sheoldred, the Apocalypse DMU #107 Foil&#10;Orcish Bowmasters LTR #103 Non-Foil"
                className="w-full rounded-xl border border-[#1E2A45] bg-[#0B101E]/80 p-3.5 font-mono text-xs leading-relaxed text-white placeholder:text-[#4F5E80] focus:border-[#4F7CFF] focus:outline-none"
              />
            </div>
          )}

          {parseError && (
            <p className="rounded-lg border border-[#E85D4A]/40 bg-[#E85D4A]/10 px-3.5 py-2.5 text-xs text-[#F5A89E]">
              {parseError}
            </p>
          )}

          <div className="flex items-center justify-between gap-3 pt-1">
            <p className="text-xs text-[#6F7FA3]">
              Stateless OCR — redacted files are never stored.
            </p>
            <button
              type="button"
              disabled={parsing || (orderSources.length === 0 && rawText.trim().length === 0)}
              onClick={handleParseWithGemini}
              className="rounded-lg border border-[#2A3A5E] bg-[#141E36] px-4 py-2 text-xs font-semibold text-white hover:border-[#4F7CFF] hover:bg-[#1A2747] disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
            >
              {parsing ? 'Reading Order Source...' : 'Parse Order Source'}
            </button>
          </div>
        </section>

        {/* RIGHT PANE: Flush Native Expected Manifest Ledger */}
        <section className="mt-8 xl:mt-0 xl:col-span-7 xl:pl-8 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h2 className="text-base font-semibold text-white">Expected Manifest</h2>
              <div className="flex items-center gap-2 font-mono text-xs text-[#8E9DC0] tabular-nums">
                <span>{manifest ? manifest.items.length : 0} line items</span>
                <span aria-hidden="true" className="text-[#2E3D61]">/</span>
                <span className="text-[#C6D1EA]">{totalExpectedCards} expected cards</span>
                {manifest && manifest.deduplicatedRowCount > 0 && (
                  <>
                    <span aria-hidden="true" className="text-[#2E3D61]">/</span>
                    <span className="text-[#668EFF]">
                      {manifest.deduplicatedRowCount} duplicate merged
                    </span>
                  </>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={addBlankManifestRow}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#1E2A45] bg-[#0B101E]/80 px-3 py-1.5 text-xs font-medium text-[#E6ECF8] hover:border-[#4F7CFF] hover:text-white transition-colors whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add Row</span>
            </button>
          </div>

          {parseModelNote && (
            <p className="text-xs text-[#8FB0FF]">{parseModelNote}</p>
          )}

          {!manifest || manifest.items.length === 0 ? (
            <div className="border-y border-[#1C263E] py-10 text-center">
              <p className="text-sm font-medium text-[#C6D1EA]">
                Expected Manifest is empty
              </p>
              <p className="mt-1 max-w-md mx-auto text-xs leading-relaxed text-[#6F7FA3]">
                Parse an Order Source from the left pane, add rows manually, or load the sample
                order above to preview a complete dispute audit.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto border-y border-[#1C263E]">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#1C263E] font-mono text-[11px] text-[#7E8FB4]">
                    <th className="py-2 pr-2 font-medium w-16">Qty</th>
                    <th className="py-2 px-2 font-medium">Card Name</th>
                    <th className="py-2 px-2 font-medium w-20">Set</th>
                    <th className="py-2 px-2 font-medium w-16">No.</th>
                    <th className="py-2 px-2 font-medium w-28">Finish</th>
                    <th className="py-2 pl-1 text-right font-medium w-8"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#162036]">
                  {manifest.items.map((item) => (
                    <tr
                      key={item.id}
                      className={`group transition-colors ${
                        item.qtyWasImplicit
                          ? 'bg-[#F5B82E]/[0.06] hover:bg-[#F5B82E]/[0.1]'
                          : 'hover:bg-[#11192E]/65'
                      }`}
                    >
                      <td className="py-2 pr-2 align-top">
                        <input
                          type="number"
                          min={1}
                          max={200}
                          aria-label={`Quantity for ${item.cardName || 'card'}`}
                          value={item.expectedQty}
                          onChange={(e) =>
                            updateManifestItem(item.id, {
                              expectedQty: Math.max(1, Number(e.target.value) || 1),
                              qtyWasImplicit: false,
                            })
                          }
                          className={`w-12 rounded px-2 py-1 font-mono tabular-nums text-xs transition-colors focus:outline-none ${
                            item.qtyWasImplicit
                              ? 'border border-[#F5B82E]/70 bg-[#F5B82E]/12 text-[#F5B82E] font-semibold'
                              : 'border border-transparent bg-transparent text-white hover:border-[#243252] focus:border-[#4F7CFF] focus:bg-[#0B101E]'
                          }`}
                        />
                        {item.qtyWasImplicit && (
                          <span className="mt-0.5 flex items-center gap-1 pl-1 font-mono text-[10px] text-[#F5B82E] whitespace-nowrap">
                            <AlertTriangle className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                            <span>qty=1?</span>
                          </span>
                        )}
                      </td>

                      <td className="py-2 px-2 align-top">
                        <input
                          type="text"
                          aria-label={`Card name for row ${item.id}`}
                          value={item.cardName}
                          onChange={(e) =>
                            updateManifestItem(item.id, { cardName: e.target.value })
                          }
                          placeholder="Enter card name..."
                          className="w-full min-w-[140px] rounded border border-transparent bg-transparent px-2 py-1 text-xs font-medium text-white placeholder:text-[#4F5E80] hover:border-[#243252] focus:border-[#4F7CFF] focus:bg-[#0B101E] focus:outline-none transition-colors"
                        />
                        {!item.setCode && (
                          <span className="block pl-2 font-mono text-[10px] text-[#668EFF]">
                            Wildcard printing
                          </span>
                        )}
                      </td>

                      <td className="py-2 px-2 align-top">
                        <input
                          type="text"
                          aria-label={`Set code for ${item.cardName || 'card'}`}
                          value={item.setCode ?? ''}
                          onChange={(e) =>
                            updateManifestItem(item.id, {
                              setCode: e.target.value.trim().toUpperCase() || undefined,
                            })
                          }
                          placeholder="ANY"
                          className="w-16 rounded border border-transparent bg-transparent px-2 py-1 font-mono uppercase text-xs text-[#C6D1EA] placeholder:text-[#4F5E80] hover:border-[#243252] focus:border-[#4F7CFF] focus:bg-[#0B101E] focus:text-white focus:outline-none transition-colors"
                        />
                      </td>

                      <td className="py-2 px-2 align-top">
                        <input
                          type="text"
                          aria-label={`Collector number for ${item.cardName || 'card'}`}
                          value={item.collectorNumber ?? ''}
                          onChange={(e) =>
                            updateManifestItem(item.id, {
                              collectorNumber: e.target.value.trim() || undefined,
                            })
                          }
                          placeholder="ANY"
                          className="w-14 rounded border border-transparent bg-transparent px-2 py-1 font-mono text-xs text-[#C6D1EA] placeholder:text-[#4F5E80] hover:border-[#243252] focus:border-[#4F7CFF] focus:bg-[#0B101E] focus:text-white focus:outline-none transition-colors tabular-nums"
                        />
                      </td>

                      <td className="py-2 px-2 align-top">
                        <select
                          aria-label={`Finish for ${item.cardName || 'card'}`}
                          value={item.finish}
                          onChange={(e) =>
                            updateManifestItem(item.id, {
                              finish: e.target.value as CardFinish,
                            })
                          }
                          className="w-28 rounded border border-transparent bg-transparent px-1.5 py-1 font-mono text-xs text-[#C6D1EA] hover:border-[#243252] focus:border-[#4F7CFF] focus:bg-[#0B101E] focus:text-white focus:outline-none transition-colors"
                        >
                          <option value="ANY" className="bg-[#0B101E]">Any Finish</option>
                          <option value="NON_FOIL" className="bg-[#0B101E]">Non-Foil</option>
                          <option value="FOIL" className="bg-[#0B101E]">Foil</option>
                          <option value="REVERSE_HOLO" className="bg-[#0B101E]">Reverse Holo</option>
                        </select>
                      </td>

                      <td className="py-2 pl-1 text-right align-top">
                        <button
                          type="button"
                          onClick={() => removeManifestItem(item.id)}
                          aria-label={`Remove ${item.cardName || 'row'}`}
                          className="rounded p-1 text-[#5E6E91] opacity-70 group-hover:opacity-100 hover:bg-[#18223C] hover:text-[#E85D4A] transition-all"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Clean Footer with One Dominant Focal CTA */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            <p className="text-xs text-[#7E8FB4]">
              Click any cell to edit printings; amber rows had omitted quantities defaulted to{' '}
              <span className="font-mono text-[#F5B82E]">1</span>.
            </p>
            <button
              type="button"
              disabled={!manifest || manifest.items.length === 0}
              onClick={handleLockManifest}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#4F7CFF] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#668EFF] disabled:opacity-35 transition-colors whitespace-nowrap shrink-0"
            >
              <Lock className="h-4 w-4" aria-hidden="true" />
              <span>Lock Expected Manifest</span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
