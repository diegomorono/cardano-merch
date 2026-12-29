"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Images,
  Info,
  Minus,
  Plus,
  Ruler,
} from "lucide-react";
import { COLOR_SWATCH_MAP, GarmentFit, Product, ProductVariant } from "./types";

interface InspectionOverlayProps {
  product: Product | null;
  siblingProducts: Product[];
  onClose: () => void;
  onSelectSibling: (product: Product) => void;
  onAddToBag: (
    product: Product,
    variant: ProductVariant,
    quantity: number,
    sourceEl: HTMLElement | null
  ) => void;
}

interface InspectionDialogContentProps {
  product: Product;
  siblingProducts: Product[];
  onClose: () => void;
  onSelectSibling: (product: Product) => void;
  onAddToBag: (
    product: Product,
    variant: ProductVariant,
    quantity: number,
    sourceEl: HTMLElement | null
  ) => void;
}

function getInitialFit(product: Product): GarmentFit | undefined {
  if (product.fits && product.fits.length > 0) return product.fits[0];
  return product.variants[0]?.fit;
}

function getInitialColor(product: Product): string {
  if (product.availableColors && product.availableColors.length > 0) {
    return product.availableColors[0];
  }
  return product.variants[0]?.color ?? product.color;
}

function pickDefaultSize(variants: ProductVariant[]): string {
  const pref =
    variants.find((v) => v.size === "M") ||
    variants.find((v) => v.size === "L") ||
    variants[0];
  return pref?.size ?? "";
}

function InspectionDialogContent({
  product,
  siblingProducts,
  onClose,
  onSelectSibling,
  onAddToBag,
}: InspectionDialogContentProps) {
  const [selectedFit, setSelectedFit] = useState<GarmentFit | undefined>(() =>
    getInitialFit(product)
  );
  const [selectedColor, setSelectedColor] = useState<string>(() =>
    getInitialColor(product)
  );
  const [selectedSize, setSelectedSize] = useState<string>(() =>
    pickDefaultSize(product.variants)
  );
  const [quantity, setQuantity] = useState<number>(1);
  const [justAdded, setJustAdded] = useState<boolean>(false);
  const [showMobileDetails, setShowMobileDetails] = useState<boolean>(false);

  // In-place photo gallery modal state
  const [isGalleryOpen, setIsGalleryOpen] = useState<boolean>(false);
  const [galleryIdx, setGalleryIdx] = useState<number>(0);

  const stageImageRef = useRef<HTMLDivElement | null>(null);
  const cardSwipeRef = useRef<HTMLDivElement | null>(null);
  const galleryTrackRef = useRef<HTMLDivElement | null>(null);
  const galleryZoomImgRef = useRef<HTMLImageElement | null>(null);
  const stageTouchRef = useRef<{ x: number; y: number; t: number; swiped: boolean; axis: "h" | "v" | null } | null>(null);
  const galleryTouchRef = useRef<{ x: number; y: number; t: number; swiped: boolean; axis: "h" | "v" | null } | null>(null);
  const galleryPinchRef = useRef<{
    startDist: number;
    startMidX: number;
    startMidY: number;
    originX: number;
    originY: number;
    active: boolean;
  } | null>(null);
  const suppressGalleryClickRef = useRef<boolean>(false);
  const confirmTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current);
    };
  }, []);

  const filteredVariants = useMemo(() => {
    const byFit = selectedFit
      ? product.variants.filter((v) => !v.fit || v.fit === selectedFit)
      : product.variants;
    const byColor = byFit.filter(
      (v) => v.color.toLowerCase() === selectedColor.toLowerCase()
    );
    if (byColor.length > 0) return byColor;
    if (byFit.length > 0) return byFit;
    return product.variants;
  }, [product.variants, selectedFit, selectedColor]);

  const activeVariant: ProductVariant | undefined = useMemo(() => {
    return (
      filteredVariants.find((v) => v.size === selectedSize) ||
      filteredVariants.find((v) => v.size === "M") ||
      filteredVariants[0]
    );
  }, [filteredVariants, selectedSize]);

  const activeGallery = useMemo(() => {
    if (selectedFit && product.fitColorImages?.[selectedFit]?.[selectedColor]?.length) {
      return product.fitColorImages[selectedFit][selectedColor];
    }
    const colorSet = product.colorImages?.[selectedColor];
    if (colorSet && colorSet.length > 0) return colorSet;
    return product.images;
  }, [product.fitColorImages, product.colorImages, product.images, selectedFit, selectedColor]);

  // Preload gallery images for the active fit/colorway
  useEffect(() => {
    if (typeof window === "undefined") return;
    activeGallery.forEach((src) => {
      const preload = new window.Image();
      preload.src = src;
    });
  }, [activeGallery]);

  const currentIdx = siblingProducts.findIndex((p) => p.id === product.id);

  // Preload adjacent sibling studio images for instant Tinder-swipe product switching
  useEffect(() => {
    if (typeof window === "undefined" || siblingProducts.length <= 1 || currentIdx === -1) return;
    const prevProduct = siblingProducts[(currentIdx - 1 + siblingProducts.length) % siblingProducts.length];
    const nextProduct = siblingProducts[(currentIdx + 1) % siblingProducts.length];
    [prevProduct, nextProduct].forEach((sib) => {
      const src = sib?.images?.[0];
      if (src) {
        const img = new window.Image();
        img.src = src;
      }
    });
  }, [siblingProducts, currentIdx]);

  // Keyboard support inside gallery modal
  useEffect(() => {
    if (!isGalleryOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setIsGalleryOpen(false);
      } else if (e.key === "ArrowRight") {
        e.stopPropagation();
        setGalleryIdx((prev) => (prev + 1) % activeGallery.length);
      } else if (e.key === "ArrowLeft") {
        e.stopPropagation();
        setGalleryIdx((prev) => (prev - 1 + activeGallery.length) % activeGallery.length);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [isGalleryOpen, activeGallery.length]);

  const stepSibling = (delta: number) => {
    if (siblingProducts.length <= 1 || currentIdx === -1) return;
    const nextIdx =
      (currentIdx + delta + siblingProducts.length) % siblingProducts.length;
    onSelectSibling(siblingProducts[nextIdx]);
  };

  if (!activeVariant) return null;

  const studioSrc = activeGallery[0] || product.images[0];
  const safeGalleryIdx = Math.min(galleryIdx, Math.max(0, activeGallery.length - 1));
  const sizeChartIdx = activeGallery.findIndex((src) => src.includes("/size-charts/"));

  // Tinder-like horizontal swipe on product stage/card -> switches products; swipe down -> goes back
  const handleStageTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (isGalleryOpen || e.touches.length !== 1) return;
    const t = e.touches[0];
    stageTouchRef.current = { x: t.clientX, y: t.clientY, t: Date.now(), swiped: false, axis: null };
  };

  const handleStageTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (isGalleryOpen || !stageTouchRef.current || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - stageTouchRef.current.x;
    const dy = t.clientY - stageTouchRef.current.y;

    if (!stageTouchRef.current.axis && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
      if (dy > 0 && dy > Math.abs(dx) * 1.2) {
        stageTouchRef.current.axis = "v";
      } else if (Math.abs(dx) >= Math.abs(dy) * 0.75) {
        stageTouchRef.current.axis = "h";
      }
    }

    if (stageTouchRef.current.axis === "h") {
      stageTouchRef.current.swiped = true;
      const clamped = Math.max(-160, Math.min(160, dx * 0.72));
      const tilt = clamped * 0.04;
      if (stageImageRef.current) {
        stageImageRef.current.style.transition = "none";
        stageImageRef.current.style.transform = `translate3d(${clamped}px, 0, 0) rotate(${tilt}deg)`;
      }
      if (cardSwipeRef.current) {
        cardSwipeRef.current.style.transition = "none";
        cardSwipeRef.current.style.transform = `translate3d(${clamped * 0.35}px, 0, 0)`;
      }
    } else if (stageTouchRef.current.axis === "v" && dy > 0) {
      stageTouchRef.current.swiped = true;
      const clampedY = Math.min(180, dy * 0.45);
      if (stageImageRef.current) {
        stageImageRef.current.style.transition = "none";
        stageImageRef.current.style.transform = `translate3d(0, ${clampedY}px, 0)`;
      }
      if (cardSwipeRef.current) {
        cardSwipeRef.current.style.transition = "none";
        cardSwipeRef.current.style.transform = `translate3d(0, ${clampedY}px, 0)`;
      }
    }
  };

  const handleStageTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = stageTouchRef.current;
    stageTouchRef.current = null;
    if (stageImageRef.current) {
      stageImageRef.current.style.transition = "transform 240ms cubic-bezier(0.22, 1, 0.36, 1)";
      stageImageRef.current.style.transform = "translate3d(0px, 0, 0) rotate(0deg)";
    }
    if (cardSwipeRef.current) {
      cardSwipeRef.current.style.transition = "transform 240ms cubic-bezier(0.22, 1, 0.36, 1)";
      cardSwipeRef.current.style.transform = "translate3d(0px, 0, 0)";
    }
    if (isGalleryOpen || !start || e.changedTouches.length === 0) return;

    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    const dt = Math.max(1, Date.now() - start.t);

    if (start.axis === "v") {
      const velocityY = dy / dt;
      if (dy > 60 || (dy > 28 && velocityY > 0.32)) {
        onClose();
      }
      return;
    }

    const velocityX = dx / dt;
    if (start.swiped && Math.abs(dx) >= Math.abs(dy) * 0.6) {
      if (dx < -24 || velocityX < -0.2) {
        stepSibling(1);
      } else if (dx > 24 || velocityX > 0.2) {
        stepSibling(-1);
      }
    }
  };

  const startGalleryPinch = (t1: React.Touch, t2: React.Touch) => {
    const startDist = Math.max(1, Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY));
    const startMidX = (t1.clientX + t2.clientX) / 2;
    const startMidY = (t1.clientY + t2.clientY) / 2;
    let originX = 50;
    let originY = 50;
    if (galleryZoomImgRef.current) {
      const rect = galleryZoomImgRef.current.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        originX = Math.max(0, Math.min(100, ((startMidX - rect.left) / rect.width) * 100));
        originY = Math.max(0, Math.min(100, ((startMidY - rect.top) / rect.height) * 100));
      }
      galleryZoomImgRef.current.style.transformOrigin = `${originX}% ${originY}%`;
    }
    galleryTouchRef.current = null;
    if (galleryTrackRef.current) {
      galleryTrackRef.current.style.transition = "none";
      galleryTrackRef.current.style.transform = "translate3d(0px, 0, 0)";
    }
    galleryPinchRef.current = { startDist, startMidX, startMidY, originX, originY, active: true };
  };

  // Swipe / Pinch inside the in-place photo gallery modal -> 2-finger pinch zooms (springs back on release); 1-finger horizontal flips photos; swipe down goes back
  const handleGalleryTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    suppressGalleryClickRef.current = false;
    if (e.touches.length === 2) {
      startGalleryPinch(e.touches[0], e.touches[1]);
      return;
    }
    if (e.touches.length !== 1 || galleryPinchRef.current?.active) return;
    const t = e.touches[0];
    galleryTouchRef.current = { x: t.clientX, y: t.clientY, t: Date.now(), swiped: false, axis: null };
  };

  const handleGalleryTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      const t1 = e.touches[0];
      const t2 = e.touches[1];
      if (!galleryPinchRef.current) {
        startGalleryPinch(t1, t2);
      }
      const pinch = galleryPinchRef.current;
      if (pinch && galleryZoomImgRef.current) {
        const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
        const midX = (t1.clientX + t2.clientX) / 2;
        const midY = (t1.clientY + t2.clientY) / 2;
        const scale = Math.max(1, Math.min(3.5, dist / pinch.startDist));
        const panX = midX - pinch.startMidX;
        const panY = midY - pinch.startMidY;
        galleryZoomImgRef.current.style.transition = "none";
        galleryZoomImgRef.current.style.transform = `translate3d(${panX}px, ${panY}px, 0) scale(${scale})`;
      }
      return;
    }

    if (galleryPinchRef.current?.active) return;
    if (!galleryTouchRef.current || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - galleryTouchRef.current.x;
    const dy = t.clientY - galleryTouchRef.current.y;

    if (!galleryTouchRef.current.axis && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
      if (dy > 0 && dy > Math.abs(dx) * 1.2) {
        galleryTouchRef.current.axis = "v";
      } else if (Math.abs(dx) >= Math.abs(dy) * 0.8) {
        galleryTouchRef.current.axis = "h";
      }
    }

    if (galleryTouchRef.current.axis === "h") {
      galleryTouchRef.current.swiped = true;
      const clamped = Math.max(-140, Math.min(140, dx * 0.65));
      if (galleryTrackRef.current) {
        galleryTrackRef.current.style.transition = "none";
        galleryTrackRef.current.style.transform = `translate3d(${clamped}px, 0, 0)`;
      }
    } else if (galleryTouchRef.current.axis === "v" && dy > 0) {
      galleryTouchRef.current.swiped = true;
      const clampedY = Math.min(180, dy * 0.5);
      if (galleryTrackRef.current) {
        galleryTrackRef.current.style.transition = "none";
        galleryTrackRef.current.style.transform = `translate3d(0, ${clampedY}px, 0)`;
      }
    }
  };

  const handleGalleryTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (galleryPinchRef.current?.active) {
      if (e.touches.length < 2) {
        suppressGalleryClickRef.current = true;
        if (galleryZoomImgRef.current) {
          galleryZoomImgRef.current.style.transition = "transform 280ms cubic-bezier(0.22, 1, 0.36, 1)";
          galleryZoomImgRef.current.style.transform = "translate3d(0px, 0px, 0) scale(1)";
        }
        if (e.touches.length === 0) {
          galleryPinchRef.current = null;
        }
      }
      return;
    }

    const start = galleryTouchRef.current;
    galleryTouchRef.current = null;
    if (galleryTrackRef.current) {
      galleryTrackRef.current.style.transition = "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)";
      galleryTrackRef.current.style.transform = "translate3d(0px, 0, 0)";
    }
    if (!start || e.changedTouches.length === 0) return;
    if (start.swiped) {
      suppressGalleryClickRef.current = true;
    }
    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    const dt = Math.max(1, Date.now() - start.t);

    if (start.axis === "v") {
      const velocityY = dy / dt;
      if (dy > 55 || (dy > 26 && velocityY > 0.3)) {
        setIsGalleryOpen(false);
      }
      return;
    }

    const velocityX = dx / dt;
    if (dx < -24 || velocityX < -0.22) {
      setGalleryIdx((prev) => (prev + 1) % activeGallery.length);
    } else if (dx > 24 || velocityX > 0.22) {
      setGalleryIdx((prev) => (prev - 1 + activeGallery.length) % activeGallery.length);
    }
  };

  // Tap/click on left or right half of the gallery photo -> previous/next photo
  const handleGalleryStageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (activeGallery.length <= 1) return;
    if (suppressGalleryClickRef.current) {
      suppressGalleryClickRef.current = false;
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    if (clickX < rect.width / 2) {
      setGalleryIdx((prev) => (prev - 1 + activeGallery.length) % activeGallery.length);
    } else {
      setGalleryIdx((prev) => (prev + 1) % activeGallery.length);
    }
  };

  const handleOpenGallery = () => {
    if (stageTouchRef.current?.swiped) return;
    setGalleryIdx(0);
    setIsGalleryOpen(true);
  };

  const handleConfirmAdd = () => {
    const cartTitle =
      product.fits && product.fits.length > 1 && selectedFit
        ? `${product.title} (${selectedFit} · ${selectedColor})`
        : product.availableColors && product.availableColors.length > 1
          ? `${product.title} (${selectedColor})`
          : product.title;

    onAddToBag(
      { ...product, title: cartTitle, images: activeGallery },
      activeVariant,
      quantity,
      stageImageRef.current
    );
    setJustAdded(true);
    setQuantity(1);
    if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current);
    confirmTimerRef.current = setTimeout(() => {
      setJustAdded(false);
    }, 1800);
  };

  const isApparel = product.category === "clothing";
  const colorOptions = product.availableColors ?? [];
  const fitOptions = product.fits ?? [];

  return (
    <motion.div
      key="inspection-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={`Inspect ${product.title}`}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
      onTouchStart={handleStageTouchStart}
      onTouchMove={handleStageTouchMove}
      onTouchEnd={handleStageTouchEnd}
      className={`fixed inset-0 ${isGalleryOpen ? "z-[70]" : "z-40"} pointer-events-auto flex flex-col md:flex-row items-center justify-between px-3.5 sm:px-8 lg:px-14 pt-[68px] sm:pt-[84px] pb-[70px] sm:pb-[88px] gap-2 md:gap-10 touch-none overscroll-none`}
    >
      {/* Backdrop Click-Out Layer */}
      <div
        onClick={onClose}
        aria-hidden="true"
        className="pointer-events-auto fixed inset-0 bg-[#07090F]/72 backdrop-blur-[8px] -z-10"
      />

      {/* TOP-LEFT BACK ARROW BUTTON (Standard mobile & desktop back navigation) */}
      <button
        type="button"
        onClick={onClose}
        aria-label="Back to showroom"
        data-testid="inspection-back-button"
        className="pointer-events-auto fixed top-4 left-4 sm:top-6 sm:left-8 z-[55] w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-[#161B28]/92 hover:bg-white text-white hover:text-[#050505] border border-white/24 backdrop-blur-xl flex items-center justify-center shadow-[0_12px_32px_rgba(0,0,0,0.6)] transition-colors cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4 sm:w-5 sm:h-5" />
      </button>

      {/* LEFT-CENTER STAGE: 3D Studio Hero + Tinder Swipe Between Products + Tap-to-Open Gallery */}
      <div
        className="pointer-events-auto relative flex-1 min-h-0 w-full md:w-auto h-[45dvh] sm:h-[48dvh] md:h-[78dvh] flex flex-col items-center justify-center touch-none"
      >
        {/* Subtle Spotlight Halo */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute w-[260px] sm:w-[420px] md:w-[480px] h-[260px] sm:h-[420px] md:h-[480px] rounded-full bg-[radial-gradient(circle,rgba(0,85,255,0.28)_0%,rgba(255,255,255,0.08)_45%,transparent_72%)] blur-2xl"
        />

        {/* Desktop Previous / Next Steppers */}
        {siblingProducts.length > 1 && (
          <button
            type="button"
            onClick={() => stepSibling(-1)}
            aria-label="Inspect previous piece"
            className="hidden md:flex absolute left-3 lg:left-6 top-1/2 -translate-y-1/2 z-20 w-11 h-11 rounded-full bg-[#111520]/85 hover:bg-white text-white hover:text-[#050505] border border-white/16 backdrop-blur-xl items-center justify-center shadow-[0_10px_28px_rgba(0,0,0,0.55)] transition-all cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}

        {/* Clickable 3D Studio Garment Visual -> Opens In-Place Photo Gallery */}
        <AnimatePresence mode="popLayout">
          <motion.div
            key={`${product.id}-${selectedFit ?? "default"}-${selectedColor}`}
            ref={stageImageRef}
            onClick={handleOpenGallery}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                handleOpenGallery();
              }
            }}
            aria-label={`Open full photo gallery for ${product.title} (${activeGallery.length} photos)`}
            initial={{ opacity: 0, scale: 0.96, x: 16 }}
            animate={{ opacity: 1, scale: 1, x: 0 }}
            exit={{ opacity: 0, scale: 0.96, x: -16 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className={`relative z-10 flex items-center justify-center cursor-zoom-in group ${
              isApparel
                ? "h-[92%] max-h-[340px] sm:max-h-[420px] md:max-h-[580px] aspect-[3/4]"
                : "h-[88%] max-h-[270px] sm:max-h-[350px] md:max-h-[460px] aspect-square"
            }`}
          >
            <img
              src={studioSrc}
              alt={`${product.title} — ${selectedFit ? `${selectedFit} · ` : ""}${selectedColor}`}
              draggable={false}
              className="w-full h-full object-contain garment-active-shadow group-hover:scale-[1.02] transition-transform duration-300"
            />
            {activeGallery.length > 1 && (
              <span className="absolute bottom-1 right-1 sm:bottom-3 sm:right-3 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#161B28]/92 border border-white/24 backdrop-blur-md text-[10px] font-semibold uppercase tracking-[0.14em] text-white/95 shadow-lg">
                <Images className="w-3 h-3 text-[#7EB0FF]" />
                <span>{activeGallery.length} Photos</span>
              </span>
            )}
          </motion.div>
        </AnimatePresence>

        {siblingProducts.length > 1 && (
          <button
            type="button"
            onClick={() => stepSibling(1)}
            aria-label="Inspect next piece"
            className="hidden md:flex absolute right-3 lg:right-6 top-1/2 -translate-y-1/2 z-20 w-11 h-11 rounded-full bg-[#111520]/85 hover:bg-white text-white hover:text-[#050505] border border-white/16 backdrop-blur-xl items-center justify-center shadow-[0_10px_28px_rgba(0,0,0,0.55)] transition-all cursor-pointer"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* RIGHT FLOATING PURCHASE CARD — Zero-scroll on mobile; supports Tinder swipe anywhere on card */}
      <motion.div
        ref={cardSwipeRef}
        initial={{ opacity: 0, y: 18, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 12, scale: 0.98 }}
        transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
        className="pointer-events-auto relative w-full max-w-md md:w-[365px] lg:w-[390px] md:max-h-[76dvh] flex flex-col overflow-hidden rounded-3xl bg-[#161B28]/96 border border-white/24 backdrop-blur-2xl shadow-[0_32px_90px_rgba(0,0,0,0.86),inset_0_1px_0_rgba(255,255,255,0.16)] text-white shrink-0 touch-none"
      >
        <div className="md:flex-1 md:min-h-0 md:overflow-y-auto no-scrollbar px-4 sm:px-6 pt-3.5 sm:pt-5 pb-2.5 sm:pb-3 space-y-2 sm:space-y-3">
          {/* Header Block */}
          <div className="space-y-0.5">
            <p className="hidden md:block text-[10px] font-bold uppercase tracking-[0.24em] text-[#7EB0FF]">
              {product.eyebrow} · {product.era}
            </p>
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="font-heading text-base sm:text-lg md:text-[21px] font-black tracking-tight uppercase leading-tight text-white truncate">
                {product.title}
              </h2>
              <div className="flex items-baseline gap-1 shrink-0">
                <span className="font-heading text-lg sm:text-xl md:text-[22px] font-black text-white">
                  ${activeVariant.recommendPrice.toFixed(2)}
                </span>
                <span className="text-[9px] uppercase tracking-widest text-white/65">
                  USD
                </span>
              </div>
            </div>
          </div>

          {/* Desktop-only description & shipping line; on mobile use clean expandable Details accordion */}
          <p className="hidden md:line-clamp-2 text-xs text-white/80 leading-relaxed">
            {product.description}
          </p>
          <p className="hidden md:block text-[10px] text-emerald-300 font-medium tracking-wide">
            Free Standard Shipping (US &amp; Europe, 8-15d) · Global Express (3-7d)
          </p>

          {/* Mobile Product Info Toggle (E-commerce PDP Accordion) */}
          <div className="md:hidden">
            <button
              type="button"
              onClick={() => setShowMobileDetails((v) => !v)}
              aria-expanded={showMobileDetails}
              className="w-full flex items-center justify-between gap-2 py-1.5 px-3 rounded-xl bg-white/[0.08] border border-white/22 text-[11px] text-white/90 cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5 truncate">
                <Info className="w-3.5 h-3.5 text-[#7EB0FF] shrink-0" />
                <span className="truncate">{product.fabricSpec}</span>
              </span>
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[#7EB0FF] shrink-0">
                <span>{showMobileDetails ? "Hide" : "Details"}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-200 ${
                    showMobileDetails ? "rotate-180" : ""
                  }`}
                />
              </span>
            </button>

            <AnimatePresence initial={false}>
              {showMobileDetails && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.2, ease: "easeOut" }}
                  className="overflow-hidden"
                >
                  <div
                    onTouchStart={(e) => e.stopPropagation()}
                    onTouchMove={(e) => e.stopPropagation()}
                    onTouchEnd={(e) => e.stopPropagation()}
                    className="mt-1.5 p-2.5 rounded-xl bg-[#0B0E16]/92 border border-white/18 space-y-1.5 max-h-[120px] overflow-y-auto overscroll-contain touch-pan-y text-[11px] text-white/85 leading-relaxed"
                  >
                    <p>{product.description}</p>
                    {product.specs.length > 0 && (
                      <ul className="space-y-0.5 text-[10px] text-white/75">
                        {product.specs.map((spec) => (
                          <li key={spec}>• {spec}</li>
                        ))}
                      </ul>
                    )}
                    <p className="text-[10px] text-emerald-300 font-medium">
                      Free Standard Shipping (US &amp; Europe, 8-15d) · Global Express (3-7d)
                    </p>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Compact Configuration Controls: Fit + Colour + Size */}
          <div className="pt-2 border-t border-white/18 space-y-2 sm:space-y-2.5">
            {/* Fit + Colour row on mobile for maximum vertical efficiency */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              {fitOptions.length > 1 && (
                <div
                  role="radiogroup"
                  aria-label="Select Men or Women fit"
                  className="inline-grid grid-cols-2 gap-1 p-0.5 rounded-full bg-white/[0.08] border border-white/22"
                >
                  {fitOptions.map((fit) => {
                    const active = selectedFit === fit;
                    return (
                      <button
                        key={fit}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        data-testid={`fit-option-${fit.toLowerCase()}`}
                        onClick={() => setSelectedFit(fit)}
                        className={`py-1 px-3 rounded-full text-[11px] font-bold uppercase tracking-[0.14em] transition-all duration-200 cursor-pointer border-none ${
                          active
                            ? "bg-white text-[#050505] shadow-sm"
                            : "bg-transparent text-white/80 hover:text-white"
                        }`}
                      >
                        {fit}
                      </button>
                    );
                  })}
                </div>
              )}

              {colorOptions.length > 1 ? (
                <div className="flex items-center gap-2 px-2 py-1 rounded-full bg-white/[0.06] border border-white/16" role="radiogroup" aria-label="Select colorway">
                  {colorOptions.map((col) => {
                    const isSelected = col === selectedColor;
                    return (
                      <button
                        key={col}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        aria-label={`Select color ${col}`}
                        onClick={() => setSelectedColor(col)}
                        className={`w-5 h-5 sm:w-6 sm:h-6 rounded-full cursor-pointer transition-all border ${
                          isSelected
                            ? "ring-2 ring-white ring-offset-2 ring-offset-[#161B28] border-white scale-110"
                            : "border-white/60 hover:scale-105 opacity-95 hover:opacity-100"
                        }`}
                        style={{ backgroundColor: COLOR_SWATCH_MAP[col] ?? product.colorHex }}
                      />
                    );
                  })}
                </div>
              ) : (
                <div className="flex items-center gap-1.5 text-[11px] text-white/80">
                  <span
                    aria-hidden="true"
                    className="w-3 h-3 rounded-full border border-white/60 shrink-0"
                    style={{ backgroundColor: COLOR_SWATCH_MAP[selectedColor] ?? product.colorHex }}
                  />
                  <span className="font-semibold text-white">{selectedColor}</span>
                </div>
              )}
            </div>

            {/* Single-Row Horizontal Size / Specification Selector */}
            <div className="space-y-1.5">
              {sizeChartIdx >= 0 && (
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/60">
                    Size {isApparel ? "(Check chart — runs small)" : ""}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setGalleryIdx(sizeChartIdx);
                      setIsGalleryOpen(true);
                    }}
                    className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[#7EB0FF] hover:text-white transition-colors cursor-pointer bg-transparent border-none p-0"
                  >
                    <Ruler className="w-3 h-3" />
                    <span>Size Guide</span>
                  </button>
                </div>
              )}
              <div
                onTouchStart={(e) => e.stopPropagation()}
                onTouchMove={(e) => e.stopPropagation()}
                onTouchEnd={(e) => e.stopPropagation()}
                className="flex flex-nowrap items-center gap-1.5 overflow-x-auto no-scrollbar overscroll-x-contain touch-pan-x snap-x snap-proximity py-0.5 -mx-1 px-1"
              >
                {filteredVariants.map((variant) => {
                  const isSelected = variant.sku === activeVariant.sku;
                  return (
                    <button
                      key={variant.sku}
                      type="button"
                      onClick={() => setSelectedSize(variant.size)}
                      aria-pressed={isSelected}
                      className={`shrink-0 snap-start min-w-[44px] h-9 px-3 rounded-full text-xs font-bold tracking-wider transition-all duration-200 cursor-pointer border ${
                        isSelected
                          ? "bg-white text-[#050505] border-white shadow-[0_6px_18px_rgba(255,255,255,0.28)]"
                          : "bg-white/[0.08] text-white/90 border-white/22 hover:border-white/45 hover:text-white"
                      }`}
                    >
                      {variant.size}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* PINNED ACTION FOOTER: Quantity + Cardano Blue Add to Bag */}
        <div className="shrink-0 border-t border-white/18 bg-[#111521]/98 px-4 sm:px-6 py-2.5 sm:py-3.5 flex items-center gap-2.5 md:flex-col md:items-stretch md:gap-2.5">
          <div className="flex items-center justify-between md:w-full">
            <span className="hidden md:inline text-xs font-medium text-white/80">Quantity</span>
            <div className="inline-flex items-center rounded-full bg-white/[0.09] border border-white/22 p-0.5 shrink-0">
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                aria-label="Decrease quantity"
                className="w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center text-white/85 hover:text-white hover:bg-white/12 transition-colors cursor-pointer bg-transparent border-none"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span
                data-testid="inspection-quantity"
                className="w-6 sm:w-7 text-center text-xs font-bold text-white"
              >
                {quantity}
              </span>
              <button
                type="button"
                onClick={() => setQuantity((q) => q + 1)}
                aria-label="Increase quantity"
                className="w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center text-white/65 hover:text-white hover:bg-white/10 transition-colors cursor-pointer bg-transparent border-none"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <motion.button
            type="button"
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            onClick={handleConfirmAdd}
            data-testid="add-to-bag-cta"
            style={
              justAdded
                ? {
                    backgroundColor: "#10B981",
                    color: "#052E16",
                    boxShadow: "0 12px 34px rgba(16, 185, 129, 0.4)",
                  }
                : {
                    background: "linear-gradient(135deg, #0055FF 0%, #0033AD 100%)",
                    color: "#FFFFFF",
                    boxShadow: "0 14px 38px rgba(0, 85, 255, 0.48)",
                  }
            }
            className="flex-1 md:flex-none md:w-full py-2.5 sm:py-3.5 px-5 rounded-full font-heading text-xs sm:text-sm font-bold uppercase tracking-[0.18em] flex items-center justify-center gap-2 transition-all duration-300 cursor-pointer border-none"
          >
            {justAdded ? (
              <>
                <span>Added to bag</span>
                <Check className="w-4 h-4 stroke-[2.6]" />
              </>
            ) : (
              <span>Add to bag</span>
            )}
          </motion.button>
        </div>
      </motion.div>

      {/* IN-PLACE FULL POPCUSTOMS PHOTO GALLERY LIGHTBOX MODAL */}
      <AnimatePresence>
        {isGalleryOpen && (
          <motion.div
            key="product-gallery-modal"
            role="dialog"
            aria-modal="true"
            aria-label={`${product.title} photo gallery`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="pointer-events-auto fixed inset-0 z-[100] bg-[#07090F]/95 backdrop-blur-2xl flex flex-col items-center justify-between px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:p-8 touch-none overscroll-none"
          >
            {/* Top Bar: Standard Top-Left Back Button */}
            <div className="w-full max-w-4xl flex items-center justify-between">
              <button
                type="button"
                onClick={() => setIsGalleryOpen(false)}
                aria-label="Back to product"
                className="inline-flex items-center gap-2 h-11 px-3.5 rounded-full bg-white/10 hover:bg-white text-white hover:text-[#050505] border border-white/16 backdrop-blur-xl text-xs font-semibold uppercase tracking-[0.14em] transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back</span>
              </button>
              <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/55 truncate max-w-[55vw]">
                {product.title}
              </span>
            </div>

            {/* Center Swipeable + Pinch-Zoomable Photo Stage + Tucked Counter Pill */}
            <div
              onTouchStart={handleGalleryTouchStart}
              onTouchMove={handleGalleryTouchMove}
              onTouchEnd={handleGalleryTouchEnd}
              onTouchCancel={handleGalleryTouchEnd}
              className="relative flex-1 min-h-0 w-full max-w-3xl flex flex-col items-center justify-center my-2 overflow-hidden touch-none gap-2.5"
            >
              {activeGallery.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    setGalleryIdx((prev) => (prev - 1 + activeGallery.length) % activeGallery.length)
                  }
                  aria-label="Previous photo"
                  className="hidden sm:flex absolute left-2 z-20 w-10 h-10 rounded-full bg-white/10 hover:bg-white text-white hover:text-[#050505] border border-white/15 items-center justify-center transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
              )}

              <div
                ref={galleryTrackRef}
                onClick={handleGalleryStageClick}
                className={`w-full flex-1 min-h-0 max-h-[60dvh] flex items-center justify-center ${
                  activeGallery.length > 1 ? "cursor-pointer" : ""
                }`}
              >
                <img
                  ref={galleryZoomImgRef}
                  src={activeGallery[safeGalleryIdx]}
                  alt={`${product.title} — Photo ${safeGalleryIdx + 1}`}
                  draggable={false}
                  className={`max-h-full max-w-full object-contain rounded-2xl will-change-transform ${
                    safeGalleryIdx > 0 ? "bg-white/95 p-2 shadow-2xl" : "garment-active-shadow"
                  }`}
                />
              </div>

              {/* Tucked Counter Pill Right Under the Photo */}
              <span className="px-3 py-1 rounded-full bg-white/10 border border-white/12 text-[11px] font-mono uppercase tracking-[0.18em] text-white/80 shrink-0">
                {safeGalleryIdx + 1} / {activeGallery.length} · {selectedColor}
              </span>

              {activeGallery.length > 1 && (
                <button
                  type="button"
                  onClick={() => setGalleryIdx((prev) => (prev + 1) % activeGallery.length)}
                  aria-label="Next photo"
                  className="hidden sm:flex absolute right-2 z-20 w-10 h-10 rounded-full bg-white/10 hover:bg-white text-white hover:text-[#050505] border border-white/15 items-center justify-center transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              )}
            </div>

            {/* Bottom Thumbnail Strip (Seated cleanly above bottom edge, completely above HUD) */}
            {activeGallery.length > 1 && (
              <div className="w-full max-w-3xl overflow-x-auto no-scrollbar flex items-center justify-start sm:justify-center gap-2 py-1 shrink-0">
                {activeGallery.map((src, idx) => {
                  const isCurrent = idx === safeGalleryIdx;
                  return (
                    <button
                      key={`${src}-${idx}`}
                      type="button"
                      onClick={() => setGalleryIdx(idx)}
                      aria-label={`View photo ${idx + 1}`}
                      className={`w-14 h-14 sm:w-16 sm:h-16 rounded-xl overflow-hidden shrink-0 border-2 transition-all cursor-pointer p-0.5 ${
                        isCurrent
                          ? "border-[#0055FF] scale-105 bg-white shadow-[0_0_16px_rgba(0,85,255,0.5)]"
                          : "border-white/15 opacity-60 hover:opacity-95 bg-white/90"
                      }`}
                    >
                      <img src={src} alt="" className="w-full h-full object-contain" />
                    </button>
                  );
                })}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

export function InspectionOverlay({
  product,
  siblingProducts,
  onClose,
  onSelectSibling,
  onAddToBag,
}: InspectionOverlayProps) {
  return (
    <AnimatePresence>
      {product && (
        <InspectionDialogContent
          key={product.id}
          product={product}
          siblingProducts={siblingProducts}
          onClose={onClose}
          onSelectSibling={onSelectSibling}
          onAddToBag={onAddToBag}
        />
      )}
    </AnimatePresence>
  );
}
