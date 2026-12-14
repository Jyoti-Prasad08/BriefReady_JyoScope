"use client";

import React, { useEffect, useRef, useState } from "react";

export type PendingMediaUpload =
  | { kind: "image"; file: File; url: string; mimeType: string }
  | { kind: "audio"; file: File; url: string };

interface RedactionBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function MediaConsentModal({
  pendingMedia,
  onCancel,
  onConfirmImage,
  onConfirmAudio,
}: {
  pendingMedia: PendingMediaUpload | null;
  onCancel: () => void;
  onConfirmImage: (
    base64Data: string,
    mimeType: string,
    previewUrl: string
  ) => void;
  onConfirmAudio: (file: File) => void;
}) {
  const [consented, setConsented] = useState(false);
  const [boxes, setBoxes] = useState<RedactionBox[]>([]);
  const [activeBox, setActiveBox] = useState<RedactionBox | null>(null);
  const [imageReady, setImageReady] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const loadedImageRef = useRef<HTMLImageElement | null>(null);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    setConsented(false);
    setBoxes([]);
    setActiveBox(null);
    setImageReady(false);
    loadedImageRef.current = null;
  }, [pendingMedia]);

  useEffect(() => {
    if (!pendingMedia) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onCancel();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pendingMedia, onCancel]);

  useEffect(() => {
    if (!pendingMedia || pendingMedia.kind !== "image") return;
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      loadedImageRef.current = img;
      setImageReady(true);
    };
    img.onerror = () => {
      if (cancelled) return;
      loadedImageRef.current = null;
      setImageReady(false);
    };
    img.src = pendingMedia.url;
    return () => {
      cancelled = true;
    };
  }, [pendingMedia]);

  useEffect(() => {
    if (
      !pendingMedia ||
      pendingMedia.kind !== "image" ||
      !imageReady ||
      !canvasRef.current ||
      !loadedImageRef.current
    ) {
      return;
    }
    const canvas = canvasRef.current;
    const img = loadedImageRef.current;
    const maxDim = 1600;
    const scale =
      Math.max(img.naturalWidth, img.naturalHeight) > maxDim
        ? maxDim / Math.max(img.naturalWidth, img.naturalHeight)
        : 1;
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    ctx.fillStyle = "#000000";
    for (const box of boxes) {
      ctx.fillRect(box.x, box.y, box.w, box.h);
    }
    if (activeBox) {
      ctx.fillStyle = "rgba(0, 0, 0, 0.78)";
      ctx.fillRect(activeBox.x, activeBox.y, activeBox.w, activeBox.h);
      ctx.strokeStyle = "#F59E0B";
      ctx.lineWidth = 2;
      ctx.strokeRect(activeBox.x, activeBox.y, activeBox.w, activeBox.h);
    }
  }, [pendingMedia, imageReady, boxes, activeBox]);

  if (!pendingMedia) return null;

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = rect.width > 0 ? canvas.width / rect.width : 1;
    const scaleY = rect.height > 0 ? canvas.height / rect.height : 1;
    return {
      x: Math.max(0, Math.min(canvas.width, (e.clientX - rect.left) * scaleX)),
      y: Math.max(0, Math.min(canvas.height, (e.clientY - rect.top) * scaleY)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = getCanvasPoint(e);
    dragStartRef.current = pt;
    setActiveBox({ x: pt.x, y: pt.y, w: 0, h: 0 });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragStartRef.current) return;
    const pt = getCanvasPoint(e);
    const start = dragStartRef.current;
    setActiveBox({
      x: Math.min(start.x, pt.x),
      y: Math.min(start.y, pt.y),
      w: Math.abs(pt.x - start.x),
      h: Math.abs(pt.y - start.y),
    });
  };

  const handlePointerUp = () => {
    if (!dragStartRef.current) return;
    dragStartRef.current = null;
    if (activeBox && activeBox.w >= 4 && activeBox.h >= 4) {
      setBoxes((prev) => [...prev, activeBox]);
    }
    setActiveBox(null);
  };

  const handleConfirm = async () => {
    if (!consented) return;
    if (pendingMedia.kind === "audio") {
      onConfirmAudio(pendingMedia.file);
      return;
    }

    const canvas = canvasRef.current;
    if (canvas && imageReady && boxes.length > 0) {
      const dataUrl = canvas.toDataURL("image/png");
      const base64 = dataUrl.split(",")[1] ?? "";
      onConfirmImage(base64, "image/png", dataUrl);
      return;
    }

    const buf = await pendingMedia.file.arrayBuffer();
    const bytes = new Uint8Array(buf);
    let binary = "";
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    onConfirmImage(btoa(binary), pendingMedia.mimeType, pendingMedia.url);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Media upload consent"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
    >
      <div className="max-h-[92vh] w-full max-w-2xl space-y-4 overflow-y-auto rounded-2xl border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--glass-border-subtle)] pb-3">
          <div>
            <h2 className="text-base font-bold text-[var(--ink-navy)]">
              {pendingMedia.kind === "image"
                ? "Redact & Confirm Screenshot Upload"
                : "Confirm Voice Note Upload"}
            </h2>
            <p className="mt-1 text-xs text-[var(--ink-muted)]">
              This file will be sent <strong>unmasked</strong> to Gemini for transcription (and to Groq only on failover when a Groq key is configured on this server). Client names, phone numbers, emails, and UPI IDs inside media are NOT masked automatically — crop or redact them first.
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[36px] rounded-full border border-[var(--glass-border-subtle)] px-3 text-xs font-semibold text-[var(--ink-navy)]"
          >
            Cancel
          </button>
        </div>

        {pendingMedia.kind === "image" ? (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-medium text-[var(--ink-navy)]">
                Optional redaction brush: drag over phone numbers, names, or UPI IDs to burn solid black boxes before upload.
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={boxes.length === 0}
                  onClick={() => setBoxes((prev) => prev.slice(0, -1))}
                  className="min-h-[34px] rounded-lg border border-[var(--glass-border-subtle)] px-2.5 text-[11px] font-semibold text-[var(--ink-navy)] disabled:opacity-40"
                >
                  Undo box ({boxes.length})
                </button>
                <button
                  type="button"
                  disabled={boxes.length === 0}
                  onClick={() => setBoxes([])}
                  className="min-h-[34px] rounded-lg border border-[var(--glass-border-subtle)] px-2.5 text-[11px] font-medium text-[var(--ink-muted)] disabled:opacity-40"
                >
                  Clear all
                </button>
              </div>
            </div>

            <div className="overflow-hidden rounded-xl border border-[var(--glass-border-subtle)] bg-black/5 p-2 text-center">
              <canvas
                ref={canvasRef}
                aria-label="Screenshot redaction canvas"
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerLeave={handlePointerUp}
                className="mx-auto max-h-[48vh] max-w-full cursor-crosshair touch-none rounded-lg"
              />
              {!imageReady && (
                <p className="py-4 text-xs text-[var(--ink-muted)]">
                  Loading preview for {pendingMedia.file.name}...
                </p>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-2 rounded-xl border border-[var(--glass-border-subtle)] bg-[var(--bg-canvas)] p-3 text-xs">
            <p className="font-semibold text-[var(--ink-navy)]">
              File: {pendingMedia.file.name} (
              {Math.max(1, Math.round(pendingMedia.file.size / 1024))} KB)
            </p>
            <audio
              controls
              src={pendingMedia.url}
              className="h-9 w-full"
              aria-label={`Preview voice note ${pendingMedia.file.name}`}
            />
          </div>
        )}

        <label className="flex min-h-[44px] cursor-pointer items-start gap-2.5 rounded-xl border border-amber-300/70 bg-amber-50/70 p-3 text-xs font-medium text-amber-950">
          <input
            type="checkbox"
            checked={consented}
            onChange={(e) => setConsented(e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300"
          />
          <span>
            I understand this {pendingMedia.kind === "image" ? "screenshot" : "voice note"} goes to Gemini unmasked (and to Groq only on failover when configured), I have cropped or redacted sensitive details, and I consent to uploading it.
          </span>
        </label>

        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[44px] rounded-full border border-[var(--glass-border-subtle)] px-4 text-xs font-semibold text-[var(--ink-navy)]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!consented}
            onClick={() => void handleConfirm()}
            className="cta-blue-pill min-h-[44px] rounded-full px-5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-45"
          >
            Confirm &amp; Upload
          </button>
        </div>
      </div>
    </div>
  );
}
