"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, PanInfo } from "framer-motion";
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
  const [shouldReduceMotion, setShouldReduceMotion] = useState<boolean>(false);
  const railContainerRef = useRef<HTMLDivElement | null>(null);
  const isDraggingRef = useRef<boolean>(false);
  const isTouchActiveRef = useRef<boolean>(false);
  const touchStartRef = useRef<{ x: number; y: number; t: number } | null>(null);
  const wheelAccumRef = useRef<number>(0);
  const wheelLockRef = useRef<number>(0);

  useEffect(() => {
    const syncWidth = () => setViewportWidth(window.innerWidth);
    syncWidth();
    window.addEventListener("resize", syncWidth);
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const onMqChange = (e: MediaQueryListEvent) => setShouldReduceMotion(e.matches);
    mq?.addEventListener?.("change", onMqChange);
    return () => {
      window.removeEventListener("resize", syncWidth);
      mq?.removeEventListener?.("change", onMqChange);
    };
  }, []);

  const isMobile = viewportWidth < 768;
  const isCompact = viewportWidth < 1024;
  const safeIndex = Math.min(activeIndex, Math.max(0, items.length - 1));

  // Preload adjacent garment images along the rail so sliding never shows blank/un-decoded WebPs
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
    if (now - wheelLockRef.current < 140) return;

    wheelAccumRef.current += dominantDelta;
    if (Math.abs(wheelAccumRef.current) < 36) return;

    const dir = wheelAccumRef.current > 0 ? 1 : -1;
    wheelAccumRef.current = 0;
    wheelLockRef.current = now;

    stepIndex(dir);
  };

  const handleTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
    if (isInspecting || event.touches.length !== 1) return;
    isTouchActiveRef.current = true;
    const touch = event.touches[0];
    touchStartRef.current = { x: touch.clientX, y: touch.clientY, t: Date.now() };
  };

  const handleTouchMove = (event: React.TouchEvent<HTMLDivElement>) => {
    if (isInspecting || !touchStartRef.current || event.touches.length !== 1) return;
    const touch = event.touches[0];
    const dx = touch.clientX - touchStartRef.current.x;
    const dy = touch.clientY - touchStartRef.current.y;

    if (Math.abs(dx) > 6 && Math.abs(dx) >= Math.abs(dy) * 0.8) {
      isDraggingRef.current = true;
      const clamped = Math.max(-180, Math.min(180, dx * 0.72));
      const tilt = clamped * 0.025;
      if (railContainerRef.current) {
        railContainerRef.current.style.transition = "none";
        railContainerRef.current.style.transform = `translate3d(${clamped}px, 0, 0) rotate(${tilt}deg)`;
      }
    }
  };

  const handleTouchEnd = (event: React.TouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (railContainerRef.current) {
      railContainerRef.current.style.transition = "transform 260ms cubic-bezier(0.22, 1, 0.36, 1)";
      railContainerRef.current.style.transform = "translate3d(0px, 0, 0) rotate(0deg)";
    }

    setTimeout(() => {
      isDraggingRef.current = false;
      isTouchActiveRef.current = false;
    }, 60);

    if (isInspecting || !start || event.changedTouches.length === 0) return;
    const touch = event.changedTouches[0];
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    const dt = Math.max(1, Date.now() - start.t);
    const velocity = dx / dt;

    if (Math.abs(dx) >= Math.abs(dy) * 0.75) {
      if (dx < -24 || velocity < -0.22) {
        stepIndex(1);
      } else if (dx > 24 || velocity > 0.22) {
        stepIndex(-1);
      }
    }
  };

  const handlePan = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (isInspecting || isTouchActiveRef.current) return;
    if (Math.abs(info.offset.x) > 6) {
      isDraggingRef.current = true;
    }
    const clamped = Math.max(-160, Math.min(160, info.offset.x * 0.6));
    const tilt = clamped * 0.02;
    if (railContainerRef.current) {
      railContainerRef.current.style.transition = "none";
      railContainerRef.current.style.transform = `translate3d(${clamped}px, 0, 0) rotate(${tilt}deg)`;
    }
  };

  const handlePanEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (isTouchActiveRef.current) return;
    if (railContainerRef.current) {
      railContainerRef.current.style.transition = "transform 260ms cubic-bezier(0.22, 1, 0.36, 1)";
      railContainerRef.current.style.transform = "translate3d(0px, 0, 0) rotate(0deg)";
    }
    setTimeout(() => {
      isDraggingRef.current = false;
    }, 60);

    if (isInspecting) return;
    if (info.offset.x < -30 || info.velocity.x < -220) {
      stepIndex(1);
    } else if (info.offset.x > 30 || info.velocity.x > 220) {
      stepIndex(-1);
    }
  };

  const centerGap = isMobile ? 164 : isCompact ? 236 : 292;
  const flankStep = isMobile ? 96 : isCompact ? 132 : 162;

  const activeItem = items[safeIndex];
  const activePrice = activeItem?.variants[0]?.recommendPrice ?? 0;
  const activeColors = activeItem?.availableColors ?? [activeItem?.color ?? "Black"];

  const filterTabs: Array<{ id: ClothingFilter; label: string; count: number }> = [
    { id: "all", label: "All", count: allClothingCount },
    { id: "shirt", label: "Shirts", count: shirtCount },
    { id: "hoodie", label: "Hoodies", count: hoodieCount },
  ];

  const maxRenderedOffset = isMobile ? 3 : 5;

  return (
    <section
      aria-label="Clothing Rack Wall"
      onWheel={handleWheel}
      className="relative w-full h-full flex flex-col items-center justify-center overflow-hidden select-none"
    >
      {/* SUB-CATEGORY FILTER BAR (All / Shirts / Hoodies) — Solid CSS pill transition (no layoutId projection flicker) */}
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
          className="inline-flex items-center gap-1 p-1 rounded-full bg-[#0E111A]/85 border border-white/12 backdrop-blur-xl shadow-[0_10px_30px_rgba(0,0,0,0.5)]"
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
                    ? "bg-white text-[#050505] shadow-[0_2px_12px_rgba(255,255,255,0.22)]"
                    : "bg-transparent text-white/60 hover:text-white hover:bg-white/[0.06]"
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`text-[10px] font-mono ${
                    isSelected ? "text-black/55" : "text-white/35"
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
          <div className="hidden sm:inline-flex items-center px-3 py-1.5 rounded-full bg-[#0E111A]/70 border border-white/10 text-[10px] font-mono tracking-[0.18em] text-white/55">
            {String(safeIndex + 1).padStart(2, "0")} / {String(items.length).padStart(2, "0")}
          </div>
        )}
      </motion.div>

      {/* ARCHITECTURAL WALL WATERMARK BEHIND THE RAIL */}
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

      {/* CENTRAL OVERHEAD SPOTLIGHT RIM-GLOW BEHIND FOCUSED GARMENT */}
      <motion.div
        aria-hidden="true"
        initial={false}
        animate={{ opacity: isInspecting ? 0.2 : 0.78 }}
        transition={{ duration: 0.4 }}
        className="pointer-events-none absolute top-[24%] left-1/2 -translate-x-1/2 w-[340px] sm:w-[480px] h-[380px] sm:h-[480px] rounded-full bg-[radial-gradient(circle,rgba(56,105,235,0.22)_0%,rgba(255,255,255,0.06)_38%,transparent_72%)] blur-2xl z-10"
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

      {/* 3D INTERACTIVE GARMENT RACK STAGE (Tinder-like 1:1 touch swipe + desktop pan) */}
      <motion.div
        ref={railContainerRef}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onPan={handlePan}
        onPanEnd={handlePanEnd}
        className="relative w-full h-full rack-perspective-stage z-30 cursor-grab active:cursor-grabbing touch-pan-y"
      >
        <AnimatePresence mode="wait">
          <motion.div
            key={filter}
            initial={shouldReduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={shouldReduceMotion ? undefined : { opacity: 0 }}
            transition={{ duration: 0.16, ease: "easeOut" }}
            className="relative w-full h-full"
          >
            {items.map((item, idx) => {
              const offset = idx - safeIndex;
              const absOffset = Math.abs(offset);
              const isCenter = offset === 0;
              const sign = Math.sign(offset);

              // Keep 1 extra off-edge slot mounted at opacity 0 so entering/exiting items glide smoothly without popping
              if (absOffset > maxRenderedOffset && !isCenter) return null;

              const baseX = isCenter
                ? 0
                : sign * (centerGap + (absOffset - 1) * flankStep);

              const x = isInspecting
                ? isCenter
                  ? isMobile
                    ? 0
                    : -viewportWidth * 0.14
                  : sign * (Math.abs(baseX) + viewportWidth * 0.52)
                : baseX;

              const rotateY = isCenter ? 0 : -sign * (isMobile ? 32 : 38);
              const scale =
                isInspecting && isCenter
                  ? 1.04
                  : isCenter
                    ? 1
                    : Math.max(0.74, (isMobile ? 0.84 : 0.88) - (absOffset - 1) * 0.035);
              const zIndex = isCenter ? 35 : Math.max(1, 25 - absOffset);
              const isEdgeFadeSlot = absOffset >= maxRenderedOffset;
              const opacity = isInspecting
                ? 0
                : isEdgeFadeSlot
                  ? 0
                  : Math.max(0.56, 1 - absOffset * 0.11);

              return (
                <motion.button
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
                    if (isInspecting || isDraggingRef.current) return;
                    if (isCenter) {
                      onInspectProduct(item);
                    } else {
                      onChangeIndex(idx);
                    }
                  }}
                  initial={false}
                  animate={{
                    x,
                    rotateY,
                    scale,
                    opacity,
                  }}
                  transition={
                    shouldReduceMotion
                      ? { duration: 0.01 }
                      : {
                          type: "spring",
                          stiffness: 185,
                          damping: 26,
                          mass: 0.95,
                        }
                  }
                  style={{
                    zIndex,
                    transformOrigin: "50% 5%",
                    backfaceVisibility: "hidden",
                    willChange: "transform, opacity",
                  }}
                  className={`absolute left-1/2 -translate-x-1/2 top-[20.2%] sm:top-[20.7%] h-[49dvh] sm:h-[52dvh] max-h-[520px] min-h-[260px] aspect-[3/4] flex items-start justify-center bg-transparent border-none p-0 focus:outline-none ${
                    isInspecting || isEdgeFadeSlot ? "pointer-events-none" : "cursor-pointer"
                  } group`}
                >
                  <img
                    src={item.images[0]}
                    alt={item.title}
                    draggable={false}
                    className={`w-full h-full object-contain transition-[filter] duration-300 ${
                      isCenter
                        ? "garment-active-shadow group-hover:brightness-110"
                        : "garment-flank-shadow brightness-90 group-hover:brightness-105"
                    }`}
                  />
                </motion.button>
              );
            })}
          </motion.div>
        </AnimatePresence>
      </motion.div>

      {/* LEFT / RIGHT RACK NAVIGATION CHEVRONS */}
      {!isInspecting && items.length > 1 && (
        <>
          <button
            type="button"
            disabled={safeIndex === 0}
            onClick={() => stepIndex(-1)}
            aria-label="Previous garment on rack"
            className="flex absolute left-3 sm:left-6 lg:left-8 top-1/2 -translate-y-1/2 z-40 w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[#10131C]/80 hover:bg-white text-white/80 hover:text-[#050505] border border-white/14 backdrop-blur-xl items-center justify-center disabled:opacity-20 disabled:cursor-not-allowed transition-all cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={safeIndex === items.length - 1}
            onClick={() => stepIndex(1)}
            aria-label="Next garment on rack"
            className="flex absolute right-3 sm:right-6 lg:right-8 top-1/2 -translate-y-1/2 z-40 w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[#10131C]/80 hover:bg-white text-white/80 hover:text-[#050505] border border-white/14 backdrop-blur-xl items-center justify-center disabled:opacity-20 disabled:cursor-not-allowed transition-all cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </>
      )}

      {/* MINIMALIST CENTERED METADATA UNDERNEATH ACTIVE GARMENT — Smooth in-place opacity crossfade */}
      <div className="pointer-events-none absolute bottom-[78px] sm:bottom-[94px] left-1/2 -translate-x-1/2 z-40 text-center w-full max-w-lg px-6">
        {activeItem && !isInspecting && (
          <motion.button
            key={activeItem.id}
            type="button"
            onClick={() => onInspectProduct(activeItem)}
            initial={shouldReduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.22, ease: "easeOut" }}
            className="pointer-events-auto inline-flex flex-col items-center gap-1 bg-transparent border-none cursor-pointer group max-w-full"
          >
            <span className="text-[10px] font-bold uppercase tracking-[0.26em] text-[#6CA0FF]">
              {activeItem.eyebrow} · {activeItem.era}
            </span>
            <span className="text-sm sm:text-base font-semibold text-white tracking-tight group-hover:text-[#8BB4FF] transition-colors truncate max-w-[84vw] sm:max-w-md">
              {activeItem.title}
            </span>
            <div className="flex items-center justify-center gap-3 mt-0.5">
              <span className="text-xs font-medium text-white/65 tracking-wider">
                ${activePrice.toFixed(2)} USD
              </span>
              <span className="w-1 h-1 rounded-full bg-white/25" aria-hidden="true" />
              <div className="inline-flex items-center gap-1.5" aria-label="Available colorways">
                {activeColors.map((col) => (
                  <span
                    key={col}
                    title={col}
                    className="w-2.5 h-2.5 rounded-full border border-white/35 shadow-sm"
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
