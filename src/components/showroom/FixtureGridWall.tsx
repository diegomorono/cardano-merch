/**
 * Pseudo-code Logical Map:
 * 1. Define MiniQrSvg for a crisp deterministic black-on-white QR code on each retail sticker.
 * 2. Define RetailPriceSticker modeled after real Walmart/Target black-on-white shelf labels:
 *    - Pure white adhesive paper sticker with black condensed typography (no colored badges or $/oz sub-labels).
 *    - Top: bold black product title + volume/unit measure (e.g. "14 FL OZ · 414 ML" or "DESK MAT · 1 EA").
 *    - Middle: prominent bold black supermarket price with superscript cents ($34^00).
 *    - Bottom: UPC-style black barcode + SKU on the left, QR code on the right.
 * 3. Define PhotorealStoreShelf rendering the real photographed retail bay (drinkware-shelf.jpg / gear-shelf.jpg):
 *    - Transparent product cutouts seated directly on the photographed shelf surface with contact shadows.
 *    - Pure white supermarket price stickers mounted on the front shelf edge directly below each item.
 */

"use client";

import { motion } from "framer-motion";
import { Product } from "./types";

interface FixtureGridWallProps {
  variant: "drinkware" | "gear";
  title: string;
  subtitle: string;
  items: Product[];
  onInspectProduct: (product: Product) => void;
  isInspecting: boolean;
}

function formatRetailPrice(price: number): { whole: string; cents: string } {
  const fixed = price.toFixed(2);
  const [whole, cents] = fixed.split(".");
  return { whole, cents };
}

function parseOunces(item: Product): number | null {
  const match = `${item.title} ${item.variants[0]?.size ?? ""}`.match(/(\d+)\s*oz/i);
  return match ? Number(match[1]) : null;
}

function MiniQrSvg({ seed }: { seed: string }) {
  const hash = seed.split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const cells: Array<[number, number]> = [];
  for (let r = 0; r < 7; r++) {
    for (let c = 0; c < 7; c++) {
      const inTopLeft = r < 3 && c < 3;
      const inTopRight = r < 3 && c >= 4;
      const inBottomLeft = r >= 4 && c < 3;
      if (inTopLeft || inTopRight || inBottomLeft) {
        const localR = r >= 4 ? r - 4 : r;
        const localC = c >= 4 ? c - 4 : c;
        if (
          localR === 0 ||
          localR === 2 ||
          localC === 0 ||
          localC === 2 ||
          (localR === 1 && localC === 1)
        ) {
          cells.push([c, r]);
        }
      } else if ((r * 7 + c + hash) % 2 === 0) {
        cells.push([c, r]);
      }
    }
  }

  return (
    <svg
      viewBox="0 0 7 7"
      aria-hidden="true"
      className="w-5 h-5 sm:w-6 sm:h-6 shrink-0 bg-white"
    >
      {cells.map(([x, y]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill="#111111" />
      ))}
    </svg>
  );
}

function RetailPriceSticker({
  item,
  onClick,
}: {
  item: Product;
  onClick: () => void;
}) {
  const primaryVariant = item.variants[0];
  const price = primaryVariant?.recommendPrice ?? 0;
  const { whole, cents } = formatRetailPrice(price);
  const oz = parseOunces(item);
  const ml = oz ? Math.round(oz * 29.5735) : null;
  const measureLabel = oz && ml ? `${oz} FL OZ · ${ml} ML` : "DESK MAT · 1 EA";
  const shortSku =
    primaryVariant?.sku?.replace(/[^A-Z0-9]/g, "") ?? item.popcustomsId ?? item.id;

  return (
    <button
      type="button"
      onClick={onClick}
      className="group w-full max-w-[160px] sm:max-w-[205px] mx-auto bg-white hover:bg-[#FAFAFA] text-[#111111] rounded-[2px] border border-black/30 shadow-[0_3px_10px_rgba(0,0,0,0.55)] overflow-hidden text-left transition-transform duration-200 hover:-translate-y-0.5 active:scale-[0.98] cursor-pointer px-1.5 py-1 sm:px-2 sm:py-1.5"
    >
      {/* Product Name + Volume/Unit (Pure Black on White) */}
      <p className="font-sans text-[8px] sm:text-[10px] font-black uppercase tracking-tight text-[#111111] line-clamp-1 leading-tight">
        {item.title}
      </p>
      <p className="font-sans text-[6.5px] sm:text-[7.5px] font-bold uppercase tracking-wider text-black/75 leading-tight mt-[1px]">
        {measureLabel}
      </p>

      {/* Big Supermarket Price + Barcode & QR */}
      <div className="flex items-end justify-between gap-1 mt-0.5 pt-0.5 border-t border-black/20">
        <div className="flex flex-col justify-end min-w-0">
          <div className="flex items-start leading-none text-[#050505]">
            <span className="text-[9px] sm:text-[11px] font-black mt-0.5 mr-[1px]">$</span>
            <span className="font-sans text-base sm:text-[22px] font-black tracking-[-0.04em] leading-[0.88]">
              {whole}
            </span>
            <span className="text-[8px] sm:text-[10px] font-black leading-none mt-0.5 ml-[1px]">
              {cents}
            </span>
          </div>

          {/* UPC-Style Barcode + SKU */}
          <div className="flex items-center gap-1 mt-1">
            <div aria-hidden="true" className="flex items-stretch gap-[1px] h-2 sm:h-2.5">
              <span className="w-[1.5px] bg-black" />
              <span className="w-[1px] bg-black" />
              <span className="w-[2px] bg-black" />
              <span className="w-[1px] bg-black" />
              <span className="w-[1px] bg-black" />
              <span className="w-[2px] bg-black" />
              <span className="w-[1.5px] bg-black" />
              <span className="w-[1px] bg-black" />
              <span className="w-[1.5px] bg-black" />
            </div>
            <span className="text-[6px] sm:text-[7px] font-mono font-bold text-black/80 leading-none truncate">
              {shortSku}
            </span>
          </div>
        </div>

        {/* Bottom-Right QR Code */}
        <MiniQrSvg seed={item.popcustomsId ?? item.id} />
      </div>
    </button>
  );
}

export function FixtureGridWall({
  variant,
  title,
  subtitle,
  items,
  onInspectProduct,
  isInspecting,
}: FixtureGridWallProps) {
  const isGear = variant === "gear";
  const shelfImageSrc = isGear
    ? "/showroom/fixtures/gear-shelf.jpg"
    : "/showroom/fixtures/drinkware-shelf.jpg";
  const gridColsClass =
    items.length === 1
      ? "grid-cols-1 max-w-xs mx-auto"
      : items.length === 2
        ? "grid-cols-2 max-w-xl mx-auto"
        : "grid-cols-3";

  return (
    <section
      aria-label={`${title} Display Wall`}
      className="relative w-full h-full flex flex-col items-center justify-center px-2.5 sm:px-8 pt-[76px] sm:pt-[90px] pb-[78px] sm:pb-[92px] overflow-hidden overscroll-none touch-none select-none"
    >
      <div className="w-full flex flex-col items-center justify-center my-auto">
        {/* Centered Wall Heading */}
        <motion.div
          animate={{ opacity: isInspecting ? 0.08 : 1 }}
          transition={{ duration: 0.4 }}
          className="text-center mb-2 sm:mb-4 shrink-0"
        >
          <p className="text-[9px] sm:text-[10px] font-bold uppercase tracking-[0.34em] text-[#7EB0FF]">
            {subtitle}
          </p>
          <h2 className="font-heading text-xl sm:text-2xl lg:text-3xl font-black uppercase tracking-tight text-white mt-0.5">
            {title}
          </h2>
        </motion.div>

        {/* Photorealistic Physical Store Shelf Bay */}
        <motion.div
          animate={{
            opacity: isInspecting ? 0 : 1,
            scale: isInspecting ? 0.95 : 1,
          }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          className="relative w-full max-w-5xl aspect-[4/3] sm:aspect-[16/9] max-h-[64dvh] rounded-2xl overflow-hidden border border-white/18 shadow-[0_32px_90px_rgba(0,0,0,0.88)]"
        >
          {/* Real Architectural Store Shelf Photograph */}
          <img
            src={shelfImageSrc}
            alt={`${title} physical store display shelf`}
            draggable={false}
            className="absolute inset-0 w-full h-full object-cover object-center pointer-events-none select-none"
          />

          {/* Products Standing Directly ON the Photographed Shelf Surface */}
          <div
            className={`absolute inset-x-0 ${
              isGear ? "bottom-[31%]" : "bottom-[27%]"
            } z-20 grid ${gridColsClass} gap-2 sm:gap-8 px-4 sm:px-14 items-end`}
          >
            {items.map((item) => (
              <motion.button
                key={item.id}
                type="button"
                data-testid={`fixture-item-${item.id}`}
                whileHover={{ y: -5, scale: 1.03 }}
                whileTap={{ scale: 0.98 }}
                transition={{ type: "spring", stiffness: 320, damping: 24 }}
                onClick={() => onInspectProduct(item)}
                className="group relative flex flex-col items-center bg-transparent border-none p-0 cursor-pointer focus:outline-none"
              >
                <div
                  className={`relative flex items-end justify-center w-full ${
                    isGear
                      ? "h-[clamp(115px,24dvh,220px)] max-w-[260px]"
                      : "h-[clamp(96px,22dvh,205px)]"
                  }`}
                >
                  {/* Realistic Cast & Contact Shadows on the Physical Shelf Surface */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -bottom-1.5 w-[72%] max-w-[155px] h-3.5 rounded-full bg-black/80 blur-md transition-transform duration-300 group-hover:scale-90 group-hover:opacity-60"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -bottom-0.5 w-[54%] max-w-[120px] h-1.5 rounded-full bg-black/95 blur-[2px]"
                  />
                  <img
                    src={item.images[0]}
                    alt={item.title}
                    draggable={false}
                    className="relative z-10 max-h-full max-w-full object-contain drop-shadow-[0_12px_18px_rgba(0,0,0,0.78)] group-hover:brightness-110 transition-[filter] duration-300"
                  />
                </div>
              </motion.button>
            ))}
          </div>

          {/* Pure Black-on-White Supermarket Stickers Stuck to the Front Edge of the Shelf */}
          <div
            className={`absolute inset-x-0 ${
              isGear ? "bottom-[5%] sm:bottom-[7%]" : "bottom-[4%] sm:bottom-[6%]"
            } z-30 grid ${gridColsClass} gap-1.5 sm:gap-8 px-2.5 sm:px-14 items-start`}
          >
            {items.map((item) => (
              <RetailPriceSticker
                key={`${item.id}-sticker`}
                item={item}
                onClick={() => onInspectProduct(item)}
              />
            ))}
          </div>
        </motion.div>
      </div>
    </section>
  );
}
