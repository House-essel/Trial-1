import fs from 'fs';
import matter from 'gray-matter';

export interface Turn {
  timestamp: string;
  participant: string;
  content: string;
}

export interface Chitchat {
  frontmatter: Record<string, unknown>;
  preamble: string;
  turns: Turn[];
}

const TURN_HEADER = /^### (\d{4}-\d{2}-\d{2}T[\d:Z]+) — (.+)$/;

export function parse(filePath: string): Chitchat {
  const raw = fs.readFileSync(filePath, 'utf8');
  const parsed = matter(raw);

  const body = parsed.content;
  const sections = body.split(/\n---\n/);

  const turns: Turn[] = [];
  let preamble = '';

  for (const section of sections) {
    const trimmed = section.trim();
    if (!trimmed) continue;

    const firstLine = trimmed.split('\n')[0].trim();
    const m = firstLine.match(TURN_HEADER);
    if (m) {
      const rest = trimmed.slice(firstLine.length).trim();
      // Strip trailing signature line "— participant"
      const sigLine = `— ${m[2].trim()}`;
      const content = rest.endsWith(sigLine)
        ? rest.slice(0, -sigLine.length).trim()
        : rest;
      turns.push({ timestamp: m[1], participant: m[2].trim(), content });
    } else {
      preamble += (preamble ? '\n\n---\n\n' : '') + trimmed;
    }
  }

  return { frontmatter: parsed.data as Record<string, unknown>, preamble, turns };
}

export function appendTurn(filePath: string, participant: string, content: string): string {
  const timestamp = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');

  let fileContent = fs.readFileSync(filePath, 'utf8');

  // Update last_turn in frontmatter
  fileContent = fileContent.replace(/^(last_turn:\s*).+$/m, `$1${timestamp}`);

  // Ensure participants list includes this bot
  const participantsMatch = fileContent.match(/^(participants:\s*\[)(.+?)(\])$/m);
  if (participantsMatch && !participantsMatch[2].includes(participant)) {
    fileContent = fileContent.replace(
      /^(participants:\s*\[)(.+?)(\])$/m,
      `$1$2, ${participant}$3`
    );
  }

  const turn = `### ${timestamp} — ${participant}\n\n${content}\n\n— ${participant}`;
  fileContent = fileContent.trimEnd() + '\n\n---\n\n' + turn + '\n';

  fs.writeFileSync(filePath, fileContent, 'utf8');
  return timestamp;
}

export function getLastTurnTimestamp(filePath: string): string | null {
  const raw = fs.readFileSync(filePath, 'utf8');
  const m = raw.match(/^last_turn:\s*(.+)$/m);
  return m ? m[1].trim() : null;
}

export function getLastNonBotTurn(turns: Turn[], botSlug: string): Turn | undefined {
  for (let i = turns.length - 1; i >= 0; i--) {
    if (turns[i].participant !== botSlug) return turns[i];
  }
  return undefined;
}
