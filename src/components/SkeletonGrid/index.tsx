"use client";

import { spacing } from "@/utils/size";
import CardSkeleton from "@/components/CardSkeleton";

/** Grid of shimmering placeholder cards shown while a list is loading.
 * Extracted from ProfessionalDashboardScreen so ProfessionalEnquiriesScreen
 * can reuse the exact same loading state. */
export default function SkeletonGrid({
  count = 6,
  className = "grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-3",
}: {
  count?: number;
  /** Grid classes — pass the real list's columns so the swap doesn't reflow. */
  className?: string;
}) {
  return (
    <div className={className} style={{ gap: spacing.xl }}>
      {Array.from({ length: count }).map((_, i) => (
        <CardSkeleton key={i} />
      ))}
    </div>
  );
}
