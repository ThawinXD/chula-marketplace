"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { ListingForm, PUBLISHED_PARAM, type ListingFormProps } from "./listing-form";

/**
 * The sell page's form. After publishing, ListingForm shows its success panel and puts
 * `?published=<id>` in the URL. When that goes away (the header or bottom-nav "ลงขาย" link to
 * /sell, or Back), this mounts a new ListingForm, so the seller gets an empty form instead of the
 * old success panel. Next keeps a client component's state across navigations to the same page,
 * so without this the panel would stay.
 */
export function CreateListingForm(props: Omit<ListingFormProps, "mode">) {
  const publishedId = useSearchParams().get(PUBLISHED_PARAM);
  // Counts how many times the marker went away; the count is the form's key.
  const [seen, setSeen] = useState({ publishedId, generation: 0 });
  if (seen.publishedId !== publishedId) {
    setSeen({
      publishedId,
      generation: seen.publishedId && !publishedId ? seen.generation + 1 : seen.generation,
    });
  }

  return <ListingForm key={seen.generation} mode="create" {...props} />;
}
