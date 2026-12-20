import { stemmer } from "stemmer";
import type { CandidateFact } from "./model";
import { valueSpans } from "./resolve";

const ignored = new Set(
  `a an the and or of to in on at by from for with as is are be been being has have had was were
   we you our your their they this that these those it its will can may must should other such
   job position role company team work working experience skills skill required preferred qualifications
   knowledge ability strong good including years year using use used related relevant plus need
   accomplishment accomplishments results result improved responsible responsibilities looking time
   build built building implement implemented implementing`.split(/\s+/),
);
const aliases = new Map(
  Object.entries({
    "real time": "real-time",
    postgres: "postgresql",
    "react.js": "react",
    reactjs: "react",
    nodejs: "node.js",
    js: "javascript",
    ts: "typescript",
    golang: "go",
    k8s: "kubernetes",
    "ci-cd": "ci/cd",
    csharp: "c#",
    dotnet: ".net",
    cpp: "c++",
  }),
);

function terms(text: string, skill = false) {
  const tokens =
    text.match(
      /\breal[ -]time\b|\bci[/-]cd\b|\.net\b|[\p{L}\p{N}]+(?:\.[\p{L}\p{N}]+)*(?:\+\+|#)?/giu,
    ) ?? [];
  const result = new Map<string, { word: string; count: number }>();
  for (const word of tokens) {
    const lower = word.toLowerCase();
    if (ignored.has(lower) || !/\p{L}/u.test(lower) || (word === "go" && !skill)) continue;
    if (lower.length === 1 && lower !== "c" && lower !== "r") continue;
    const term = aliases.get(lower) ?? lower;
    // Keep short acronyms and punctuated names out of the English suffix rules.
    const key = /^[a-z]{5,40}$/.test(term) ? stemmer(term) : term;
    const entry = result.get(key);
    if (entry) entry.count++;
    else result.set(key, { word, count: 1 });
  }
  return result;
}

const weights = { Required: 3, Role: 2.5, Responsibilities: 1.6, Posting: 1.3, Preferred: 1 };
type Section = keyof typeof weights;
type Match = { section: Section; word: string };

// Imported job boards often flatten every heading and paragraph onto one line.
const headings = new RegExp(
  [
    /\b(?<preferred>preferred (?:qualifications|skills|requirements)|nice[ -]to[ -]haves?|bonus points|considered a plus|(?:preferred|bonus)(?=\s*[:\n]|$))\b/,
    /\b(?<required>(?:(?:minimum|basic|required|essential) )?(?:qualifications|requirements)|required skills|must[ -]haves?|what you['’]ll need|required(?=\s*[:\n]|$))\b/,
    /\b(?<duties>responsibilities|what you['’]ll do|your impact|about the role)\b/,
    /\b(?<skip>about us|about the company|company overview|benefits(?: & perks)?|what we offer|equal (?:employment )?opportunity|compensation and benefits|how to apply)\b/,
  ]
    .map((pattern) => pattern.source)
    .join("|"),
  "gi",
);

function postingTerms(role: string, description: string) {
  const matches = new Map<string, Match>();
  function add(text: string, section: Section) {
    for (const [key, { word }] of terms(text)) {
      const prior = matches.get(key);
      if (!prior || weights[prior.section] < weights[section]) matches.set(key, { section, word });
    }
  }
  add(role, "Role");
  let start = 0;
  let section: Section | null = "Posting";
  for (const heading of description.matchAll(headings)) {
    if (section) add(description.slice(start, heading.index), section);
    const group = heading.groups;
    section = group?.skip
      ? null
      : group?.preferred
        ? "Preferred"
        : group?.required
          ? "Required"
          : "Responsibilities";
    start = heading.index + heading[0].length;
  }
  if (section) add(description.slice(start), section);
  return matches;
}

export type RankedFact = Pick<CandidateFact, "id" | "label" | "contextId"> & { value: string };
export type RankedFactGroup = {
  fact: RankedFact;
  duplicates: RankedFact[];
  score: number;
  reasons: string[];
};

function explain(matches: Match[]) {
  const bySection = new Map<Section, string[]>();
  for (const { section, word } of matches) {
    const words = bySection.get(section) ?? [];
    if (words.length < 5) words.push(word);
    bySection.set(section, words);
  }
  return [...bySection]
    .sort(([a], [b]) => weights[b] - weights[a])
    .map(([section, words]) => `${section} · ${words.join(", ")}`);
}

/** Index each distinct fact once. Ranking a new draft reuses its BM25 term weights. */
export function createJobFactRanker(facts: readonly CandidateFact[]) {
  const groups = new Map<string, { kind: CandidateFact["value"]["kind"]; members: RankedFact[] }>();
  for (const { id, label, contextId, value } of facts) {
    const text = valueSpans(value)
      .map((span) => span.text)
      .join("");
    const key = JSON.stringify([
      value.kind,
      value.kind === "skill" ? "" : label,
      text.trim().toLowerCase().replace(/\s+/g, " "),
    ]);
    const group = groups.get(key) ?? { kind: value.kind, members: [] };
    group.members.push({ id, label, contextId, value: text });
    groups.set(key, group);
  }

  let total = 0;
  const frequency = new Map<string, number>();
  const documents = Array.from(groups.values(), ({ kind, members }) => {
    // The same representative must be sent to AI even when the two caches differ in order.
    members.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const [fact, ...duplicates] = members;
    if (!fact) throw Error("Empty fact group");
    const words = terms(fact.value, kind === "skill");
    let length = 0;
    for (const [key, { count }] of words) {
      frequency.set(key, (frequency.get(key) ?? 0) + 1);
      length += count;
    }
    total += length;
    return { fact, duplicates, words, length, kind };
  });

  const average = total / documents.length || 1;
  // BM25 saturation and length normalization, tuned for short fact values.
  const k1 = 1.2,
    b = 0.45;
  const index = documents.map(({ fact, duplicates, words, length, kind }) => {
    const features = new Map<string, number>();
    const normalization = k1 * (1 - b + (b * length) / average);
    const evidence = kind === "bullet" || (kind === "text" && length >= 4) ? 1.6 : 1;
    for (const [key, { count }] of words) {
      const df = frequency.get(key) ?? 0;
      const rarity = Math.log(1 + (documents.length - df + 0.5) / (df + 0.5));
      features.set(key, (evidence * rarity * count * (k1 + 1)) / (count + normalization));
    }
    return { fact, duplicates, features };
  });
  return ({ role, description }: { role: string; description: string }): RankedFactGroup[] => {
    const posting = postingTerms(role, description);
    const ranked = index
      .map(({ fact, duplicates, features }) => {
        let score = 0;
        const matches: Match[] = [];
        for (const [key, weight] of features) {
          const match = posting.get(key);
          if (!match) continue;
          score += weight * weights[match.section];
          matches.push(match);
        }
        return { fact, duplicates, score, reasons: matches.length ? explain(matches) : [] };
      })
      .sort((a, b) => {
        if (a.score !== b.score || !a.score) return b.score - a.score;
        return a.fact.id < b.fact.id ? -1 : a.fact.id > b.fact.id ? 1 : 0;
      });

    // Surface distinct examples first, but preserve different metrics as independent facts.
    const patterns = new Set<string>();
    const distinct: RankedFactGroup[] = [];
    const variants: RankedFactGroup[] = [];
    for (const row of ranked) {
      if (!row.score) break;
      const pattern = row.fact.value.replace(/\b\d+\b/g, "#");
      if (patterns.has(pattern)) variants.push(row);
      else distinct.push(row);
      patterns.add(pattern);
    }
    return variants.length
      ? distinct.concat(variants, ranked.slice(distinct.length + variants.length))
      : ranked;
  };
}
