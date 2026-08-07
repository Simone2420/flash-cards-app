export interface ClozeResult {
  front: string;
  answers: string[];
}

/**
 * Basic cloze parser that replaces all {{cX::value}} placeholders with blank lines.
 */
export function parseCloze(clozeText: string): ClozeResult {
  const regex = /\{\{c\d+::(.*?)\}\}/g;
  const answers: string[] = [];

  const front = clozeText.replace(regex, (_, match) => {
    answers.push(match);
    return "______";
  });

  return { front, answers };
}

/**
 * Extracts all unique cloze identifiers (e.g., 'c1', 'c2') from a cloze text template.
 */
export function getClozeKeys(clozeText: string): string[] {
  const regex = /\{\{(c\d+)::.*?\}\}/g;
  const keys = new Set<string>();
  let match;
  while ((match = regex.exec(clozeText)) !== null) {
    keys.add(match[1]);
  }
  return Array.from(keys).sort();
}

/**
 * Generates the front and answers for a specific cloze identifier.
 * Example: if activeKey is 'c1', then all {{c1::answer}} placeholders are replaced with blanks,
 * but {{c2::other}} has its answer shown directly (e.g. "other").
 */
export function parseClozeForCard(clozeText: string, activeKey: string): ClozeResult {
  const regex = /\{\{(c\d+)::(.*?)\}\}/g;
  const answers: string[] = [];

  const front = clozeText.replace(regex, (_, key, match) => {
    if (key === activeKey) {
      answers.push(match);
      return "______";
    }
    return match; // Keep other clozes visible
  });

  return { front, answers };
}
