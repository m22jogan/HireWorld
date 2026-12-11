// Decides which of a company's roles are near its pin, from location text.
// Job boards give free-text locations ("San Francisco, CA", "Austin, Texas,
// United States", "US - Remote"), so this matches by US state.

const STATES: Record<string, string> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado",
  CT: "Connecticut", DE: "Delaware", DC: "District of Columbia", FL: "Florida", GA: "Georgia",
  HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky",
  LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota",
  MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire",
  NJ: "New Jersey", NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota",
  OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina",
  SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia",
  WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming",
};

export type Area = { state: string; name: string; city: string | null; test: (location: string | null) => boolean };

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The pin's area from an address like "354 Oyster Point Blvd, South San Francisco, CA 94080". */
export function areaOf(address: string | null): Area | null {
  const parts = (address ?? "").split(",").map((p) => p.trim()).filter(Boolean);
  const code = parts.at(-1)?.match(/^([A-Z]{2})\b/)?.[1];
  if (!code || !STATES[code]) return null;
  const name = STATES[code];
  // "South San Francisco" also matches roles listed as "San Francisco".
  const city = parts.length >= 2 ? parts.at(-2)!.replace(/^(North|South|East|West)\s+/i, "") : null;
  // "Austin, TX", "Austin, Texas", "TX-Austin", "US-CA-San Francisco". The
  // code is matched case-sensitively with a separator around it, so "CA"
  // doesn't match "Canada" and "IN" doesn't match "in".
  const codeRe = new RegExp(`(^|[\\s,(/-])${code}($|[\\s,)/-])`);
  const textRe = new RegExp(`\\b${escape(name)}\\b${city ? `|\\b${escape(city)}\\b` : ""}`, "i");
  return {
    state: code,
    name,
    city,
    test: (location) => !!location && (codeRe.test(location) || textRe.test(location)),
  };
}
