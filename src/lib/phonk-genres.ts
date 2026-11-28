import type { LucideIcon } from "lucide-react";
import { genreGroups, genres } from "@/content/genres";
import type { GenreGroup } from "@/content/genres";

/**
 * Operational phonk subgenre taxonomy.
 *
 * Phonq curates its catalog to the major phonk subgenres / microgenres and
 * nothing else. Every track that surfaces in feeds, search and the genre
 * pages is classified into exactly one subgenre (or rejected as non-phonk)
 * by `classifyTrack`. The taxonomy here drives three things:
 *
 *   1. The live Jamendo queries (`jamendoTags` → `fuzzytags`).
 *   2. The Postgres cache filter (`keywords` → `tags` contains).
 *   3. The static snapshot filter + client-side subgenre labels.
 *
 * The display content (name, aka, description, group, icon) is pulled from
 * `@/content/genres` so the marketing guide and the app stay in sync.
 */

export interface PhonkSubgenre {
  /** URL slug, also used as the stable identifier. */
  slug: string;
  name: string;
  aka?: string;
  description: string;
  group: GenreGroup;
  icon: LucideIcon;
  /** Distinctive signals used to classify a track into this subgenre. */
  keywords: string[];
  /** Short tag list used for the live Jamendo `fuzzytags` query. */
  jamendoTags: string[];
  /** Typical tempo range in BPM — used only as a tiebreaker. */
  bpmRange?: [number, number];
}

const contentByName = new Map(genres.map((genre) => [genre.name, genre]));

function define(
  name: string,
  slug: string,
  opts: {
    keywords: string[];
    jamendoTags: string[];
    bpmRange?: [number, number];
  },
): PhonkSubgenre {
  const content = contentByName.get(name);
  if (!content) {
    throw new Error(`phonk-genres: no content entry for "${name}"`);
  }
  return {
    slug,
    name: content.name,
    aka: content.aka,
    description: content.description,
    group: content.group,
    icon: content.icon,
    keywords: opts.keywords,
    jamendoTags: opts.jamendoTags,
    bpmRange: opts.bpmRange,
  };
}

export const PHONK_SUBGENRES: PhonkSubgenre[] = [
  define("Classic / OG Phonk", "classic-og", {
    keywords: ["memphis", "cowbell", "chopped", "screwed", "triple six", "horrorcore", "og phonk", "classic phonk"],
    jamendoTags: ["phonk", "memphis", "cowbell"],
    bpmRange: [60, 110],
  }),
  define("Rare Phonk", "rare-phonk", {
    keywords: ["rare phonk", "rare groove", "groove", "soul", "70s", "80s", "jazz", "clean phonk"],
    jamendoTags: ["phonk", "funk", "soul"],
    bpmRange: [70, 100],
  }),
  define("Dirt Phonk / Vapor Phonk", "dirt-vapor", {
    keywords: ["dirt phonk", "vapor phonk", "dirt", "vaporwave", "lofi", "lo-fi", "tape", "static", "distorted", "murky", "degraded"],
    jamendoTags: ["phonk", "lofi", "vaporwave", "dark"],
    bpmRange: [60, 100],
  }),
  define("Drift Phonk", "drift", {
    keywords: ["drift", "drifting", "jdm", "cowbell", "killa", "murda", "bounce", "race", "slav", "russian", "night drive", "phonk bass"],
    jamendoTags: ["phonk", "drift", "bass", "cowbell", "bounce"],
    bpmRange: [120, 165],
  }),
  define("Drift House / House Phonk", "drift-house", {
    keywords: ["phonk house", "house phonk", "drift house", "4x4", "four on the floor", "club phonk"],
    jamendoTags: ["phonk", "house", "dance", "electronic"],
    bpmRange: [120, 135],
  }),
  define("Brazilian Phonk / Funk Phonk", "brazilian", {
    keywords: [
      "brazilian",
      "brazil",
      "brazil phonk",
      "br phonk",
      "baile",
      "baile funk",
      "mandelao",
      "tamborzão",
      "tamborzao",
      "funk carioca",
      "favela",
       "funk phonk",
      "phonk brasileiro",
      "brasil",
      "brasileiro",
      "carioca",
      "funk carioca",
      "funk",
    ],
    jamendoTags: ["phonk", "brazilian", "brazil", "funk", "baile"],
    bpmRange: [125, 165],
  }),
  define("Hard Phonk / Aggressive Phonk", "hard", {
    keywords: ["hard phonk", "aggressive phonk", "hardstyle", "industrial", "hardcore", "hard trap", "raw phonk"],
    jamendoTags: ["phonk", "hardstyle", "industrial", "aggressive"],
    bpmRange: [150, 200],
  }),
  define("Metal Phonk", "metal", {
    keywords: ["metal phonk", "metal", "guitar", "breakdown", "screaming", "screamo", "rock phonk"],
    jamendoTags: ["phonk", "metal", "rock", "guitar"],
    bpmRange: [90, 175],
  }),
  define("Wave Phonk / Phonkwave", "wave", {
    keywords: ["wave phonk", "phonkwave", "wave", "synthwave", "atmospheric pads", "ethereal"],
    jamendoTags: ["phonk", "wave", "synthwave", "atmospheric"],
    bpmRange: [70, 110],
  }),
  define("Ambient Phonk / Chill Phonk", "ambient-chill", {
    keywords: ["chill phonk", "ambient phonk", "chill", "ambient", "lofi", "lo-fi", "calm", "relax", "sleep", "dreamy", "spacey", "slow"],
    jamendoTags: ["phonk", "chill", "ambient", "lofi"],
    bpmRange: [60, 95],
  }),
  define("Cloud Phonk / Plugg Phonk", "cloud", {
    keywords: ["cloud phonk", "cloud rap", "plugg", "plugg phonk", "dreamy", "floating", "spacey"],
    jamendoTags: ["phonk", "cloud", "plugg", "rap"],
    bpmRange: [60, 115],
  }),
  define("Hyperphonk", "hyperphonk", {
    keywords: ["hyperphonk", "hyperpop", "hyper", "colorful", "chaotic", "pitch", "nightcore"],
    jamendoTags: ["phonk", "hyperpop", "hyper"],
    bpmRange: [140, 200],
  }),
  define("G-Phonk", "g-phonk", {
    keywords: ["g-phonk", "g-funk", "gfonk", "west coast", "westcoast", "california", "wack"],
    jamendoTags: ["phonk", "g-funk", "westcoast", "funk"],
    bpmRange: [80, 110],
  }),
  define("Street Phonk", "street", {
    keywords: ["street phonk", "street", "memphis", "raw", "atmospheric", "dark", "slow"],
    jamendoTags: ["phonk", "street", "memphis", "dark"],
    bpmRange: [65, 105],
  }),
  define("Jungle Phonk / DnB Phonk", "jungle-dnb", {
    keywords: ["jungle phonk", "jungle", "drum and bass", "drum & bass", "dnb", "breakbeat", "breakcore"],
    jamendoTags: ["phonk", "jungle", "dnb", "breakbeat"],
    bpmRange: [160, 185],
  }),
  define("Phonk Trap / Dark Trap", "phonk-trap", {
    keywords: ["phonk trap", "dark trap", "trap", "808", "drill", "sub-bass", "suicideboys", "memphis trap"],
    jamendoTags: ["phonk", "trap", "drill", "dark", "bass"],
    bpmRange: [110, 165],
  }),
];

export const PHONK_GROUPS: GenreGroup[] = genreGroups;

const subgenreBySlug = new Map(PHONK_SUBGENRES.map((subgenre) => [subgenre.slug, subgenre]));

export function getSubgenre(slug: string): PhonkSubgenre | undefined {
  return subgenreBySlug.get(slug);
}

/**
 * Tags used to broaden the live Jamendo `fuzzytags` query beyond the literal
 * "phonk" tag so subgenre tracks that Jamendo tags differently (drift, trap,
 * bass, drill …) still surface. `fuzzytags` matches any of the given tags.
 */
export const PHONK_FAMILY_QUERY_TAGS: string[] = [
  "phonk",
  "drift",
  "trap",
  "bass",
  "drill",
  "dark",
  "urban",
  "memphis",
  "cowbell",
  "brazilian",
  "brazil",
  "baile",
  "funk",
  "wave",
  "hyperpop",
  "jungle",
  "dnb",
  "metal",
];

/**
 * Normalize arbitrary upstream metadata into a stable signal string: lowercase,
 * strip accents ("tamborzão" → "tamborzao") and turn every separator into a
 * space. All gate/keyword matching below is word-boundary based — a raw
 * `.includes("trap")` would let "trapped", "mousetrap" and "wacky" through.
 */
export function normalizeSignalText(value: string): string {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Padded blob so term checks use whole words/phrases, not substrings. */
function padded(text: string): string {
  return ` ${text} `;
}

function hasTerm(text: string, term: string): boolean {
  return Boolean(term) && padded(text).includes(` ${term} `);
}

function hasAnyTerm(text: string, terms: readonly string[]): boolean {
  return terms.some((term) => hasTerm(text, term));
}

/**
 * Unambiguous phonk signals. A track carrying one of these is phonk-family
 * regardless of what else it is tagged with. Generic genres — bare "trap",
 * "drill", "house", "wave", "funk", "metal", "lofi", "ambient", "jungle",
 * "dnb", "hyperpop", "bounce", "808", "dark", "bass" — are deliberately NOT
 * here: they name entire non-phonk genres and were the main way unrelated
 * tracks leaked into the catalog.
 */
const PHONK_DIRECT_TERMS: string[] = [
  "phonk",
  "phonkwave",
  "hyperphonk",
  "g phonk",
  "gfonk",
  "phonk brasileiro",
  "br phonk",
  "phonk br",
  "baile funk",
  "funk carioca",
  "mandelao",
  "tamborzao",
  "brazilian funk",
  "brasil funk",
  "funk brasil",
  "suicideboys",
];

/** Weaker signals only pass when paired with a distinctive phonk-family word. */
const MEMPHIS_SUPPORT: string[] = [
  "cowbell", "trap", "drift", "drifting", "808", "rap", "chopped", "screwed",
  "horrorcore", "street", "dirt", "vapor", "gangsta", "thug", "bounce",
];
const COWBELL_SUPPORT: string[] = [
  "phonk", "memphis", "drift", "drifting", "trap", "808", "bass", "russian",
  "jdm", "murda", "killa",
];
const DRIFT_SUPPORT: string[] = [
  "phonk", "cowbell", "memphis", "808", "bass", "jdm", "killa", "murda",
  "russian", "night drive", "drifting", "bounce",
];
const BRAZIL_PLACES: string[] = ["brazil", "brazilian", "brasil", "brasileiro", "carioca"];
const BRAZIL_FUNK_WORDS: string[] = ["funk", "baile", "mandelao", "tamborzao", "phonk"];

/**
 * Shared phonk gate. Used by track classification and by the YouTube fillers
 * so a video discovered through a phonk query cannot be persisted/surfaced as
 * a Phonq track when its own metadata says it is something else entirely.
 */
export function hasPhonkSignal(text: string): boolean {
  const normalized = normalizeSignalText(text);
  if (!normalized) return false;
  if (hasAnyTerm(normalized, PHONK_DIRECT_TERMS)) return true;

  // "Memphis rap/cowbell" and "cowbell + drift/808" are phonk signatures;
  // "Memphis blues" and a plain "cowbell" instrument sample are not.
  if (hasTerm(normalized, "memphis") && hasAnyTerm(normalized, MEMPHIS_SUPPORT)) return true;
  if (hasTerm(normalized, "cowbell") && hasAnyTerm(normalized, COWBELL_SUPPORT)) return true;
  if ((hasTerm(normalized, "drift") || hasTerm(normalized, "drifting")) && hasAnyTerm(normalized, DRIFT_SUPPORT)) {
    return true;
  }

  // Brazilian phonk/funk phonk: geography + the Brazilian funk family. Plain
  // "funk", "brazilian bass" or "brazilian metal" stay on the outside.
  if (hasAnyTerm(normalized, BRAZIL_PLACES) && hasAnyTerm(normalized, BRAZIL_FUNK_WORDS)) return true;

  return false;
}

export interface ClassifyInput {
  name: string;
  artistName?: string;
  genre?: string | null;
  bpm?: number | null;
  tags?: string[];
  vocalInstrumental?: string | null;
}

/**
 * Classify a track into exactly one phonk subgenre, or `null` if it doesn't
 * belong to any of the platform's curated phonk subgenres.
 *
 * Signals are matched against the track's name, genre and tags (weighted in
 * that order). If only a generic "phonk" signal exists with no distinctive
 * subgenre keyword, the tempo decides the bucket.
 */
export function classifyTrack(track: ClassifyInput): PhonkSubgenre | null {
  const name = normalizeSignalText(track.name ?? "");
  const genre = normalizeSignalText(track.genre ?? "");
  const tags = (track.tags ?? []).map(normalizeSignalText).filter(Boolean);
  const blob = [name, genre, ...tags].join(" ").trim();
  if (!blob || !hasPhonkSignal(blob)) return null;

  const namePadded = padded(name);
  const genrePadded = padded(genre);
  const tagsPadded = padded(tags.join(" "));

  let best: PhonkSubgenre | null = null;
  let bestScore = 0;
  for (const subgenre of PHONK_SUBGENRES) {
    let score = 0;
    for (const keyword of subgenre.keywords) {
      const normalizedKeyword = normalizeSignalText(keyword);
      if (!normalizedKeyword) continue;
      const phrase = ` ${normalizedKeyword} `;
      if (namePadded.includes(phrase)) score += 3;
      else if (genrePadded.includes(phrase)) score += 2;
      else if (tagsPadded.includes(phrase)) score += 1;
    }
    if (score > bestScore) {
      best = subgenre;
      bestScore = score;
    }
  }

  if (best) return best;

  // Generic "phonk" track with no distinctive subgenre signal — default by tempo.
  const bpm = track.bpm ?? null;
  if (bpm != null && bpm >= 150) return subgenreBySlug.get("hard") ?? null;
  if (bpm != null && bpm >= 115) return subgenreBySlug.get("drift") ?? null;
  if (tags.some((tag) => ["chill", "lofi", "ambient", "calm"].includes(tag))) {
    return subgenreBySlug.get("ambient-chill") ?? null;
  }
  return subgenreBySlug.get("classic-og") ?? null;
}
