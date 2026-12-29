"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { ClothingFilter, COLOR_SWATCH_MAP, Product } from "./types";

interface ClothingRackWallProps {
  items: Product[];
  allClothingCount: number;
  shirtCount: number;
  hoodieCount: number;
  filter: ClothingFilter;
  onChangeFilter: (next: ClothingFilter) => void;
  activeIndex: number;
  onChangeIndex: (nextIndex: number) => void;
  onInspectProduct: (product: Product) => void;
  isInspecting: boolean;
  isActiveWall: boolean;
}

export function ClothingRackWall({
  items,
  allClothingCount,
  shirtCount,
  hoodieCount,
  filter,
  onChangeFilter,
  activeIndex,
  onChangeIndex,
  onInspectProduct,
  isInspecting,
  isActiveWall,
}: ClothingRackWallProps) {
  const [viewportWidth, setViewportWidth] = useState<number>(1280);
  const swipeGestureRef = useRef<{
    startX: number;
    startY: number;
    triggered: boolean;
  } | null>(null);
  const justSwipedRef = useRef<boolean>(false);
  const wheelAccumRef = useRef<number>(0);
  const wheelLockRef = useRef<number>(0);

  useEffect(() => {
    const syncWidth = () => setViewportWidth(window.innerWidth);
    syncWidth();
    window.addEventListener("resize", syncWidth);
    return () => window.removeEventListener("resize", syncWidth);
  }, []);

  const isMobile = viewportWidth < 768;
  const isCompact = viewportWidth < 1024;
  const safeIndex = Math.min(activeIndex, Math.max(0, items.length - 1));
  const slotSpacing = isMobile ? 168 : isCompact ? 228 : 268;
  const baseTrackX = -safeIndex * slotSpacing;

  // Preload adjacent garment images along the rail
  useEffect(() => {
    if (typeof window === "undefined" || items.length === 0) return;
    const start = Math.max(0, safeIndex - 4);
    const end = Math.min(items.length - 1, safeIndex + 4);
    for (let i = start; i <= end; i++) {
      const src = items[i]?.images?.[0];
      if (src) {
        const img = new window.Image();
        img.src = src;
      }
    }
  }, [items, safeIndex]);

  const stepIndex = (delta: number) => {
    if (items.length === 0) return;
    const next = Math.max(0, Math.min(items.length - 1, safeIndex + delta));
    if (next !== safeIndex) {
      onChangeIndex(next);
    }
  };

  const handleWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    if (!isActiveWall || isInspecting) return;
    const dominantDelta =
      Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
    if (Math.abs(dominantDelta) < 4) return;

    const now = Date.now();
    if (now - wheelLockRef.current < 160) return;

    wheelAccumRef.current += dominantDelta;
    if (Math.abs(wheelAccumRef.current) < 34) return;

    const dir = wheelAccumRef.current > 0 ? 1 : -1;
    wheelAccumRef.current = 0;
    wheelLockRef.current = now;

    stepIndex(dir);
  };

  // Single-intention 1-by-1 swipe: triggers immediately at 26px horizontal travel (zero sticky drag, zero opposing transforms)
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isInspecting) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    swipeGestureRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      triggered: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const gesture = swipeGestureRef.current;
    if (isInspecting || !gesture || gesture.triggered) return;

    const dx = e.clientX - gesture.startX;
    const dy = e.clientY - gesture.startY;

    if (Math.abs(dx) >= 26 && Math.abs(dx) >= Math.abs(dy) * 0.75) {
      gesture.triggered = true;
      justSwipedRef.current = true;
      stepIndex(dx < 0 ? 1 : -1);
      setTimeout(() => {
        justSwipedRef.current = false;
      }, 120);
    }
  };

  const handlePointerEnd = () => {
    swipeGestureRef.current = null;
  };

  const activeItem = items[safeIndex];
  const activePrice = activeItem?.variants[0]?.recommendPrice ?? 0;
  const activeColors = activeItem?.availableColors ?? [activeItem?.color ?? "Black"];

  const filterTabs: Array<{ id: ClothingFilter; label: string; count: number }> = [
    { id: "all", label: "All", count: allClothingCount },
    { id: "shirt", label: "Shirts", count: shirtCount },
    { id: "hoodie", label: "Hoodies", count: hoodieCount },
  ];

  const maxRenderedOffset = isMobile ? 4 : 6;

  return (
    <section
      aria-label="Clothing Rack Wall"
      onWheel={handleWheel}
      className="relative w-full h-full flex flex-col items-center justify-center overflow-hidden select-none"
    >
      {/* SUB-CATEGORY FILTER BAR (All / Shirts / Hoodies) */}
      <motion.div
        initial={false}
        animate={{
          opacity: isInspecting ? 0 : 1,
          y: isInspecting ? -10 : 0,
        }}
        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
        className={`absolute top-[74px] sm:top-[86px] left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 ${
          isInspecting ? "pointer-events-none" : "pointer-events-auto"
        }`}
      >
        <div
          role="tablist"
          aria-label="Filter clothing rack by garment type"
          className="inline-flex items-center gap-1 p-1 rounded-full bg-[#141824]/94 border border-white/22 backdrop-blur-xl shadow-[0_10px_30px_rgba(0,0,0,0.55)]"
        >
          {filterTabs.map((tab) => {
            const isSelected = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => onChangeFilter(tab.id)}
                className={`px-3 sm:px-3.5 py-1 rounded-full text-[11px] font-semibold tracking-wide transition-all duration-200 ease-out cursor-pointer border-none whitespace-nowrap inline-flex items-center gap-1.5 ${
                  isSelected
                    ? "bg-white text-[#050505] shadow-[0_2px_12px_rgba(255,255,255,0.28)]"
                    : "bg-transparent text-white/80 hover:text-white hover:bg-white/[0.08]"
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`text-[10px] font-mono ${
                    isSelected ? "text-black/60" : "text-white/55"
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Live Position Counter */}
        {items.length > 0 && (
          <div className="hidden sm:inline-flex items-center px-3 py-1.5 rounded-full bg-[#141824]/88 border border-white/20 text-[10px] font-mono tracking-[0.18em] text-white/80">
            {String(safeIndex + 1).padStart(2, "0")} / {String(items.length).padStart(2, "0")}
          </div>
        )}
      </motion.div>

      {/* ARCHITECTURAL WALL WATERMARK */}
      <motion.div
        aria-hidden="true"
        initial={false}
        animate={{
          opacity: isInspecting ? 0.04 : 0.72,
          scale: isInspecting ? 0.95 : 1,
        }}
        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        className="pointer-events-none hidden [@media(min-height:800px)]:flex absolute top-[14.5%] left-1/2 -translate-x-1/2 flex-col items-center z-10"
      >
        <span className="font-heading font-black text-4xl sm:text-5xl md:text-6xl tracking-[0.18em] uppercase text-white/[0.07] whitespace-nowrap">
          CARDANO
        </span>
      </motion.div>

      {/* CENTRAL OVERHEAD SPOTLIGHT RIM-GLOW */}
      <motion.div
        aria-hidden="true"
        initial={false}
        animate={{ opacity: isInspecting ? 0.2 : 0.85 }}
        transition={{ duration: 0.4 }}
        className="pointer-events-none absolute top-[24%] left-1/2 -translate-x-1/2 w-[340px] sm:w-[480px] h-[380px] sm:h-[480px] rounded-full bg-[radial-gradient(circle,rgba(56,105,235,0.24)_0%,rgba(255,255,255,0.06)_38%,transparent_72%)] blur-2xl z-10"
      />

      {/* FULL-WIDTH HORIZONTAL BRUSHED-TITANIUM METAL RAIL */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-0 right-0 top-[22.5%] sm:top-[23%] z-20"
      >
        <div className="absolute inset-x-0 top-3 h-4 bg-black/50 blur-md" />
        <div className="relative h-[8px] sm:h-[9px] w-full vault-rail-bar" />
        <div className="absolute left-[9%] -top-1.5 w-3 h-5 rounded-sm bg-[#272D3B] border border-white/15 shadow-lg" />
        <div className="absolute right-[9%] -top-1.5 w-3 h-5 rounded-sm bg-[#272D3B] border border-white/15 shadow-lg" />
      </div>

      {/* UNIFIED SINGLE-INTENTION APPLE-STYLE GARMENT RAIL */}
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        className="relative w-full h-full rack-perspective-stage z-30 cursor-grab active:cursor-grabbing touch-none"
      >
        <div
          style={{
            transform: `translate3d(${baseTrackX}px, 0, 0)`,
            transition: "transform 380ms cubic-bezier(0.22, 1, 0.36, 1)",
            willChange: "transform",
          }}
          className="relative w-full h-full"
        >
          {items.map((item, idx) => {
            const offset = idx - safeIndex;
            const absOffset = Math.abs(offset);
            const isCenter = offset === 0;
            const sign = Math.sign(offset);

            if (absOffset > maxRenderedOffset && !isCenter) return null;

            const scale = isCenter
              ? 1
              : Math.max(0.74, (isMobile ? 0.84 : 0.88) - (absOffset - 1) * 0.035);
            const rotateY = isCenter ? 0 : -sign * (isMobile ? 26 : 32);
            const zIndex = isCenter ? 35 : Math.max(1, 25 - absOffset);
            const isEdgeFadeSlot = absOffset >= maxRenderedOffset;
            const opacity = isInspecting
              ? 0
              : isEdgeFadeSlot
                ? 0
                : Math.max(0.55, 1 - absOffset * 0.12);

            return (
              <button
                key={item.id}
                type="button"
                data-testid={`rack-garment-${item.id}`}
                aria-label={
                  isCenter
                    ? `Inspect ${item.title}`
                    : `Focus ${item.title} on rack`
                }
                aria-pressed={isCenter}
                onClick={() => {
                  if (isInspecting || justSwipedRef.current) return;
                  if (isCenter) {
                    onInspectProduct(item);
                  } else {
                    onChangeIndex(idx);
                  }
                }}
                style={{
                  left: `calc(50% + ${idx * slotSpacing}px)`,
                  zIndex,
                  opacity,
                  transformOrigin: "50% 5%",
                  transform: `translate3d(-50%, 0, 0) scale(${scale}) rotateY(${rotateY}deg)`,
                  transition:
                    "transform 380ms cubic-bezier(0.22, 1, 0.36, 1), opacity 280ms ease-out",
                  backfaceVisibility: "hidden",
                  willChange: "transform, opacity",
                }}
                className={`absolute top-[20.2%] sm:top-[20.7%] h-[49dvh] sm:h-[52dvh] max-h-[520px] min-h-[260px] aspect-[3/4] flex items-start justify-center bg-transparent border-none p-0 focus:outline-none ${
                  isInspecting || isEdgeFadeSlot ? "pointer-events-none" : "cursor-pointer"
                } group`}
              >
                <img
                  src={item.images[0]}
                  alt={item.title}
                  draggable={false}
                  decoding="async"
                  loading="eager"
                  className="w-full h-full object-contain transition-opacity duration-200"
                />
              </button>
            );
          })}
        </div>
      </div>

      {/* LEFT / RIGHT RACK NAVIGATION CHEVRONS */}
      {!isInspecting && items.length > 1 && (
        <>
          <button
            type="button"
            disabled={safeIndex === 0}
            onClick={() => stepIndex(-1)}
            aria-label="Previous garment on rack"
            className="flex absolute left-3 sm:left-6 lg:left-8 top-1/2 -translate-y-1/2 z-40 w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[#161B28]/92 hover:bg-white text-white/90 hover:text-[#050505] border border-white/24 backdrop-blur-xl items-center justify-center disabled:opacity-25 disabled:cursor-not-allowed transition-all cursor-pointer shadow-lg"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={safeIndex === items.length - 1}
            onClick={() => stepIndex(1)}
            aria-label="Next garment on rack"
            className="flex absolute right-3 sm:right-6 lg:right-8 top-1/2 -translate-y-1/2 z-40 w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[#161B28]/92 hover:bg-white text-white/90 hover:text-[#050505] border border-white/24 backdrop-blur-xl items-center justify-center disabled:opacity-25 disabled:cursor-not-allowed transition-all cursor-pointer shadow-lg"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </>
      )}

      {/* EDITORIAL METADATA UNDERNEATH ACTIVE GARMENT — Hero Title Focus, Subtle Specs */}
      <div className="pointer-events-none absolute bottom-[78px] sm:bottom-[94px] left-1/2 -translate-x-1/2 z-40 text-center w-full max-w-lg px-6">
        {activeItem && !isInspecting && (
          <motion.button
            key={activeItem.id}
            type="button"
            onClick={() => onInspectProduct(activeItem)}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="pointer-events-auto inline-flex flex-col items-center gap-0.5 bg-transparent border-none cursor-pointer group max-w-full"
          >
            <span className="text-[9px] sm:text-[10px] font-medium uppercase tracking-[0.2em] text-[#7EB0FF] truncate max-w-[82vw]">
              {activeItem.eyebrow} · {activeItem.era}
            </span>
            <span className="font-heading text-lg sm:text-xl font-black uppercase tracking-tight text-white group-hover:text-[#8BB4FF] transition-colors truncate max-w-[86vw] sm:max-w-md mt-0.5">
              {activeItem.title}
            </span>
            <div className="inline-flex items-center justify-center gap-2.5 mt-1.5 px-3 py-1 rounded-full bg-[#151A28]/92 border border-white/22 shadow-[0_6px_18px_rgba(0,0,0,0.5)]">
              <span className="text-xs font-bold text-white/95 tracking-wider">
                ${activePrice.toFixed(2)} USD
              </span>
              <span className="w-1 h-1 rounded-full bg-white/40" aria-hidden="true" />
              <div className="inline-flex items-center gap-1.5" aria-label="Available colorways">
                {activeColors.map((col) => (
                  <span
                    key={col}
                    title={col}
                    className="w-3.5 h-3.5 rounded-full ring-1 ring-white/70 shadow-[0_0_0_1px_rgba(0,0,0,0.65)]"
                    style={{ backgroundColor: COLOR_SWATCH_MAP[col] ?? activeItem.colorHex }}
                  />
                ))}
              </div>
            </div>
          </motion.button>
        )}
      </div>
    </section>
  );
}
