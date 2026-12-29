/**
 * Pseudo-code Logical Map:
 * 1. Define MiniQrSvg for a crisp deterministic black-on-white QR code inside the shelf-edge ticket.
 * 2. Define RetailShelfTicket modeled after real physical store shelf-edge paper labels (portaprecios):
 *    - Horizontal low-profile white paper ticket with perforated serrated left & right tear edges.
 *    - Pure black-on-white retail typography: SKU + volume (FL OZ · ML) or unit, product title, bold price, mini barcode, and QR code.
 *    - Subtle clear-plastic shelf-rail gloss overlay so the ticket looks physically slotted onto the front lip of the shelf.
 * 3. Mount products directly on the photographed shelf surface and clip the tickets directly onto the shelf's front edge lip (tope).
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
      className="w-4 h-4 sm:w-6 sm:h-6 shrink-0 bg-white"
    >
      {cells.map(([x, y]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill="#111111" />
      ))}
    </svg>
  );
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
  const measureLabel = oz && ml ? `${oz} FL OZ · ${ml} ML` : "DESK MAT · 1 EA";
  const shortSku =
    primaryVariant?.sku?.replace(/[^A-Z0-9]/g, "") ?? item.popcustomsId ?? item.id;

  return (
    <button
      type="button"
      onClick={onClick}
      className="group relative w-full max-w-[165px] sm:max-w-[235px] mx-auto bg-[#FCFCFA] hover:bg-white text-[#111111] shadow-[0_2px_6px_rgba(0,0,0,0.65),0_0_0_1px_rgba(0,0,0,0.35)] text-left transition-transform duration-200 hover:-translate-y-0.5 active:scale-[0.98] cursor-pointer px-2 py-1 sm:px-3 sm:py-1.5"
    >
      {/* Left & Right Perforated Tear Edges (like real roll-paper shelf labels) */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 -left-[2px] w-[3px]"
        style={{
          backgroundImage:
            "radial-gradient(circle at 0 50%, transparent 1.2px, #FCFCFA 1.4px)",
          backgroundSize: "3px 4px",
        }}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 -right-[2px] w-[3px]"
        style={{
          backgroundImage:
            "radial-gradient(circle at 100% 50%, transparent 1.2px, #FCFCFA 1.4px)",
          backgroundSize: "3px 4px",
        }}
      />

      {/* Clear Plastic Shelf-Channel Specular Gloss */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-white/35 via-transparent to-black/10"
      />

      {/* Horizontal Ticket Content: Compact & Crisp Black-on-White */}
      <div className="relative z-10 flex items-center justify-between gap-1.5 sm:gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-1 text-[6px] sm:text-[7.5px] font-bold uppercase tracking-wider text-black/65 leading-none">
            <span className="truncate">SKU {shortSku}</span>
            <span className="shrink-0">{measureLabel}</span>
          </div>

          <p className="font-sans text-[7.5px] sm:text-[10px] font-black uppercase tracking-tight text-[#111111] line-clamp-1 leading-tight mt-0.5">
            {item.title}
          </p>

          <div className="flex items-end justify-between gap-1 mt-0.5">
            <div className="flex items-start leading-none text-[#050505]">
              <span className="text-[8px] sm:text-[10px] font-black mt-[1px] mr-[1px]">$</span>
              <span className="font-sans text-sm sm:text-xl font-black tracking-[-0.04em] leading-[0.88]">
                {whole}
              </span>
              <span className="text-[7.5px] sm:text-[9.5px] font-black leading-none mt-[1px] ml-[1px]">
                {cents}
              </span>
            </div>

            {/* Mini UPC Barcode */}
            <div aria-hidden="true" className="hidden sm:flex items-stretch gap-[1px] h-2.5 opacity-85 mb-[1px]">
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

        {/* Right Side Scannable QR Code */}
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
              isGear ? "bottom-[32.5%]" : "bottom-[27.5%]"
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

          {/* Shelf-Edge Price Strip Holder + Perforated White Tickets Stuck Directly on the Shelf Lip (Tope) */}
          <div
            className={`absolute inset-x-0 ${
              isGear ? "bottom-[23%] sm:bottom-[24%]" : "bottom-[17.5%] sm:bottom-[18.5%]"
            } z-30 px-2 sm:px-10`}
          >
            {/* Subtle Transparent Shelf-Edge Portaprecios Channel Backing */}
            <div className="relative rounded-[2px] bg-black/25 border-y border-white/25 backdrop-blur-[1px] py-0.5 px-1 sm:px-4">
              <div className={`grid ${gridColsClass} gap-1.5 sm:gap-8 items-center`}>
                {items.map((item) => (
                  <RetailShelfTicket
                    key={`${item.id}-sticker`}
                    item={item}
                    onClick={() => onInspectProduct(item)}
                  />
                ))}
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
