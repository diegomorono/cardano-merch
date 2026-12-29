/**
 * Pseudo-code Logical Map:
 * 1. Define stripOuncesFromTitle to remove redundant oz labels from product titles (since FL OZ · ML is printed below).
 * 2. Define RetailShelfTicket in pure white (#FFFFFF) with pure black (#000000) ink:
 *    - Perforated paper tear edges on left/right.
 *    - Bold black product title (without oz), black volume/unit line, bold black price, and crisp black UPC barcode.
 * 3. Wrap the tickets inside a realistic continuous Clear PVC Shelf-Edge Data Strip (portaprecios):
 *    - Top & bottom extruded plastic rail lips mounted flush at the shelf front edge (top-[74.2%] / top-[67.5%]).
 *    - Diagonal & top-edge specular plastic film glare overlay spanning the rail and tickets inside it.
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

const PHYSICAL_HEIGHT_RATIO: Record<string, number> = {
  "1013998": 1.0, // 14oz Travel Mug: 15.0 cm tall
  "1014001": 11.3 / 15.0, // 12oz Coffee Mug: 11.3 cm tall (0.753)
  "1014201": 11.5 / 15.0, // 12oz Tumbler: 11.5 cm tall (0.767)
  "1014168": 1.0, // Desk Mat
};

function formatRetailPrice(price: number): { whole: string; cents: string } {
  const fixed = price.toFixed(2);
  const [whole, cents] = fixed.split(".");
  return { whole, cents };
}

function parseOunces(item: Product): number | null {
  const match = `${item.title} ${item.variants[0]?.size ?? ""}`.match(/(\d+)\s*oz/i);
  return match ? Number(match[1]) : null;
}

function stripOuncesFromTitle(title: string): string {
  return title
    .replace(/\(\s*\d+\s*oz\s*\)/gi, "")
    .replace(/\b\d+\s*oz\b/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function RetailShelfTicket({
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
  const measureLabel = oz && ml ? `${oz} FL OZ · ${ml} ML` : "DESK MAT";
  const cleanTitle = stripOuncesFromTitle(item.title);

  return (
    <button
      type="button"
      onClick={onClick}
      className="group relative w-full max-w-[162px] sm:max-w-[225px] mx-auto bg-white text-black shadow-[0_1px_4px_rgba(0,0,0,0.45)] text-left transition-transform duration-200 hover:scale-[1.02] active:scale-[0.98] cursor-pointer px-2 py-1 sm:px-3 sm:py-1.5"
    >
      {/* Left & Right Perforated Tear Edges */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 -left-[2px] w-[3px]"
        style={{
          backgroundImage:
            "radial-gradient(circle at 0 50%, transparent 1.2px, #FFFFFF 1.4px)",
          backgroundSize: "3px 4px",
        }}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 -right-[2px] w-[3px]"
        style={{
          backgroundImage:
            "radial-gradient(circle at 100% 50%, transparent 1.2px, #FFFFFF 1.4px)",
          backgroundSize: "3px 4px",
        }}
      />

      {/* Pure Black-on-White Retail Label Content */}
      <div className="relative z-10 flex flex-col text-black">
        <p className="font-sans text-[7.5px] sm:text-[10px] font-black uppercase tracking-tight text-black line-clamp-1 leading-tight">
          {cleanTitle}
        </p>
        <p className="font-sans text-[6px] sm:text-[7.5px] font-bold uppercase tracking-wider text-black leading-tight mt-[1px]">
          {measureLabel}
        </p>

        <div className="flex items-end justify-between gap-1.5 mt-0.5 pt-0.5 border-t border-black/25">
          <div className="flex items-start leading-none text-black">
            <span className="text-[8px] sm:text-[10px] font-black mt-[1px] mr-[1px]">$</span>
            <span className="font-sans text-sm sm:text-xl font-black tracking-[-0.04em] leading-[0.88]">
              {whole}
            </span>
            <span className="text-[7.5px] sm:text-[9.5px] font-black leading-none mt-[1px] ml-[1px]">
              {cents}
            </span>
          </div>

          {/* Crisp Black UPC-Style Barcode */}
          <div aria-hidden="true" className="flex items-stretch gap-[1px] h-2.5 sm:h-3 mb-[1px]">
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
        </div>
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

          {/* Products Standing Flush ON the Photographed Shelf Surface (Zero Floating) */}
          <div
            className={`absolute inset-x-0 ${
              isGear ? "bottom-[33.2%]" : "bottom-[26.8%]"
            } z-20 grid ${gridColsClass} gap-2 sm:gap-8 px-4 sm:px-14 items-end`}
          >
            {items.map((item) => {
              const heightRatio =
                PHYSICAL_HEIGHT_RATIO[item.popcustomsId ?? ""] ?? 1;
              return (
                <motion.button
                  key={item.id}
                  type="button"
                  data-testid={`fixture-item-${item.id}`}
                  whileHover={{ y: -4, scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  transition={{ type: "spring", stiffness: 320, damping: 24 }}
                  onClick={() => onInspectProduct(item)}
                  className="group relative flex flex-col items-center justify-end bg-transparent border-none p-0 cursor-pointer focus:outline-none"
                >
                  <div
                    className={`relative flex items-end justify-center w-full ${
                      isGear
                        ? "h-[clamp(112px,23dvh,215px)] max-w-[260px]"
                        : "h-[clamp(108px,23dvh,220px)]"
                    }`}
                  >
                    {/* Soft Rear Cast Shadow on Shelf Surface Behind Base */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute bottom-0 w-[68%] max-w-[145px] h-2.5 rounded-full bg-black/75 blur-[5px] transition-opacity duration-300 group-hover:opacity-55"
                    />
                    {/* Tight Ambient-Occlusion Contact Shadow Directly Under Base */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute bottom-0 w-[52%] max-w-[115px] h-1 rounded-full bg-black/95 blur-[1.5px]"
                    />
                    <img
                      src={item.images[0]}
                      alt={item.title}
                      draggable={false}
                      style={{ height: `${Math.round(heightRatio * 1000) / 10}%` }}
                      className="relative z-10 w-auto max-w-full object-contain object-bottom group-hover:brightness-110 transition-[filter] duration-300"
                    />
                  </div>
                </motion.button>
              );
            })}
          </div>

          {/* Continuous Clear PVC Shelf-Edge Data Strip (Portaprecios Rail + Plastic Film Sleeve) */}
          <div
            className={`absolute inset-x-0 ${
              isGear ? "top-[67.5%]" : "top-[74.2%]"
            } z-30`}
          >
            {/* Full-Width Clear Plastic Rail Housing */}
            <div className="relative w-full bg-white/[0.08] border-t-2 border-t-white/45 border-b-2 border-b-white/30 shadow-[0_6px_14px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.4)] py-[3px] sm:py-1 px-2.5 sm:px-14">
              {/* White Paper Tickets Slotted Inside the Plastic Film */}
              <div className={`relative z-10 grid ${gridColsClass} gap-1.5 sm:gap-8 items-center`}>
                {items.map((item) => (
                  <RetailShelfTicket
                    key={`${item.id}-sticker`}
                    item={item}
                    onClick={() => onInspectProduct(item)}
                  />
                ))}
              </div>

              {/* Continuous Clear Plastic Film Glare & Sleeve Reflection Over Everything */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-20"
                style={{
                  background:
                    "linear-gradient(108deg, rgba(255,255,255,0) 12%, rgba(255,255,255,0.22) 24%, rgba(255,255,255,0.03) 38%, rgba(255,255,255,0) 64%, rgba(255,255,255,0.16) 76%, rgba(255,255,255,0) 88%), linear-gradient(180deg, rgba(255,255,255,0.26) 0%, rgba(255,255,255,0.02) 32%, rgba(0,0,0,0.08) 100%)",
                }}
              />
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
