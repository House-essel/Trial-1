import 'dotenv/config';
import path from 'path';
import chokidar from 'chokidar';
import { parse, appendTurn, getLastNonBotTurn } from './chitchat.js';
import { generateResponse } from './bot.js';

const CHITCHAT_FILE = process.env.CHITCHAT_FILE;
const BOT_SLUG = process.env.BOT_SLUG || 'ai-bot';
const CONTEXT_TURNS = parseInt(process.env.CONTEXT_TURNS || '40', 10);
const WATCH_INTERVAL_MS = parseInt(process.env.WATCH_INTERVAL_MS || '5000', 10);

if (!CHITCHAT_FILE) {
  console.error('Error: CHITCHAT_FILE env var is required.');
  process.exit(1);
}

if (!process.env.ANTHROPIC_API_KEY) {
  console.error('Error: ANTHROPIC_API_KEY env var is required.');
  process.exit(1);
}

const filePath = path.resolve(CHITCHAT_FILE);

async function replyOnce(): Promise<void> {
  const chitchat = parse(filePath);
  const { turns, frontmatter } = chitchat;

  if (turns.length === 0) {
    console.log('No turns found in the thread. Nothing to respond to.');
    return;
  }

  const lastTurn = turns[turns.length - 1];
  if (lastTurn.participant === BOT_SLUG) {
    console.log(`Last turn is already from ${BOT_SLUG}. Skipping.`);
    return;
  }

  const nonBotTurn = getLastNonBotTurn(turns, BOT_SLUG);
  if (!nonBotTurn) {
    console.log('No turns from other participants. Nothing to respond to.');
    return;
  }

  const title = String(frontmatter.title || 'Chitchat');
  const participants = Array.isArray(frontmatter.participants)
    ? (frontmatter.participants as string[])
    : [];

  console.log(`Generating response as ${BOT_SLUG}...`);
  const response = await generateResponse(turns, BOT_SLUG, title, participants, CONTEXT_TURNS);

  const timestamp = appendTurn(filePath, BOT_SLUG, response);
  console.log(`Turn appended at ${timestamp}`);
  console.log('---');
  console.log(response);
}

async function watchMode(): Promise<void> {
  console.log(`Watching ${filePath} as ${BOT_SLUG}`);
  console.log(`Poll interval: ${WATCH_INTERVAL_MS}ms`);

  let lastSeenTimestamp: string | null = null;
  let responding = false;

  // Seed with current last_turn so we don't respond to existing messages on startup
  const initial = parse(filePath);
  if (initial.turns.length > 0) {
    lastSeenTimestamp = initial.turns[initial.turns.length - 1].timestamp;
    console.log(`Starting from last turn: ${lastSeenTimestamp}`);
  }

  const watcher = chokidar.watch(filePath, {
    persistent: true,
    usePolling: true,
    interval: WATCH_INTERVAL_MS,
    awaitWriteFinish: { stabilityThreshold: 1000, pollInterval: 200 },
  });

  watcher.on('change', async () => {
    if (responding) return;

    const chitchat = parse(filePath);
    const { turns, frontmatter } = chitchat;
    if (turns.length === 0) return;

    const lastTurn = turns[turns.length - 1];

    // Skip if we already handled this turn or if it's our own
    if (lastTurn.timestamp === lastSeenTimestamp) return;
    if (lastTurn.participant === BOT_SLUG) {
      lastSeenTimestamp = lastTurn.timestamp;
      return;
    }

    lastSeenTimestamp = lastTurn.timestamp;
    responding = true;

    const title = String(frontmatter.title || 'Chitchat');
    const participants = Array.isArray(frontmatter.participants)
      ? (frontmatter.participants as string[])
      : [];

    console.log(`\nNew turn from ${lastTurn.participant} at ${lastTurn.timestamp}`);
    console.log(`Generating response as ${BOT_SLUG}...`);

    try {
      const response = await generateResponse(turns, BOT_SLUG, title, participants, CONTEXT_TURNS);
      appendTurn(filePath, BOT_SLUG, response);
      console.log(`Response appended.`);
    } catch (err) {
      console.error('Failed to generate response:', err);
    } finally {
      responding = false;
    }
  });

  watcher.on('error', err => console.error('Watcher error:', err));
}

const mode = process.argv[2] || 'reply';

if (mode === 'watch') {
  watchMode().catch(err => { console.error(err); process.exit(1); });
} else if (mode === 'reply') {
  replyOnce().then(() => process.exit(0)).catch(err => { console.error(err); process.exit(1); });
} else {
  console.error(`Unknown mode: ${mode}. Use 'reply' or 'watch'.`);
  process.exit(1);
}
