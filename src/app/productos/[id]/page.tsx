"use client";

import { notFound, useParams } from "next/navigation";
import { SpatialRoomStage } from "@/components/showroom/SpatialRoomStage";
import { productsCatalog } from "@/lib/catalog";

export default function ProductDetailPage() {
  const params = useParams();
  const rawId = params?.id;
  const productId = Array.isArray(rawId) ? rawId[0] : (rawId ?? null);

  if (
    !productId ||
    !productsCatalog.some(
      (p) =>
        p.id.toLowerCase() === productId.toLowerCase() ||
        (p.popcustomsId?.toLowerCase() ?? "") === productId.toLowerCase()
    )
  ) {
    notFound();
  }

  return <SpatialRoomStage initialProductId={productId} />;
}
