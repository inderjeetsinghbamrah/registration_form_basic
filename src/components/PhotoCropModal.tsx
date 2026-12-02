"use client";

import { useCallback, useEffect, useRef, useState } from "react";

interface PhotoCropModalProps {
  imageSrc: string;
  onCancel: () => void;
  onApply: (croppedDataUrl: string) => void;
}

type CropMode = "constrained" | "unconstrained";
type HandleType = "move" | "nw" | "ne" | "sw" | "se";

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const PASSPORT_RATIO = 35 / 45; // Standard Indian passport photo aspect ratio (width / height)
const MIN_CROP_SIZE = 48;

export function PhotoCropModal({
  imageSrc,
  onCancel,
  onApply,
}: PhotoCropModalProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const [mode, setMode] = useState<CropMode>("constrained");
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState<0 | 90 | 180 | 270>(0);
  const [stageSize, setStageSize] = useState({ w: 320, h: 320 });
  const [imgNatural, setImgNatural] = useState({ w: 1, h: 1 });
  const [cropBox, setCropBox] = useState<Rect>({ x: 40, y: 20, w: 210, h: 270 });

  const dragState = useRef<{
    type: HandleType;
    startX: number;
    startY: number;
    startBox: Rect;
  } | null>(null);

  // Measure stage responsively
  useEffect(() => {
    const updateSize = () => {
      if (!stageRef.current) return;
      const rect = stageRef.current.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setStageSize({ w: rect.width, h: rect.height });
      }
    };
    updateSize();
    window.addEventListener("resize", updateSize);
    return () => window.removeEventListener("resize", updateSize);
  }, []);

  // Compute displayed image bounds inside stage (contain + zoom)
  const getImageBounds = useCallback(
    (rot = rotation, z = zoom) => {
      const isRotated = rot === 90 || rot === 270;
      const natW = isRotated ? imgNatural.h : imgNatural.w;
      const natH = isRotated ? imgNatural.w : imgNatural.h;

      const baseScale = Math.min(stageSize.w / natW, stageSize.h / natH);
      const dispW = natW * baseScale * z;
      const dispH = natH * baseScale * z;
      const left = (stageSize.w - dispW) / 2;
      const top = (stageSize.h - dispH) / 2;

      return { left, top, dispW, dispH, natW, natH, baseScale };
    },
    [imgNatural, rotation, stageSize, zoom]
  );

  // Auto-center passport crop box inside visible image
  const runAutoCrop = useCallback(
    (targetMode: CropMode = mode, rot = rotation, z = 1) => {
      setZoom(z);
      const isRotated = rot === 90 || rot === 270;
      const natW = isRotated ? imgNatural.h : imgNatural.w;
      const natH = isRotated ? imgNatural.w : imgNatural.h;
      const baseScale = Math.min(stageSize.w / natW, stageSize.h / natH);
      const dispW = natW * baseScale * z;
      const dispH = natH * baseScale * z;
      const left = Math.max(0, (stageSize.w - dispW) / 2);
      const top = Math.max(0, (stageSize.h - dispH) / 2);
      const visW = Math.min(stageSize.w, dispW);
      const visH = Math.min(stageSize.h, dispH);

      let w = visW * 0.82;
      let h = targetMode === "constrained" ? w / PASSPORT_RATIO : visH * 0.82;

      if (h > visH * 0.88) {
        h = visH * 0.88;
        if (targetMode === "constrained") {
          w = h * PASSPORT_RATIO;
        }
      }
      if (w > visW * 0.92) {
        w = visW * 0.92;
        if (targetMode === "constrained") {
          h = w / PASSPORT_RATIO;
        }
      }

      setCropBox({
        x: left + (visW - w) / 2,
        y: top + (visH - h) / 2,
        w: Math.max(MIN_CROP_SIZE, w),
        h: Math.max(MIN_CROP_SIZE, h),
      });
    },
    [imgNatural, mode, rotation, stageSize]
  );

  const handleImageLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    imgRef.current = img;
    setImgNatural({ w: img.naturalWidth || 1, h: img.naturalHeight || 1 });
  };

  // Run auto-crop once image dimensions & stage size are known
  useEffect(() => {
    if (imgNatural.w > 1 && stageSize.w > 0) {
      queueMicrotask(() => runAutoCrop(mode, rotation, 1));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imgNatural.w, imgNatural.h, stageSize.w, stageSize.h]);

  const handleModeSwitch = (nextMode: CropMode) => {
    setMode(nextMode);
    if (nextMode === "constrained") {
      // Snap current crop box to passport ratio around its center
      const cx = cropBox.x + cropBox.w / 2;
      const cy = cropBox.y + cropBox.h / 2;
      let w = cropBox.w;
      let h = w / PASSPORT_RATIO;
      if (h > stageSize.h - 16) {
        h = stageSize.h - 16;
        w = h * PASSPORT_RATIO;
      }
      const x = Math.max(0, Math.min(stageSize.w - w, cx - w / 2));
      const y = Math.max(0, Math.min(stageSize.h - h, cy - h / 2));
      setCropBox({ x, y, w, h });
    }
  };

  const startDrag = (type: HandleType, e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragState.current = {
      type,
      startX: e.clientX,
      startY: e.clientY,
      startBox: { ...cropBox },
    };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragState.current) return;
    const { type, startX, startY, startBox } = dragState.current;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;

    if (type === "move") {
      const nextX = Math.max(0, Math.min(stageSize.w - startBox.w, startBox.x + dx));
      const nextY = Math.max(0, Math.min(stageSize.h - startBox.h, startBox.y + dy));
      setCropBox({ ...startBox, x: nextX, y: nextY });
      return;
    }

    let { x, y, w, h } = startBox;

    if (mode === "unconstrained") {
      if (type.includes("e")) {
        w = Math.max(MIN_CROP_SIZE, Math.min(stageSize.w - startBox.x, startBox.w + dx));
      }
      if (type.includes("s")) {
        h = Math.max(MIN_CROP_SIZE, Math.min(stageSize.h - startBox.y, startBox.h + dy));
      }
      if (type.includes("w")) {
        const maxDx = startBox.w - MIN_CROP_SIZE;
        const clampedDx = Math.max(-startBox.x, Math.min(maxDx, dx));
        x = startBox.x + clampedDx;
        w = startBox.w - clampedDx;
      }
      if (type.includes("n")) {
        const maxDy = startBox.h - MIN_CROP_SIZE;
        const clampedDy = Math.max(-startBox.y, Math.min(maxDy, dy));
        y = startBox.y + clampedDy;
        h = startBox.h - clampedDy;
      }
    } else {
      // Constrained passport ratio
      const signX = type.includes("w") ? -1 : 1;
      const signY = type.includes("n") ? -1 : 1;
      const delta = Math.abs(dx) > Math.abs(dy) ? dx * signX : dy * signY * PASSPORT_RATIO;

      let newW = Math.max(MIN_CROP_SIZE, startBox.w + delta);
      let newH = newW / PASSPORT_RATIO;

      let newX = type.includes("w") ? startBox.x + (startBox.w - newW) : startBox.x;
      let newY = type.includes("n") ? startBox.y + (startBox.h - newH) : startBox.y;

      // Clamp to stage bounds while keeping aspect ratio
      if (newX < 0) {
        newX = 0;
        newW = startBox.x + startBox.w;
        newH = newW / PASSPORT_RATIO;
      }
      if (newY < 0) {
        newY = 0;
        newH = startBox.y + startBox.h;
        newW = newH * PASSPORT_RATIO;
      }
      if (newX + newW > stageSize.w) {
        newW = stageSize.w - newX;
        newH = newW / PASSPORT_RATIO;
      }
      if (newY + newH > stageSize.h) {
        newH = stageSize.h - newY;
        newW = newH * PASSPORT_RATIO;
      }

      if (newW >= MIN_CROP_SIZE && newH >= MIN_CROP_SIZE) {
        x = newX;
        y = newY;
        w = newW;
        h = newH;
      }
    }

    setCropBox({ x, y, w, h });
  };

  const endDrag = () => {
    dragState.current = null;
  };

  const handleApply = () => {
    const img = imgRef.current;
    if (!img) return;

    const { left, top, dispW, dispH, natW, natH } = getImageBounds();

    // Create rotated source canvas first
    const rotCanvas = document.createElement("canvas");
    rotCanvas.width = natW;
    rotCanvas.height = natH;
    const rotCtx = rotCanvas.getContext("2d");
    if (!rotCtx) return;

    rotCtx.translate(natW / 2, natH / 2);
    rotCtx.rotate((rotation * Math.PI) / 180);
    rotCtx.drawImage(img, -imgNatural.w / 2, -imgNatural.h / 2);

    // Map cropBox from stage pixels to rotated source pixels
    const scaleX = natW / dispW;
    const scaleY = natH / dispH;

    const srcX = Math.max(0, (cropBox.x - left) * scaleX);
    const srcY = Math.max(0, (cropBox.y - top) * scaleY);
    const srcW = Math.min(natW - srcX, cropBox.w * scaleX);
    const srcH = Math.min(natH - srcY, cropBox.h * scaleY);

    // Cap output dimensions to <= 900px to keep upload fast & crisp
    const maxDim = 900;
    const outScale = Math.min(1, maxDim / Math.max(srcW, srcH));
    const outW = Math.max(1, Math.round(srcW * outScale));
    const outH = Math.max(1, Math.round(srcH * outScale));

    const outCanvas = document.createElement("canvas");
    outCanvas.width = outW;
    outCanvas.height = outH;
    const outCtx = outCanvas.getContext("2d");
    if (!outCtx) return;

    outCtx.fillStyle = "#ffffff";
    outCtx.fillRect(0, 0, outW, outH);
    outCtx.drawImage(rotCanvas, srcX, srcY, srcW, srcH, 0, 0, outW, outH);

    onApply(outCanvas.toDataURL("image/jpeg", 0.9));
  };

  const { left, top, dispW, dispH, baseScale } = getImageBounds();
  const unrotW = imgNatural.w * baseScale * zoom;
  const unrotH = imgNatural.h * baseScale * zoom;
  const cssLeft = (stageSize.w - unrotW) / 2;
  const cssTop = (stageSize.h - unrotH) / 2;
  void left;
  void top;
  void dispW;
  void dispH;

  return (
    <div className="crop-modal-backdrop" role="dialog" aria-modal="true" aria-label="Edit and crop photo">
      <div className="crop-modal">
        <div className="crop-modal-head">
          <h3>Edit &amp; Crop Photo</h3>
          <button type="button" className="btn-text btn-sm" onClick={onCancel}>
            ✕ Close
          </button>
        </div>

        {/* Mode Toggle: Constrained vs Unconstrained + Auto Crop */}
        <div className="crop-toolbar">
          <div className="crop-mode-group" role="group" aria-label="Crop aspect ratio mode">
            <button
              type="button"
              className={`crop-mode-btn ${mode === "constrained" ? "active" : ""}`}
              onClick={() => handleModeSwitch("constrained")}
            >
              Constrained (Passport)
            </button>
            <button
              type="button"
              className={`crop-mode-btn ${mode === "unconstrained" ? "active" : ""}`}
              onClick={() => handleModeSwitch("unconstrained")}
            >
              Unconstrained (Free)
            </button>
          </div>
          <button
            type="button"
            className="btn-outline btn-sm"
            onClick={() => runAutoCrop(mode, rotation, 1)}
          >
            Auto Crop
          </button>
        </div>

        {/* Interactive Stage */}
        <div
          ref={stageRef}
          className="crop-stage"
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={imageSrc}
            alt="Crop preview"
            onLoad={handleImageLoad}
            draggable={false}
            className="crop-source-img"
            style={{
              width: `${unrotW}px`,
              height: `${unrotH}px`,
              left: `${cssLeft}px`,
              top: `${cssTop}px`,
              transform: `rotate(${rotation}deg)`,
            }}
          />

          {/* Crop Box */}
          <div
            className="crop-box"
            style={{
              left: `${cropBox.x}px`,
              top: `${cropBox.y}px`,
              width: `${cropBox.w}px`,
              height: `${cropBox.h}px`,
            }}
            onPointerDown={(e) => startDrag("move", e)}
          >
            <div className="crop-grid-lines" />
            <span
              className="crop-handle nw"
              onPointerDown={(e) => startDrag("nw", e)}
              aria-label="Resize top left"
            />
            <span
              className="crop-handle ne"
              onPointerDown={(e) => startDrag("ne", e)}
              aria-label="Resize top right"
            />
            <span
              className="crop-handle sw"
              onPointerDown={(e) => startDrag("sw", e)}
              aria-label="Resize bottom left"
            />
            <span
              className="crop-handle se"
              onPointerDown={(e) => startDrag("se", e)}
              aria-label="Resize bottom right"
            />
          </div>
        </div>

        {/* Zoom & Rotate Controls */}
        <div className="crop-controls">
          <label className="crop-zoom-label">
            <span>Zoom ({zoom.toFixed(1)}×)</span>
            <input
              type="range"
              min={1}
              max={3}
              step={0.05}
              value={zoom}
              onChange={(e) => setZoom(parseFloat(e.target.value))}
            />
          </label>
          <button
            type="button"
            className="btn-outline btn-sm"
            onClick={() => setRotation((r) => (((r + 90) % 360) as 0 | 90 | 180 | 270))}
          >
            ↻ Rotate 90°
          </button>
        </div>

        <div className="crop-modal-foot">
          <button type="button" className="btn-outline" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="btn-primary" onClick={handleApply}>
            Apply Crop
          </button>
        </div>
      </div>
    </div>
  );
}
