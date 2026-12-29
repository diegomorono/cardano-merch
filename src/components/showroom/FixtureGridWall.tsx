/**
 * Pseudo-code Logical Map:
 * 1. Define RetailPriceTag sub-component rendering a Target/Walmart-style white rectangular shelf-edge label:
 *    - Top micro-strip with unit specification (weight / volume) and stock indicator.
 *    - Crisp dark condensed product title.
 *    - Large retail price with superscript cents alongside a mini SKU & barcode.
 * 2. Define StoreShelfRow sub-component rendering a realistic retail gondola shelving bay:
 *    - Slotted vertical steel uprights and perforated pegboard backpanel with overhead canopy wash.
 *    - Deep 3D shelf deck where Drinkware & Gear sit flush with contact + cast shadows.
 *    - Front C-channel price rail housing the clipped white rectangular price tags directly on the shelf edge.
 * 3. Render Drinkware and Gear walls using the unified real-store shelf architecture.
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

interface StoreShelfRowProps {
  items: Product[];
  isCompactSingle: boolean;
  onInspectProduct: (product: Product) => void;
}

function formatRetailPrice(price: number): { whole: string; cents: string } {
  const fixed = price.toFixed(2);
  const [whole, cents] = fixed.split(".");
  return { whole, cents };
}

function RetailPriceTag({
  item,
  onClick,
}: {
  item: Product;
  onClick: () => void;
}) {
  const primaryVariant = item.variants[0];
  const price = primaryVariant?.recommendPrice ?? 0;
  const { whole, cents } = formatRetailPrice(price);
  const unitSpec =
    primaryVariant?.size && primaryVariant.size !== "Universal"
      ? `${primaryVariant.size} · ${primaryVariant.weight}G`
      : `${primaryVariant?.weight ?? 0}G UNIT`;
  const shortSku = primaryVariant?.sku?.split("-")[0] ?? item.popcustomsId;

  return (
    <button
      type="button"
      onClick={onClick}
      className="group w-full max-w-[176px] sm:max-w-[205px] mx-auto bg-[#FAFAFA] hover:bg-white text-[#0A0D14] rounded-[4px] border border-black/25 shadow-[0_4px_12px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,1)] overflow-hidden text-left transition-transform duration-200 hover:-translate-y-0.5 active:scale-[0.98] cursor-pointer p-0"
    >
      {/* Top Supermarket Unit-Price Accent Strip */}
      <div className="flex items-center justify-between px-1.5 sm:px-2 py-0.5 bg-[#0033AD] text-white text-[7px] sm:text-[8px] font-bold uppercase tracking-[0.12em]">
        <span className="truncate">{unitSpec}</span>
        <span className="shrink-0 opacity-90">USD</span>
      </div>

      {/* White Label Body: Product Name + Big Retail Price + Micro Barcode */}
      <div className="px-1.5 sm:px-2.5 pt-1 pb-1.5 flex flex-col justify-between gap-1">
        <p className="font-heading text-[9px] sm:text-[11px] font-extrabold uppercase tracking-tight text-[#0A0D14] group-hover:text-[#0033AD] transition-colors line-clamp-2 leading-[1.12] min-h-[20px] sm:min-h-[25px]">
          {item.title}
        </p>

        <div className="flex items-end justify-between gap-1 pt-0.5 border-t border-black/10">
          <div className="flex items-baseline leading-none text-[#050505]">
            <span className="text-[10px] sm:text-xs font-extrabold mr-0.5">$</span>
            <span className="font-heading text-base sm:text-xl font-black tracking-tighter">
              {whole}
            </span>
            <span className="text-[9px] sm:text-[10px] font-extrabold -translate-y-1.5 sm:-translate-y-2 ml-0.5">
              .{cents}
            </span>
          </div>

          {/* Mini Retail Shelf Barcode + SKU */}
          <div className="flex flex-col items-end shrink-0">
            <div
              aria-hidden="true"
              className="flex items-stretch gap-[1px] h-2.5 sm:h-3 opacity-80"
            >
              <span className="w-[1.5px] bg-black" />
              <span className="w-[1px] bg-black" />
              <span className="w-[2px] bg-black" />
              <span className="w-[1px] bg-black" />
              <span className="w-[1.5px] bg-black" />
              <span className="w-[1px] bg-black" />
              <span className="w-[2px] bg-black" />
              <span className="w-[1px] bg-black" />
            </div>
            <span className="text-[6.5px] sm:text-[7.5px] font-mono font-bold text-black/65 leading-none mt-0.5">
              {shortSku}
            </span>
          </div>
        </div>
      </div>
    </button>
  );
}

function StoreShelfRow({
  items,
  isCompactSingle,
  onInspectProduct,
}: StoreShelfRowProps) {
  const gridColsClass =
    items.length === 1
      ? "grid-cols-1 max-w-xs mx-auto"
      : items.length === 2
        ? "grid-cols-2 max-w-xl mx-auto"
        : "grid-cols-3";

  return (
    <div className="relative pt-5 sm:pt-7 pb-3 px-1 sm:px-3">
      {/* Real Retail Gondola Bay Backpanel (Perforated Pegboard + Steel Uprights + Canopy Light) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-2 sm:inset-x-4 top-0 bottom-8 rounded-t-xl vault-pegboard-panel border border-white/14 overflow-hidden"
      >
        {/* Overhead Retail Canopy Strip Light */}
        <div className="absolute inset-x-0 top-0 h-24 bg-[radial-gradient(ellipse_at_top,rgba(255,255,255,0.22)_0%,rgba(148,185,255,0.1)_48%,transparent_80%)]" />
        {/* Left & Right Slotted Steel Gondola Uprights */}
        <div className="absolute inset-y-0 left-0 w-2.5 sm:w-3.5 bg-gradient-to-r from-[#343B4D] via-[#222735] to-[#12151E] border-r border-white/15" />
        <div className="absolute inset-y-0 right-0 w-2.5 sm:w-3.5 bg-gradient-to-l from-[#343B4D] via-[#222735] to-[#12151E] border-l border-white/15" />
      </div>

      {/* Products Standing Squarely ON the Shelf Deck */}
      <div
        className={`relative z-20 grid ${gridColsClass} gap-2 sm:gap-6 px-4 sm:px-10 items-end`}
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
                isCompactSingle
                  ? "h-[clamp(140px,24dvh,220px)] max-w-[260px]"
                  : "h-[clamp(116px,21dvh,195px)]"
              }`}
            >
              {/* Soft Cast Shadow on Shelf Deck */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-1.5 w-[72%] max-w-[155px] h-4 rounded-full bg-black/80 blur-md transition-transform duration-300 group-hover:scale-90 group-hover:opacity-60"
              />
              {/* Tight Contact Shadow Directly Under Product Base */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-0.5 w-[54%] max-w-[120px] h-2 rounded-full bg-black/95 blur-[2px] transition-opacity duration-300 group-hover:opacity-75"
              />

              <img
                src={item.images[0]}
                alt={item.title}
                draggable={false}
                className="relative z-10 max-h-full max-w-full object-contain drop-shadow-[0_10px_14px_rgba(0,0,0,0.75)] group-hover:brightness-110 transition-[filter] duration-300"
              />
            </div>
          </motion.button>
        ))}
      </div>

      {/* Physical Store Shelf Deck + Front Price-Channel Rail with Clipped Supermarket Tags */}
      <div className="relative z-10 -mt-5 sm:-mt-6 mx-0.5 sm:mx-2">
        {/* Deep Horizontal Shelf Top Surface (where products rest) */}
        <div
          aria-hidden="true"
          className="mx-1.5 sm:mx-2.5 h-8 sm:h-11 rounded-t-sm bg-gradient-to-b from-[#232836] via-[#2F3648] to-[#434B61] border-t border-white/20 shadow-[inset_0_10px_22px_rgba(0,0,0,0.72)]"
          style={{
            clipPath: "polygon(2.5% 0%, 97.5% 0%, 100% 100%, 0% 100%)",
          }}
        />

        {/* Real Store Front Price-Channel Strip (C-Channel Rail Holding White Price Tags) */}
        <div className="relative rounded-b-md bg-gradient-to-b from-[#3A4256] via-[#222836] to-[#131722] border-y border-white/22 shadow-[0_22px_44px_rgba(0,0,0,0.88),inset_0_1px_0_rgba(255,255,255,0.3)] px-3 sm:px-8 py-1.5 sm:py-2">
          {/* Upper & Lower Clear Plastic/Metal Rail Lips */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-white/30"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-black/70"
          />

          {/* Clipped White Supermarket Price Tags Directly Inside the Shelf Rail */}
          <div className={`relative z-20 grid ${gridColsClass} gap-2 sm:gap-6 items-stretch`}>
            {items.map((item) => (
              <RetailPriceTag
                key={`${item.id}-tag`}
                item={item}
                onClick={() => onInspectProduct(item)}
              />
            ))}
          </div>
        </div>

        {/* Gondola Shelf Steel Support Brackets */}
        <div
          aria-hidden="true"
          className="pointer-events-none flex justify-between px-4 sm:px-8"
        >
          <div className="w-3 sm:w-4 h-3.5 sm:h-4 bg-gradient-to-b from-[#2E3546] to-[#0F121A] border-x border-b border-white/15 rounded-b-sm shadow-[0_8px_14px_rgba(0,0,0,0.85)]" />
          <div className="w-3 sm:w-4 h-3.5 sm:h-4 bg-gradient-to-b from-[#2E3546] to-[#0F121A] border-x border-b border-white/15 rounded-b-sm shadow-[0_8px_14px_rgba(0,0,0,0.85)]" />
        </div>
      </div>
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
      className="relative w-full h-full flex flex-col items-center justify-center px-3 sm:px-10 pt-[84px] sm:pt-[94px] pb-[84px] sm:pb-[94px] overflow-hidden overscroll-none touch-none select-none"
    >
      <div className="w-full flex flex-col items-center justify-center my-auto">
        {/* Centered Wall Heading — Strictly bounded below Top HUD */}
        <motion.div
          animate={{ opacity: isInspecting ? 0.08 : 1 }}
          transition={{ duration: 0.4 }}
          className="text-center mb-3 sm:mb-5 lg:mb-7 shrink-0"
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
          className={`w-full ${isGear ? "max-w-2xl" : "max-w-4xl"}`}
        >
          <StoreShelfRow
            items={items}
            isCompactSingle={items.length === 1}
            onInspectProduct={onInspectProduct}
          />
        </motion.div>
      </div>
    </section>
  );
}
