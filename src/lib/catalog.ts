/**
 * Pseudo-code Logical Map:
 * 1. Import compiled POPCustoms apparel catalog (26 garments).
 * 2. Define real POPCustoms Drinkware products from productos/Drinkware/designs-data-*.xlsx
 *    paired with transparent studio cutouts in /public/showroom/products/.
 * 3. Define real POPCustoms Gear / Pads products from productos/Pads/designs-data-*.xlsx
 *    paired with transparent studio cutouts in /public/showroom/products/.
 * 4. Export unified productsCatalog array for showroom walls and /api/products.
 */

import {
  CreativeSignalAxis,
  GarmentPlacementZone,
  Product,
  ProductCreativeBrief,
  ProductVariant,
  ShowroomCategory,
} from "@/components/showroom/types";
import { popcustomsApparelCatalog } from "./popcustoms-apparel";

export type {
  CreativeSignalAxis,
  GarmentPlacementZone,
  Product,
  ProductCreativeBrief,
  ProductVariant,
  ShowroomCategory,
};

const drinkwareAndGearCatalog: Product[] = [
  // =========================================================================
  // DRINKWARE WALL (Real POPCustoms Products from productos/Drinkware)
  // =========================================================================
  {
    id: "pc-1013998-ghostchain-mug",
    popcustomsId: "1013998",
    title: "Ghostchain Mug (14 oz)",
    description:
      "VC-subsidized chains reboot their validators before your morning coffee cools down, while Cardano runs uninterrupted since Genesis. This 14oz Stainless Steel Coffee Mug reclaims the Ghostchain slur as a permanent badge of 100% uptime and zero-outage resilience, built with a fitted lid and ergonomic handle for your workstation.",
    color: "Silver",
    colorHex: "#C0C7D2",
    availableColors: ["Silver", "Black"],
    colorImages: {
      Silver: [
        "/showroom/products/1013998-silver.webp",
        "https://pop-samples.oss-accelerate.aliyuncs.com/23551/GC1211/20261124/1795468865-1-rYJcGaBkrJ.jpeg",
        "https://pop-samples.oss-accelerate.aliyuncs.com/23551/GC1211/20261124/1795468865-3-rYJcGaBkrJ.jpeg",
        "https://pop-samples.oss-accelerate.aliyuncs.com/23551/GC1211/20261124/1795468865-5-rYJcGaBkrJ.jpeg",
        "/showroom/size-charts/1013998-size-chart.jpg",
      ],
      Black: [
        "/showroom/products/1013998-black.webp",
        "https://pop-samples.oss-accelerate.aliyuncs.com/23551/GC1211/20261124/1795468865-2-rYJcGaBkrJ.jpeg",
        "https://pop-samples.oss-accelerate.aliyuncs.com/23551/GC1211/20261124/1795468865-4-rYJcGaBkrJ.jpeg",
        "https://pop-samples.oss-accelerate.aliyuncs.com/23551/GC1211/20261124/1795468865-6-rYJcGaBkrJ.jpeg",
        "/showroom/size-charts/1013998-size-chart.jpg",
      ],
    },
    category: "drinkware",
    eyebrow: "14oz Insulated Travel Mug",
    era: "Genesis · 100% Uptime",
    fabricSpec: "304 Stainless Steel · Fitted Lid",
    specs: [
      "14oz Insulated Stainless Steel Core",
      "Ergonomic Grip Handle & Tapered Base",
      "Spill-Resistant Fitted Travel Lid",
      "Available in Silver & Black",
    ],
    images: [
      "/showroom/products/1013998-silver.webp",
      "/showroom/products/1013998-black.webp",
    ],
    variants: [
      {
        sku: "W086JG2N-1",
        size: "Universal",
        color: "Silver",
        weight: 400,
        dropshippingPrice: 16.63,
        recommendPrice: 34.0,
      },
      {
        sku: "W086JG2N-2",
        size: "Universal",
        color: "Black",
        weight: 400,
        dropshippingPrice: 16.63,
        recommendPrice: 34.0,
      },
    ],
  },
  {
    id: "pc-1014001-ouroboros-leios-mug",
    popcustomsId: "1014001",
    title: "Ouroboros Leios 12oz Stainless Steel Coffee Mug",
    description:
      "Centralized chains sacrifice decentralization for raw TPS benchmarks, while Ouroboros Leios re-engineers throughput from mathematical first principles with Input Endorsers. This 12oz Stainless Steel Coffee Mug brings peer-reviewed high-throughput consensus to your daily hydration with full-wrap architectural sublimation.",
    color: "White",
    colorHex: "#ECEFF4",
    availableColors: ["White"],
    colorImages: {
      White: [
        "/showroom/products/1014001-white.webp",
        "https://pop-samples.oss-accelerate.aliyuncs.com/23551/JJ98/20261125/1795539111-1-ipQ7Mdz2Be.jpeg",
        "https://pop-samples.oss-accelerate.aliyuncs.com/23551/JJ98/20261125/1795539111-3-ipQ7Mdz2Be.jpeg",
        "https://pop-samples.oss-accelerate.aliyuncs.com/23551/JJ98/20261125/1795539111-7-ipQ7Mdz2Be.jpeg",
        "/showroom/size-charts/1014001-size-chart.jpg",
      ],
    },
    category: "drinkware",
    eyebrow: "12oz Stainless Steel Mug",
    era: "Voltaire · Ouroboros Leios",
    fabricSpec: "Stainless Steel · Full-Wrap Sublimation",
    specs: [
      "12oz Insulated Stainless Steel Body",
      "Hot & Cold Thermal Retention",
      "Clear Press-Fit Sipper Lid",
      "High-Contrast Leios Schematic Wrap",
    ],
    images: ["/showroom/products/1014001-white.webp"],
    variants: [
      {
        sku: "W1JMLXMY-2",
        size: "12oz",
        color: "White",
        weight: 335,
        dropshippingPrice: 13.79,
        recommendPrice: 28.0,
      },
    ],
  },
  {
    id: "pc-1014201-isomorphic-state-tumbler",
    popcustomsId: "1014201",
    title: "Isomorphic State 12 oz Tumbler",
    description:
      "Fragmented L2 rollups trap liquidity behind centralized sequencers, while Hydra Heads scale Cardano with isomorphic state channels inheriting pure mainnet eUTXO security. This 12oz Stainless Steel Tumbler channels Basho Era engineering onto your daily commute with a fitted lid for cold and hot drinks.",
    color: "White",
    colorHex: "#ECEFF4",
    availableColors: ["White"],
    colorImages: {
      White: [
        "/showroom/products/1014201-white.webp",
        "https://pop-samples.oss-accelerate.aliyuncs.com/23551/JJ133/20261125/1795539204-2-ozXjmmhnFA.jpeg",
        "https://pop-samples.oss-accelerate.aliyuncs.com/23551/JJ133/20261125/1795539204-4-ozXjmmhnFA.jpeg",
        "https://pop-samples.oss-accelerate.aliyuncs.com/23551/JJ133/20261125/1795539204-6-ozXjmmhnFA.jpeg",
        "/showroom/size-charts/1014201-size-chart.jpg",
      ],
    },
    category: "drinkware",
    eyebrow: "12oz Insulated Tumbler",
    era: "Basho · Hydra L2",
    fabricSpec: "Stainless Steel · 360° Sublimation",
    specs: [
      "12oz Curved Stainless Steel Tumbler",
      "Cold & Hot Drink Thermal Seal",
      "360° Comic-Ink Ouroboros & Hydra Wrap",
      "Clear Press-Fit Lid Included",
    ],
    images: ["/showroom/products/1014201-white.webp"],
    variants: [
      {
        sku: "W1JML7VY-1",
        size: "12oz",
        color: "White",
        weight: 250,
        dropshippingPrice: 11.39,
        recommendPrice: 24.0,
      },
    ],
  },

  // =========================================================================
  // GEAR WALL (Real POPCustoms Products from productos/Pads)
  // =========================================================================
  {
    id: "pc-1014168-retro-hydra-mousepad",
    popcustomsId: "1014168",
    title: "Retro Hydra Mouse Mat Pad",
    description:
      "Conquering high-throughput challenges. This rubber gaming mousepad features the retro arcade Hydra Head boss screen with crisp neon wireframe geometry and low-friction micro-weave tracking surface.",
    color: "Black",
    colorHex: "#17191F",
    availableColors: ["Black"],
    colorImages: {
      Black: [
        "/showroom/products/1014168-black.webp",
        "https://pop-samples.oss-accelerate.aliyuncs.com/23551/V/20261124/1795526557-2-YOFEJdVWzV.jpeg",
        "https://pop-samples.oss-accelerate.aliyuncs.com/23551/V/20261124/1795526557-3-YOFEJdVWzV.jpeg",
        "https://pop-samples.oss-accelerate.aliyuncs.com/23551/V/20261124/1795526557-4-YOFEJdVWzV.jpeg",
        "/showroom/size-charts/1014168-size-chart.jpg",
      ],
    },
    category: "gear",
    eyebrow: "Retro Arcade Workstation Pad",
    era: "Basho · Hydra L2",
    fabricSpec: "Micro-Weave Cloth · Non-Slip Rubber",
    specs: [
      "Low-Friction Precision Tracking Surface",
      "Anti-Slip Vulcanized Rubber Base",
      "High-Contrast Retro Arcade Hydra Print",
      "Reinforced Stitched Perimeter",
    ],
    images: ["/showroom/products/1014168-black.webp"],
    variants: [
      {
        sku: "W3E48VMW-1",
        size: "Universal",
        color: "Black",
        weight: 75,
        dropshippingPrice: 10.19,
        recommendPrice: 22.0,
      },
    ],
  },
];

function appendUniqueImage(list: string[], chartUrl: string): string[] {
  return list.includes(chartUrl) ? list : [...list, chartUrl];
}

function withApparelSizeChart(product: Product): Product {
  const chartUrl =
    product.garmentType === "hoodie"
      ? "/showroom/size-charts/hoodie-size-chart.jpg"
      : "/showroom/size-charts/tee-size-chart.jpg";

  const nextColorImages = product.colorImages
    ? Object.fromEntries(
        Object.entries(product.colorImages).map(([col, imgs]) => [
          col,
          appendUniqueImage(imgs, chartUrl),
        ])
      )
    : undefined;

  const nextFitColorImages = product.fitColorImages
    ? Object.fromEntries(
        Object.entries(product.fitColorImages).map(([fit, byColor]) => [
          fit,
          Object.fromEntries(
            Object.entries(byColor ?? {}).map(([col, imgs]) => [
              col,
              appendUniqueImage(imgs ?? [], chartUrl),
            ])
          ),
        ])
      )
    : undefined;

  return {
    ...product,
    images: appendUniqueImage(product.images, chartUrl),
    colorImages: nextColorImages,
    fitColorImages: nextFitColorImages,
  };
}

export const productsCatalog: Product[] = [
  ...popcustomsApparelCatalog.map(withApparelSizeChart),
  ...drinkwareAndGearCatalog,
];
