/**
 * Pseudo-code Logical Map:
 * 1. Define core showroom categories, wall identifiers, garment types, fits, and color swatch tokens.
 * 2. Define deductive creative-engine metadata types (CreativeSignalAxis, GarmentPlacementZone, ProductCreativeBrief)
 *    as optional, strictly typed extensions so existing catalog items remain backward-compatible.
 * 3. Export ProductVariant, Product, RectSnapshot, FlyCloneItem, WallDefinition, and SHOWROOM_WALLS constants.
 */

export type ShowroomCategory = "clothing" | "drinkware" | "gear";

export type WallId = "store" | ShowroomCategory;

export type GarmentType = "shirt" | "hoodie";

export type GarmentFit = "Men" | "Women" | "Unisex";

export type ClothingFilter = "all" | GarmentType;

export type CreativeSignalAxis =
  | "quiet-luxury"
  | "tribal-statement"
  | "intellectual-craft"
  | "cultural-wit"
  | "contrarian-edge"
  | "bold-statement";

export type VisualStyleFormat =
  | "Bold Vector Geometry"
  | "Dithered Retro-Futurism"
  | "High-Contrast Comic Ink";

export type GarmentPlacementZone =
  | "front-center"
  | "left-chest-and-back"
  | "back-statement"
  | "wrap-360"
  | "handle"
  | "top-panel";

export interface ProductCreativeBrief {
  collection?: string;
  visualStyle?: VisualStyleFormat;
  loreAnchor?: string;
  storyHook?: string;
  artDirection?: string;
  emotionalAxis?: CreativeSignalAxis;
  placementZone?: GarmentPlacementZone;
  wearabilityContext?: string;
  socialHeadline?: string;
}

export const COLOR_SWATCH_MAP: Record<string, string> = {
  Black: "#17191F",
  Navy: "#162447",
  Gray: "#A7AEB8",
  Silver: "#C0C7D2",
  White: "#ECEFF4",
};

export interface ProductVariant {
  sku: string;
  size: string;
  color: string;
  fit?: GarmentFit;
  weight: number;
  dropshippingPrice: number;
  recommendPrice: number;
}

export interface Product {
  id: string;
  popcustomsId?: string;
  title: string;
  description: string;
  color: string;
  colorHex: string;
  availableColors?: string[];
  colorImages?: Record<string, string[]>;
  fitColorImages?: Record<string, Record<string, string[]>>;
  fits?: GarmentFit[];
  garmentType?: GarmentType;
  category: ShowroomCategory;
  eyebrow: string;
  era: string;
  fabricSpec: string;
  specs: string[];
  images: string[];
  variants: ProductVariant[];
  collection?: string;
  creativeBrief?: ProductCreativeBrief;
}

export interface RectSnapshot {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface FlyCloneItem {
  id: string;
  src: string;
  alt: string;
  originRect: RectSnapshot;
  targetRect: RectSnapshot;
}

export interface WallDefinition {
  id: WallId;
  label: string;
  subtitle: string;
}

export const SHOWROOM_WALLS: readonly WallDefinition[] = [
  { id: "store", label: "Store", subtitle: "Cryptographic Vault Entrance" },
  { id: "clothing", label: "Clothing", subtitle: "Suspended Apparel Rail" },
  { id: "drinkware", label: "Drinkware", subtitle: "Thermal Vessels & Glass" },
  { id: "gear", label: "Gear", subtitle: "Sovereign Carry & Desk" },
] as const;
