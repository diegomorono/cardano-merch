/**
 * Pseudo-code Logical Map:
 * 1. Import NextResponse and compiled productsCatalog plus ShowroomCategory type.
 * 2. Parse optional query filters (?category=, ?collection=, ?id=) from request URL.
 * 3. Filter productsCatalog immutably when query parameters are supplied; preserve full array output by default.
 * 4. Return JSON response with 200 status.
 */

import { NextResponse } from "next/server";
import { productsCatalog, ShowroomCategory } from "@/lib/catalog";

const VALID_CATEGORIES: readonly ShowroomCategory[] = ["clothing", "drinkware", "gear"];

export async function GET(req?: Request) {
  let filtered = productsCatalog;

  if (req?.url) {
    const { searchParams } = new URL(req.url);
    const category = searchParams.get("category");
    const collection = searchParams.get("collection");
    const id = searchParams.get("id");

    if (category && VALID_CATEGORIES.includes(category as ShowroomCategory)) {
      filtered = filtered.filter((item) => item.category === category);
    }

    if (collection) {
      const normalizedCollection = collection.trim().toLowerCase();
      filtered = filtered.filter((item) => {
        const productCollection = item.collection ?? item.creativeBrief?.collection ?? "";
        return productCollection.toLowerCase() === normalizedCollection;
      });
    }

    if (id) {
      const normalizedId = id.trim().toLowerCase();
      filtered = filtered.filter(
        (item) =>
          item.id.toLowerCase() === normalizedId ||
          (item.popcustomsId?.toLowerCase() ?? "") === normalizedId
      );
    }
  }

  return NextResponse.json(filtered);
}
