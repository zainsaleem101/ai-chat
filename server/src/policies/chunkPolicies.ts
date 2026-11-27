import { createHash } from "node:crypto";

const MAX_CHUNK_CHARS = 1800;
const OVERLAP_CHARS = 240;

export interface PolicyChunk {
  id: string;
  chunkKey: string;
  title: string;
  section: string;
  text: string;
  tier: "all" | "free" | "pro" | "enterprise";
  rank: "all" | "standard" | "silver" | "gold";
}

function getAudience(sectionHeading: string): {
  section: string;
  tier: PolicyChunk["tier"];
  rank: PolicyChunk["rank"];
} {
  const match = sectionHeading.match(
    /^(.*?)\s+\[tier=(all|free|pro|enterprise); rank=(all|standard|silver|gold)\]$/i,
  );
  if (!match) {
    return { section: sectionHeading, tier: "all", rank: "all" };
  }

  return {
    section: match[1].trim(),
    tier: match[2].toLowerCase() as PolicyChunk["tier"],
    rank: match[3].toLowerCase() as PolicyChunk["rank"],
  };
}

function stablePointId(value: string): string {
  const bytes = createHash("sha256").update(value).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function splitByWords(text: string, maxChars: number): string[] {
  const words = text.split(/\s+/);
  const fragments: string[] = [];
  let current = "";

  for (const word of words) {
    if (current && current.length + word.length + 1 > maxChars) {
      fragments.push(current);
      current = "";
    }
    current = current ? `${current} ${word}` : word;
  }

  if (current) fragments.push(current);
  return fragments;
}

function splitOversizedParagraph(text: string, maxChars: number): string[] {
  if (text.length <= maxChars) return [text];

  const sentences = text.match(/[^.!?]+[.!?]+|[^.!?]+$/g) ?? [text];
  const fragments: string[] = [];
  let current = "";

  for (const sentence of sentences.map((part) => part.trim()).filter(Boolean)) {
    if (sentence.length > maxChars) {
      if (current) {
        fragments.push(current);
        current = "";
      }
      fragments.push(...splitByWords(sentence, maxChars));
      continue;
    }

    if (current && current.length + sentence.length + 1 > maxChars) {
      fragments.push(current);
      current = "";
    }
    current = current ? `${current} ${sentence}` : sentence;
  }

  if (current) fragments.push(current);
  return fragments;
}

function getOverlap(text: string): string {
  const overlap = text.slice(-OVERLAP_CHARS);
  const firstSpace = overlap.indexOf(" ");
  return firstSpace === -1 ? overlap : overlap.slice(firstSpace + 1);
}

export function chunkPolicyMarkdown(markdown: string, source: string): PolicyChunk[] {
  const title = markdown.match(/^#\s+(.+)$/m)?.[1]?.trim();
  if (!title) throw new Error(`Policy document ${source} must start with an H1 title.`);

  const headings = [...markdown.matchAll(/^##\s+(.+)$/gm)];
  if (headings.length === 0) {
    throw new Error(`Policy document ${source} must contain at least one H2 section.`);
  }

  const chunks: PolicyChunk[] = [];
  for (let sectionIndex = 0; sectionIndex < headings.length; sectionIndex += 1) {
    const heading = headings[sectionIndex];
    const audience = getAudience(heading[1].trim());
    const section = audience.section;
    if (heading.index === undefined) {
      throw new Error(`Could not locate section ${section} in ${source}.`);
    }
    const start = heading.index + heading[0].length;
    const end = headings[sectionIndex + 1]?.index ?? markdown.length;
    const body = markdown.slice(start, end).trim();
    const prefix = `Policy: ${title} (fictional demo, not actual Temu policy)\nSection: ${section}\n`;
    const bodyLimit = MAX_CHUNK_CHARS - prefix.length;
    const paragraphs = body
      .split(/\n\s*\n/)
      .map((paragraph) => paragraph.replace(/[ \t]+/g, " ").trim())
      .filter(Boolean);

    let current = "";
    let sectionChunkIndex = 0;
    const saveChunk = (text: string) => {
      const chunkKey = `${source}:${section}:${sectionChunkIndex}`;
      chunks.push({
        id: stablePointId(chunkKey),
        chunkKey,
        title,
        section,
        text: `${prefix}${text}`,
        tier: audience.tier,
        rank: audience.rank,
      });
      sectionChunkIndex += 1;
    };

    for (const paragraph of paragraphs) {
      for (const fragment of splitOversizedParagraph(
        paragraph,
        bodyLimit - OVERLAP_CHARS,
      )) {
        if (current && current.length + fragment.length + 2 > bodyLimit) {
          saveChunk(current);
          current = `${getOverlap(current)} ${fragment}`.trim();
        } else {
          current = current ? `${current}\n\n${fragment}` : fragment;
        }
      }
    }

    if (current) saveChunk(current);
  }

  return chunks;
}
