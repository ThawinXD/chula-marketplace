import { MarketplaceShell } from "@/components/layout/marketplace-shell";
import { BrowseSkeleton } from "../browse/loading";

// Search results share the browse skeleton. As the route's instant loading state it replaces the
// whole page, so it carries the shell (header, banner, bottom nav) too.
export default function SearchLoading() {
  return (
    <MarketplaceShell>
      <BrowseSkeleton />
    </MarketplaceShell>
  );
}
