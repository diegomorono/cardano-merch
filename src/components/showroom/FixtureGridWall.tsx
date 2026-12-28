/**
 * Pseudo-code Logical Map:
 * 1. Define StoreShelfRow sub-component rendering a realistic architectural boutique shelf:
 *    - Vertical brushed-steel wall pilasters and recessed overhead LED spotlight wash.
 *    - 3D perspective shelf deck where product bases sit flush with dual-layer AO contact shadows.
 *    - Machined brushed-titanium shelf fascia lip, under-shelf LED diffuser, and steel L-brackets.
 *    - Boutique retail shelf placards below each item displaying title and price.
 * 2. Render Drinkware and Gear walls using the unified realistic store shelf architecture.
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

function StoreShelfRow({
  items,
  isCompactSingle,
  onInspectProduct,
}: StoreShelfRowProps) {
  const gridColsClass =
    items.length === 1
      ? "grid-cols-1 max-w-sm mx-auto"
      : items.length === 2
        ? "grid-cols-2 max-w-2xl mx-auto"
        : "grid-cols-3";

  return (
    <div className="relative pt-4 sm:pt-6 pb-2">
      {/* Recessed Wall Niche & Overhead Store Spotlight Wash */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-3 sm:inset-x-6 top-0 bottom-12 rounded-t-2xl bg-gradient-to-b from-white/[0.045] via-white/[0.015] to-transparent border-t border-x border-white/[0.06]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-12 top-0 h-28 bg-[radial-gradient(ellipse_at_top,rgba(205,222,255,0.16)_0%,rgba(0,85,255,0.05)_50%,transparent_80%)]"
      />

      {/* Left & Right Vertical Steel Wall Pilasters */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-0 bottom-6 left-2 sm:left-5 w-1.5 sm:w-2 rounded-full vault-shelf-pilaster opacity-85"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-0 bottom-6 right-2 sm:right-5 w-1.5 sm:w-2 rounded-full vault-shelf-pilaster opacity-85"
      />

      {/* Products Standing Directly on the Shelf Surface */}
      <div
        className={`relative z-20 grid ${gridColsClass} gap-2 sm:gap-8 px-5 sm:px-14 items-end`}
      >
        {items.map((item) => {
          return (
            <motion.button
              key={item.id}
              type="button"
              data-testid={`fixture-item-${item.id}`}
              whileHover={{ y: -6, scale: 1.03 }}
              whileTap={{ scale: 0.98 }}
              transition={{ type: "spring", stiffness: 320, damping: 24 }}
              onClick={() => onInspectProduct(item)}
              className="group relative flex flex-col items-center bg-transparent border-none p-0 cursor-pointer focus:outline-none"
            >
              {/* Product Silhouette Resting Flush on Shelf Deck */}
              <div
                className={`relative flex items-end justify-center w-full ${
                  isCompactSingle
                    ? "h-[clamp(140px,24dvh,220px)] max-w-[280px]"
                    : "h-[clamp(112px,21dvh,195px)]"
                }`}
              >
                {/* Wide Soft Cast Shadow on Shelf Top */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -bottom-1.5 w-[74%] max-w-[160px] h-4 rounded-full bg-black/75 blur-md transition-transform duration-300 group-hover:scale-90 group-hover:opacity-60"
                />
                {/* Tight Ambient-Occlusion Contact Shadow at Base */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -bottom-0.5 w-[56%] max-w-[125px] h-2 rounded-full bg-black/95 blur-[2px] transition-opacity duration-300 group-hover:opacity-70"
                />

                <img
                  src={item.images[0]}
                  alt={item.title}
                  draggable={false}
                  className="relative z-10 max-h-full max-w-full object-contain drop-shadow-[0_10px_14px_rgba(0,0,0,0.72)] group-hover:brightness-110 transition-[filter] duration-300"
                />
              </div>
            </motion.button>
          );
        })}
      </div>

      {/* 3D Perspective Shelf Surface (Top Depth Plane + Machined Front Lip + Brackets) */}
      <div className="relative z-10 -mt-3 sm:-mt-3.5 mx-1 sm:mx-3">
        {/* Horizontal Shelf Top Depth Plane */}
        <div
          aria-hidden="true"
          className="mx-1.5 sm:mx-2.5 h-5 sm:h-7 rounded-t-sm vault-shelf-deck border-t border-white/[0.08]"
          style={{
            clipPath: "polygon(3% 0%, 97% 0%, 100% 100%, 0% 100%)",
          }}
        />

        {/* Machined Anodized-Steel Front Fascia Lip */}
        <div className="relative h-3.5 sm:h-4 w-full rounded-sm vault-shelf-ledge">
          {/* Under-Shelf Recessed LED Diffuser Glow */}
          <div
            aria-hidden="true"
            className="absolute inset-x-10 -bottom-2.5 h-3.5 bg-[#6CA0FF]/18 blur-lg rounded-full"
          />
        </div>

        {/* Left & Right Heavy-Duty Steel L-Brackets */}
        <div
          aria-hidden="true"
          className="pointer-events-none flex justify-between px-4 sm:px-8"
        >
          <div className="w-2.5 sm:w-3 h-4 sm:h-5 bg-gradient-to-b from-[#2E3546] to-[#11141D] border-x border-b border-white/10 rounded-b-sm shadow-[0_6px_12px_rgba(0,0,0,0.8)]" />
          <div className="w-2.5 sm:w-3 h-4 sm:h-5 bg-gradient-to-b from-[#2E3546] to-[#11141D] border-x border-b border-white/10 rounded-b-sm shadow-[0_6px_12px_rgba(0,0,0,0.8)]" />
        </div>
      </div>

      {/* Boutique Retail Shelf Placards Aligned Below Each Product */}
      <div
        className={`relative z-20 grid ${gridColsClass} gap-2 sm:gap-8 px-5 sm:px-14 -mt-1.5`}
      >
        {items.map((item) => {
          const price = item.variants[0]?.recommendPrice ?? 0;
          return (
            <button
              key={`${item.id}-placard`}
              type="button"
              onClick={() => onInspectProduct(item)}
              className="group flex flex-col items-center text-center bg-transparent border-none p-1 cursor-pointer focus:outline-none"
            >
              <div className="px-2.5 sm:px-3.5 py-1.5 rounded-lg bg-[#0C0F17]/85 border border-white/10 group-hover:border-[#0055FF]/55 backdrop-blur-md shadow-[0_10px_24px_rgba(0,0,0,0.6)] transition-colors w-full max-w-[190px]">
                <p className="text-[10px] sm:text-xs font-semibold text-white/90 group-hover:text-[#8BB4FF] transition-colors line-clamp-2 leading-tight">
                  {item.title}
                </p>
                <p className="text-[10px] sm:text-[11px] font-medium text-white/55 mt-0.5">
                  ${price.toFixed(2)}
                </p>
              </div>
            </button>
          );
        })}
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
          className="text-center mb-4 sm:mb-6 lg:mb-8 shrink-0"
        >
          <p className="text-[9px] sm:text-[10px] font-bold uppercase tracking-[0.34em] text-[#6CA0FF]">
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
