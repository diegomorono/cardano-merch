/**
 * Pseudo-code Logical Map:
 * 1. Define MiniQrSvg & RetailBarcode helpers for authentic supermarket sticker graphics.
 * 2. Define RetailPriceSticker sub-component modeled after real Walmart/Target/supermarket adhesive shelf stickers:
 *    - Classic yellow UNIT PRICE box ($/FL OZ for drinkware, $/EA for gear) + dual FL OZ / ML measurement.
 *    - Condensed black retail product title.
 *    - Large bold supermarket price with superscript cents ($34^00).
 *    - UPC-style barcode + numeric code on bottom-left and crisp SVG QR code on bottom-right.
 * 3. Define DrinkwareWallBay (recessed 3D illuminated retail alcove + full-width stone/brushed-metal shelf + C-channel price strip)
 *    and GearCounterDisplay (flagship hardware demo counter plinth with angled presentation surface + front price rail).
 * 4. Render Drinkware and Gear walls as true physical-to-digital store fixtures.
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
  // Deterministic 7x7 QR-style matrix with 3 corner finder patterns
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
        if (localR === 0 || localR === 2 || localC === 0 || localC === 2 || (localR === 1 && localC === 1)) {
          cells.push([c, r]);
        }
      } else if (((r * 7 + c + hash) % 2) === 0) {
        cells.push([c, r]);
      }
    }
  }

  return (
    <svg
      viewBox="0 0 7 7"
      aria-hidden="true"
      className="w-5 h-5 sm:w-6 sm:h-6 shrink-0 bg-white p-[1px] border border-black/20"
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
  const unitPriceLabel = oz
    ? `$${(price / oz).toFixed(2)}/FL OZ`
    : `$${price.toFixed(2)}/EA`;
  const measureLabel = oz && ml ? `${oz} FL OZ · ${ml} ML` : "DESK MAT · 1 EA";
  const shortSku = primaryVariant?.sku?.replace(/[^A-Z0-9]/g, "") ?? item.popcustomsId ?? item.id;

  return (
    <button
      type="button"
      onClick={onClick}
      className="group w-full max-w-[178px] sm:max-w-[215px] mx-auto bg-[#FBFBF9] hover:bg-white text-[#111111] rounded-[2px] border border-black/30 shadow-[0_2px_8px_rgba(0,0,0,0.45),inset_0_0_0_1px_rgba(255,255,255,0.9)] overflow-hidden text-left transition-transform duration-200 hover:-translate-y-0.5 active:scale-[0.98] cursor-pointer p-1 sm:p-1.5"
    >
      {/* Row 1: Classic Supermarket Yellow Unit-Price Box + Volume/Measure */}
      <div className="flex items-center justify-between gap-1 mb-0.5 sm:mb-1">
        <span className="inline-flex items-center px-1 py-[1px] bg-[#FACC15] text-[#111111] text-[6.5px] sm:text-[7.5px] font-black uppercase tracking-tight leading-none rounded-[1px] border border-black/15 shrink-0">
          {unitPriceLabel}
        </span>
        <span className="text-[6.5px] sm:text-[7.5px] font-bold uppercase tracking-tight text-black/70 truncate">
          {measureLabel}
        </span>
      </div>

      {/* Row 2: Condensed Bold Supermarket Item Title */}
      <p className="font-sans text-[8.5px] sm:text-[10.5px] font-black uppercase tracking-tight text-[#111111] group-hover:text-[#0033AD] transition-colors line-clamp-1 leading-tight">
        {item.title}
      </p>

      {/* Row 3: Huge Supermarket Price + Barcode & Scannable QR */}
      <div className="flex items-end justify-between gap-1.5 mt-0.5 pt-0.5 border-t border-black/15">
        <div className="flex flex-col justify-end">
          <div className="flex items-start leading-none text-[#050505]">
            <span className="text-[9px] sm:text-[11px] font-black mt-0.5 mr-[1px]">$</span>
            <span className="font-sans text-lg sm:text-[23px] font-black tracking-[-0.04em] leading-[0.9]">
              {whole}
            </span>
            <span className="text-[8.5px] sm:text-[10px] font-black leading-none mt-0.5 ml-[1px] underline decoration-1">
              {cents}
            </span>
          </div>
          {/* UPC-style Barcode */}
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
            <span className="text-[6px] sm:text-[7px] font-mono font-bold text-black/75 leading-none">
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

function DrinkwareWallBay({
  items,
  onInspectProduct,
}: {
  items: Product[];
  onInspectProduct: (product: Product) => void;
}) {
  return (
    <div className="relative pt-6 sm:pt-9 pb-2 px-1 sm:px-3">
      {/* Recessed 3D Physical Store Alcove (Warm Lit Back Wall + Perspective Side Returns) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-2 sm:inset-x-5 top-0 bottom-10 rounded-t-lg overflow-hidden border-t border-x border-white/18 shadow-[inset_0_24px_60px_rgba(0,0,0,0.65)]"
        style={{
          background:
            "linear-gradient(180deg, #272D3C 0%, #1E2330 58%, #151923 100%)",
        }}
      >
        {/* Warm Architectural Track Spotlights Washing Down onto Mugs */}
        <div
          className="absolute inset-x-0 top-0 h-32"
          style={{
            background:
              "radial-gradient(ellipse 80% 90% at 50% 0%, rgba(255,244,228,0.24) 0%, rgba(165,195,255,0.1) 52%, transparent 85%)",
          }}
        />
        {/* Left & Right 3D Perspective Side-Wall Cheeks */}
        <div
          className="absolute inset-y-0 left-0 w-4 sm:w-8 bg-gradient-to-r from-[#0E1118] via-[#1B202C] to-transparent border-r border-white/10"
          style={{ clipPath: "polygon(0 0, 100% 6%, 100% 94%, 0 100%)" }}
        />
        <div
          className="absolute inset-y-0 right-0 w-4 sm:w-8 bg-gradient-to-l from-[#0E1118] via-[#1B202C] to-transparent border-l border-white/10"
          style={{ clipPath: "polygon(0 6%, 100% 0, 100% 100%, 0 94%)" }}
        />
        {/* Subtle Horizontal Retail Slatwall Grooves */}
        <div
          className="absolute inset-0 opacity-20"
          style={{
            backgroundImage:
              "repeating-linear-gradient(180deg, transparent 0px, transparent 22px, rgba(0,0,0,0.65) 23px, rgba(255,255,255,0.08) 24px)",
          }}
        />
      </div>

      {/* Drinkware Products Standing Squarely ON the Physical Shelf Deck */}
      <div className="relative z-20 grid grid-cols-3 gap-2 sm:gap-8 px-4 sm:px-14 items-end">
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
            <div className="relative flex items-end justify-center w-full h-[clamp(116px,22dvh,200px)]">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-1.5 w-[72%] max-w-[155px] h-4 rounded-full bg-black/80 blur-md transition-transform duration-300 group-hover:scale-90 group-hover:opacity-60"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-0.5 w-[52%] max-w-[115px] h-2 rounded-full bg-black/95 blur-[2px] transition-opacity duration-300 group-hover:opacity-75"
              />
              <img
                src={item.images[0]}
                alt={item.title}
                draggable={false}
                className="relative z-10 max-h-full max-w-full object-contain drop-shadow-[0_10px_14px_rgba(0,0,0,0.72)] group-hover:brightness-110 transition-[filter] duration-300"
              />
            </div>
          </motion.button>
        ))}
      </div>

      {/* Physical Thick Store Shelf Deck + Brushed Metal Price-Tag Rail */}
      <div className="relative z-10 -mt-5 sm:-mt-6 mx-0.5 sm:mx-2">
        {/* Top Shelf Surface (Matte Architectural Stone / Slate Deck) */}
        <div
          aria-hidden="true"
          className="mx-1.5 sm:mx-3 h-9 sm:h-12 bg-gradient-to-b from-[#2A303E] via-[#3A4255] to-[#525C73] border-t border-white/25 shadow-[inset_0_10px_22px_rgba(0,0,0,0.68)]"
          style={{
            clipPath: "polygon(2% 0%, 98% 0%, 100% 100%, 0% 100%)",
          }}
        />

        {/* Front Brushed-Aluminum Shelf Edge & Clear Price-Tag Channel with White Stickers */}
        <div className="relative rounded-b-sm bg-gradient-to-b from-[#8B95A8] via-[#4D5567] to-[#232836] border-y border-white/30 shadow-[0_24px_48px_rgba(0,0,0,0.9),inset_0_1px_0_rgba(255,255,255,0.55)] px-2.5 sm:px-10 py-1.5 sm:py-2">
          <div className="relative z-20 grid grid-cols-3 gap-1.5 sm:gap-8 items-stretch">
            {items.map((item) => (
              <RetailPriceSticker
                key={`${item.id}-sticker`}
                item={item}
                onClick={() => onInspectProduct(item)}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function GearCounterDisplay({
  items,
  onInspectProduct,
}: {
  items: Product[];
  onInspectProduct: (product: Product) => void;
}) {
  return (
    <div className="relative pt-4 sm:pt-6 pb-2 px-2 sm:px-6 max-w-xl mx-auto">
      {/* Overhead Flagship Hardware Demo Spotlight */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-10 top-0 h-32 rounded-full bg-[radial-gradient(ellipse_at_top,rgba(255,248,236,0.22)_0%,rgba(0,85,255,0.08)_50%,transparent_80%)] blur-xl"
      />

      {items.map((item) => (
        <div key={item.id} className="relative flex flex-col items-center">
          {/* Physical Angled Hardware Demo Counter / Presentation Podium */}
          <motion.button
            type="button"
            data-testid={`fixture-item-${item.id}`}
            whileHover={{ y: -4, scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            transition={{ type: "spring", stiffness: 320, damping: 24 }}
            onClick={() => onInspectProduct(item)}
            className="group relative w-full flex flex-col items-center bg-transparent border-none p-0 cursor-pointer focus:outline-none"
          >
            {/* Desk Pad Resting on Angled Flagship Display Table */}
            <div className="relative z-20 flex items-end justify-center w-full h-[clamp(145px,24dvh,225px)] max-w-[300px]">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-1.5 w-[80%] h-5 rounded-full bg-black/85 blur-md"
              />
              <img
                src={item.images[0]}
                alt={item.title}
                draggable={false}
                className="relative z-10 max-h-full max-w-full object-contain drop-shadow-[0_14px_20px_rgba(0,0,0,0.8)] group-hover:brightness-110 transition-[filter] duration-300"
              />
            </div>
          </motion.button>

          {/* Physical Store Demo Table Surface + Front Brushed Metal Edge & White Price Sticker */}
          <div className="relative z-10 -mt-6 sm:-mt-7 w-full">
            <div
              aria-hidden="true"
              className="mx-2 sm:mx-4 h-12 sm:h-16 bg-gradient-to-b from-[#252A36] via-[#343B4C] to-[#4A5368] border-t border-white/25 shadow-[inset_0_12px_26px_rgba(0,0,0,0.7)]"
              style={{
                clipPath: "polygon(6% 0%, 94% 0%, 100% 100%, 0% 100%)",
              }}
            />

            <div className="relative rounded-b-md bg-gradient-to-b from-[#8B95A8] via-[#4A5264] to-[#1E2330] border-y border-white/30 shadow-[0_26px_52px_rgba(0,0,0,0.92),inset_0_1px_0_rgba(255,255,255,0.5)] px-4 py-2 flex justify-center">
              <RetailPriceSticker
                item={item}
                onClick={() => onInspectProduct(item)}
              />
            </div>

            {/* Demo Table Pedestal Shadow / Base */}
            <div
              aria-hidden="true"
              className="mx-auto w-[68%] h-5 sm:h-7 bg-gradient-to-b from-[#171B25] to-[#0B0D13] border-x border-white/10 shadow-[0_16px_32px_rgba(0,0,0,0.9)]"
            />
          </div>
        </div>
      ))}
    </div>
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

  return (
    <section
      aria-label={`${title} Display Wall`}
      className="relative w-full h-full flex flex-col items-center justify-center px-2.5 sm:px-10 pt-[80px] sm:pt-[94px] pb-[82px] sm:pb-[94px] overflow-hidden overscroll-none touch-none select-none"
    >
      <div className="w-full flex flex-col items-center justify-center my-auto">
        {/* Centered Wall Heading */}
        <motion.div
          animate={{ opacity: isInspecting ? 0.08 : 1 }}
          transition={{ duration: 0.4 }}
          className="text-center mb-2 sm:mb-5 shrink-0"
        >
          <p className="text-[9px] sm:text-[10px] font-bold uppercase tracking-[0.34em] text-[#7EB0FF]">
            {subtitle}
          </p>
          <h2 className="font-heading text-xl sm:text-2xl lg:text-3xl font-black uppercase tracking-tight text-white mt-0.5">
            {title}
          </h2>
        </motion.div>

        <motion.div
          animate={{
            opacity: isInspecting ? 0 : 1,
            scale: isInspecting ? 0.94 : 1,
          }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          className={`w-full ${isGear ? "max-w-xl" : "max-w-4xl"}`}
        >
          {isGear ? (
            <GearCounterDisplay
              items={items}
              onInspectProduct={onInspectProduct}
            />
          ) : (
            <DrinkwareWallBay
              items={items}
              onInspectProduct={onInspectProduct}
            />
          )}
        </motion.div>
      </div>
    </section>
  );
}
