"use client";

import { useMapsLibrary } from "@vis.gl/react-google-maps";
import { useCallback, useEffect, useRef, useState } from "react";

/** A business picked from Google Maps, ready to pre-fill the add form. */
export interface PlacePick {
  placeId: string;
  name: string;
  address: string | null;
  website: string | null;
  industry: string | null;
  lat: number;
  lng: number;
}

export interface Suggestion {
  placeId: string;
  main: string;
  secondary: string;
}

const AKRON_BIAS = { center: { lat: 41.0814, lng: -81.519 }, radius: 50_000 };

// websiteURI is a higher-priced Place Details field, but it's what lets us
// find the company's careers page, and details are only fetched on a pick.
const FIELDS = ["id", "displayName", "formattedAddress", "location", "websiteURI", "primaryTypeDisplayName"];

/** Google Places (New) autocomplete + details, billed per search session. */
export function usePlaces() {
  const places = useMapsLibrary("places");
  const token = useRef<google.maps.places.AutocompleteSessionToken | null>(null);

  const suggest = useCallback(
    async (input: string): Promise<Suggestion[]> => {
      if (!places || input.trim().length < 2) return [];
      token.current ??= new places.AutocompleteSessionToken();
      const { suggestions } = await places.AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input,
        sessionToken: token.current,
        locationBias: AKRON_BIAS,
        includedRegionCodes: ["us"],
      });
      return suggestions.flatMap((s) =>
        s.placePrediction
          ? [{
              placeId: s.placePrediction.placeId,
              main: s.placePrediction.mainText?.text ?? s.placePrediction.text.text,
              secondary: s.placePrediction.secondaryText?.text ?? "",
            }]
          : []
      );
    },
    [places]
  );

  const details = useCallback(
    async (placeId: string): Promise<PlacePick | null> => {
      if (!places) return null;
      const place = new places.Place({ id: placeId });
      await place.fetchFields({ fields: FIELDS });
      token.current = null; // a details call ends the billing session
      const loc = place.location;
      if (!loc) return null;
      return {
        placeId: place.id,
        name: place.displayName ?? "",
        address: place.formattedAddress?.replace(/, USA$/, "") ?? null,
        website: place.websiteURI ?? null,
        industry: place.primaryTypeDisplayName ?? null,
        lat: loc.lat(),
        lng: loc.lng(),
      };
    },
    [places]
  );

  return { ready: Boolean(places), suggest, details };
}

/** Debounced suggestions for a search box. */
export function useSuggestions(query: string, suggest: (q: string) => Promise<Suggestion[]>) {
  const [results, setResults] = useState<Suggestion[]>([]);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const t = setTimeout(() => {
      suggest(q)
        .then((r) => !cancelled && setResults(r))
        .catch(() => !cancelled && setResults([]))
        .finally(() => !cancelled && setLoading(false));
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [query, suggest]);
  return { results, loading };
}
