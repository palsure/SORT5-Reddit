import { Devvit, useWebView, useAsync, useState } from '@devvit/public-api';
import type { WebviewToBlockMessage, PuzzleData, AttemptData, StreakData, LeaderboardEntry } from './shared.js';

/* ═══════════════════════════════ Config ═══════════════════════════════ */

Devvit.configure({
  redis: true,
  redditAPI: true,
})

/* ═══════════════════════ Scheduled Daily Puzzle ═══════════════════════ */

Devvit.addSchedulerJob({
  name: 'dailyPuzzle',
  onRun: async (_event, context) => {
    const { redis, reddit } = context;
    const subredditId = context.subredditId ?? '';
    if (!redis || !reddit || !subredditId) return;

    // 50% chance: try trending world puzzle
    let puzzle: { category: string; direction: string; items: string[] } | null = null;
    if (Math.random() < 0.5 && typeof TRENDING_GENERATORS !== 'undefined') {
      const gens = [...TRENDING_GENERATORS].sort(() => Math.random() - 0.5);
      for (const gen of gens) {
        try {
          puzzle = gen.generate();
          if (puzzle) break;
        } catch { /* try next */ }
      }
    }

    // Fallback: pick a random puzzle from bank, avoiding repeats
    if (!puzzle) {
      const lastIdxRaw = await redis.get(`sub:${subredditId}:lastRandomIdx`);
      const lastIdx = lastIdxRaw ? parseInt(lastIdxRaw, 10) : -1;
      let idx = Math.floor(Math.random() * PUZZLE_BANK.length);
      if (PUZZLE_BANK.length > 1) {
        let tries = 0;
        while (idx === lastIdx && tries < 10) {
          idx = Math.floor(Math.random() * PUZZLE_BANK.length);
          tries++;
        }
      }
      await redis.set(`sub:${subredditId}:lastRandomIdx`, String(idx));
      puzzle = PUZZLE_BANK[idx];
    }

    // Build date string
    const now = new Date();
    const WDAYS_S = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
    const MONS_S = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    const dateStr = `${WDAYS_S[now.getUTCDay()]}, ${MONS_S[now.getUTCMonth()]} ${now.getUTCDate()}`;

    // Puzzle number
    const cntRaw = await redis.get(`sub:${subredditId}:puzzleCount`);
    const puzzleNum = (cntRaw ? parseInt(cntRaw, 10) : 0) + 1;
    await redis.set(`sub:${subredditId}:puzzleCount`, String(puzzleNum));

    const subreddit = await reddit.getCurrentSubreddit();
    const post = await reddit.submitPost({
      subredditName: subreddit.name,
      title: `Sort5 #${puzzleNum} — ${dateStr} · ${puzzle.category}`,
      preview: (
        <zstack height="100%" width="100%" alignment="center middle">
          <vstack height="100%" width="100%" backgroundColor="#0a0e1a" />
          <vstack alignment="center middle" gap="medium" padding="large">
            <text size="xxlarge" weight="bold" color="white">Sort5</text>
            <text size="medium" color="#96a7c6">Loading your puzzle...</text>
            <spacer size="small" />
            <icon name="load" color="#00d4ff" size="large" />
          </vstack>
        </zstack>
      ),
    });

    const postId = post.id ?? '';
    if (postId) {
      const puzzleData: PuzzleData = { category: puzzle.category, direction: puzzle.direction, items: puzzle.items };
      await redis.set(`post:${postId}:puzzle`, JSON.stringify(puzzleData));
      await redis.set(`post:${postId}:subredditId`, subredditId);
      await redis.set(`post:${postId}:puzzleNumber`, String(puzzleNum));
      await redis.set(`post:${postId}:createdAt`, String(Date.now()));
    }
    console.log(`[Sort5] Auto-posted daily puzzle #${puzzleNum}: ${puzzle.category}`);
  },
});

/* ═══════════════════════ Helpers ═══════════════════════ */

/** Deterministic shuffle seeded by a string (Fisher-Yates with simple hash) */
function seededShuffle<T>(arr: T[], seed: string): T[] {
  const out = [...arr];
  let h = 0;
  for (let i = 0; i < seed.length; i++) {
    h = (Math.imul(31, h) + seed.charCodeAt(i)) | 0;
  }
  const next = () => {
    h = (Math.imul(h, 1103515245) + 12345) | 0;
    return (h >>> 16) / 65536;
  };
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function todayStr(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Extract items-correct from composite score */
function scoreFromComposite(cs: number): number {
  return Math.floor(cs / 10000);
}

/** Extract human-readable time string from composite score */
function timeFromComposite(cs: number): string {
  const timeBonus = cs % 10000;
  const timeTenths = 6000 - timeBonus;
  const timeSec = timeTenths / 10;
  if (timeSec >= 60) {
    const min = Math.floor(timeSec / 60);
    const sec = Math.floor(timeSec % 60);
    return `${min}:${String(sec).padStart(2, '0')}`;
  }
  return `${timeSec.toFixed(1)}s`;
}

/** Format milliseconds as MM:SS */
function fmtAvgTime(ms: number): string {
  if (ms <= 0) return '00:00';
  const secs = Math.floor(ms / 1000);
  const mins = Math.floor(secs / 60);
  const rem = secs % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

/** Ordinal suffix for a day number */
function ordSuffix(n: number): string {
  if (n > 3 && n < 21) return 'TH';
  switch (n % 10) {
    case 1: return 'ST';
    case 2: return 'ND';
    case 3: return 'RD';
    default: return 'TH';
  }
}

/* ═══════════════════════ Puzzle Bank ═══════════════════════ */

const PUZZLE_BANK: { category: string; direction: string; items: string[] }[] = [
  { category: 'Planets by distance from the Sun', direction: 'closest to farthest', items: ['Mercury', 'Venus', 'Earth', 'Mars', 'Jupiter'] },
  { category: 'Tallest mountains', direction: 'tallest to shortest', items: ['Everest', 'K2', 'Kangchenjunga', 'Lhotse', 'Makalu'] },
  { category: 'Countries by population', direction: 'most to least', items: ['India', 'China', 'USA', 'Indonesia', 'Brazil'] },
  { category: 'Movies by box office', direction: 'highest to lowest', items: ['Avatar', 'Avengers: Endgame', 'Avatar 2', 'Titanic', 'Star Wars: TFA'] },
  { category: 'Social media by launch year', direction: 'earliest to latest', items: ['Facebook', 'Twitter', 'Instagram', 'TikTok', 'Threads'] },
  { category: 'Olympic host cities', direction: 'earliest to latest', items: ['Athens 2004', 'Beijing 2008', 'London 2012', 'Rio 2016', 'Tokyo 2020'] },
  { category: 'Fastest land animals', direction: 'fastest to slowest', items: ['Cheetah', 'Pronghorn', 'Springbok', 'Wildebeest', 'Lion'] },
  { category: 'Largest oceans', direction: 'largest to smallest', items: ['Pacific', 'Atlantic', 'Indian', 'Southern', 'Arctic'] },
  { category: 'Elements by atomic number', direction: 'lowest to highest', items: ['Hydrogen', 'Carbon', 'Oxygen', 'Iron', 'Gold'] },
  { category: 'US Presidents (recent)', direction: 'most recent to earliest', items: ['Biden', 'Trump', 'Obama', 'Bush', 'Clinton'] },
  { category: 'Harry Potter books', direction: 'first to last', items: ['Philosopher\'s Stone', 'Chamber of Secrets', 'Prisoner of Azkaban', 'Goblet of Fire', 'Order of Phoenix'] },
  { category: 'Longest rivers', direction: 'longest to shortest', items: ['Nile', 'Amazon', 'Yangtze', 'Mississippi', 'Yenisei'] },
  { category: 'Programming languages by age', direction: 'oldest to newest', items: ['C', 'C++', 'Python', 'Java', 'Rust'] },
  { category: 'Marvel Cinematic Universe phases', direction: 'earliest to latest', items: ['Iron Man', 'Avengers', 'Civil War', 'Endgame', 'Multiverse of Madness'] },
  { category: 'Decades of music genres', direction: 'earliest to latest', items: ['Jazz (1920s)', 'Rock (1950s)', 'Disco (1970s)', 'Hip Hop (1980s)', 'EDM (2010s)'] },
  { category: 'Space missions', direction: 'earliest to latest', items: ['Sputnik', 'Apollo 11', 'Voyager 1', 'Hubble Telescope', 'James Webb'] },
  { category: 'Largest countries by area', direction: 'largest to smallest', items: ['Russia', 'Canada', 'USA', 'China', 'Brazil'] },
  { category: 'World Cup winners (recent)', direction: 'most recent to earliest', items: ['Argentina 2022', 'France 2018', 'Germany 2014', 'Spain 2010', 'Italy 2006'] },
  { category: 'Hottest peppers', direction: 'hottest to mildest', items: ['Carolina Reaper', 'Trinidad Scorpion', 'Ghost Pepper', 'Habanero', 'Jalape\u00f1o'] },
  { category: 'Tallest buildings', direction: 'tallest to shortest', items: ['Burj Khalifa', 'Merdeka 118', 'Shanghai Tower', 'Abraj Al-Bait', 'Ping An Centre'] },
];

/* ═══════════════════════ Forms ═══════════════════════ */

const createPostFormKey = Devvit.createForm(
  {
    title: 'Create Sort5 Puzzle',
    description: 'Enter 5 items in their CORRECT order. Players will see them shuffled.',
    fields: [
      { type: 'string', name: 'category', label: 'Category (e.g. "Planets by size")', required: true },
      { type: 'string', name: 'direction', label: 'Direction (e.g. "largest to smallest")', required: true },
      { type: 'string', name: 'item1', label: 'Item 1 (first in correct order)', required: true },
      { type: 'string', name: 'item2', label: 'Item 2', required: true },
      { type: 'string', name: 'item3', label: 'Item 3', required: true },
      { type: 'string', name: 'item4', label: 'Item 4', required: true },
      { type: 'string', name: 'item5', label: 'Item 5 (last in correct order)', required: true },
    ],
  },
  async (event, context) => {
    const v = event.values;
    const category = String(v.category ?? '').trim();
    const direction = String(v.direction ?? '').trim();
    const items = [
      String(v.item1 ?? '').trim(),
      String(v.item2 ?? '').trim(),
      String(v.item3 ?? '').trim(),
      String(v.item4 ?? '').trim(),
      String(v.item5 ?? '').trim(),
    ];

    if (!category || !direction || items.some((i) => !i)) {
      context.ui.showToast({ text: 'All fields are required.', appearance: 'neutral' });
      return;
    }

    const { reddit, ui, redis } = context;
    const subreddit = await reddit.getCurrentSubreddit();
    const dateStr = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });

    // Track puzzle number
    const subId = context.subredditId ?? '';
    let puzzleNum = 1;
    if (redis && subId) {
      const cntRaw = await redis.get(`sub:${subId}:puzzleCount`);
      puzzleNum = (cntRaw ? parseInt(cntRaw, 10) : 0) + 1;
      await redis.set(`sub:${subId}:puzzleCount`, String(puzzleNum));
    }

    const post = await reddit.submitPost({
      subredditName: subreddit.name,
      title: `Sort5 #${puzzleNum} — ${dateStr} · ${category}`,
      preview: (
        <zstack height="100%" width="100%" alignment="center middle">
          <vstack height="100%" width="100%" backgroundColor="#0a0e1a" />
          <vstack alignment="center middle" gap="medium" padding="large">
            <text size="xxlarge" weight="bold" color="white">Sort5</text>
            <text size="medium" color="#96a7c6">Loading your puzzle...</text>
            <spacer size="small" />
            <icon name="load" color="#00d4ff" size="large" />
          </vstack>
        </zstack>
      ),
    });

    const postId = post.id ?? '';
    if (postId && redis) {
      const puzzle: PuzzleData = { category, direction, items };
      await redis.set(`post:${postId}:puzzle`, JSON.stringify(puzzle));
      await redis.set(`post:${postId}:subredditId`, subId);
      await redis.set(`post:${postId}:puzzleNumber`, String(puzzleNum));
      await redis.set(`post:${postId}:createdAt`, String(Date.now()));
    }

    ui.showToast({ text: 'Sort5 puzzle created!', appearance: 'success' });
    ui.navigateTo(post.url);
  }
);

/* ════════════════════ Custom Post Type ════════════════════ */

Devvit.addCustomPostType({
  name: 'Sort5',
  description: 'Daily sorting puzzle — arrange 5 items in the correct order.',
  height: 'tall',
  render: (context) => {
    const postId = context.postId ?? '';

    /* ── View state ── */
    const [view, setView] = useState('main');
    const [lbTab, setLbTab] = useState('today');

    /* ── Load all banner data (puzzle + stats + leaderboard) ── */
    const { data: bannerData } = useAsync(async () => {
      if (!context.redis || !postId) return null;
      const raw = await context.redis.get(`post:${postId}:puzzle`);
      const puzzle = raw ? (JSON.parse(raw) as PuzzleData) : null;

      const numRaw = await context.redis.get(`post:${postId}:puzzleNumber`);
      const puzzleNumber = numRaw ? parseInt(numRaw, 10) : 0;

      const countRaw = await context.redis.get(`post:${postId}:attemptCount`);
      const attemptCount = countRaw ? parseInt(countRaw, 10) : 0;

      const totalTimeRaw = await context.redis.get(`post:${postId}:totalTime`);
      const totalTime = totalTimeRaw ? parseInt(totalTimeRaw, 10) : 0;
      const avgTimeMs = attemptCount > 0 ? Math.floor(totalTime / attemptCount) : 0;

      const todayEntries = await context.redis.zRange(`post:${postId}:lb`, 0, 4, { reverse: true, by: 'rank' });

      const subredditId = context.subredditId ?? '';
      const weekEntries = subredditId
        ? await context.redis.zRange(`sub:${subredditId}:lb`, 0, 4, { reverse: true, by: 'rank' })
        : [];

      const createdAtRaw = await context.redis.get(`post:${postId}:createdAt`);
      const createdAt = createdAtRaw ? parseInt(createdAtRaw, 10) : null;

      // Per-user stats
      const userId = context.userId ?? '';
      const subredditId2 = context.subredditId ?? '';
      const playedRaw = userId && subredditId2 ? await context.redis.get(`sub:${subredditId2}:played:${userId}`) : null;
      const userPlayed = playedRaw ? parseInt(playedRaw, 10) : 0;
      const streakRaw = userId && subredditId2 ? await context.redis.get(`sub:${subredditId2}:streak:${userId}`) : null;
      const userStreak = streakRaw ? JSON.parse(streakRaw) as { current: number; best: number; lastPlayed: string } : { current: 0, best: 0, lastPlayed: '' };

      return {
        puzzle,
        puzzleNumber,
        attemptCount,
        avgTimeMs,
        createdAt,
        userPlayed,
        userStreak,
        todayLb: todayEntries.map((e) => ({ username: e.member, score: e.score })),
        weekLb: weekEntries.map((e) => ({ username: e.member, score: e.score })),
      };
    });

    const { mount } = useWebView({
      size: 'fullscreen',
      onMessage: async (event, { postMessage }) => {
        const data = event as unknown as WebviewToBlockMessage;
        const redis = context.redis;
        const subredditId = context.subredditId ?? '';
        const userId = context.userId ?? '';
        const username = context.username ?? userId;

        switch (data.type) {
          /* ────────────────── INIT ────────────────── */
          case 'INIT': {
            if (!redis || !postId) {
              postMessage({
                type: 'INIT_RESPONSE',
                payload: {
                  postId: '',
                  subredditId: '',
                  category: '',
                  direction: '',
                  items: [],
                  attempt: null,
                  correctOrder: null,
                  leaderboard: [],
                  streak: { current: 0, best: 0, lastPlayed: '' },
                  gamesPlayed: 0,
                  username: '',
                },
              });
              break;
            }

            // Load puzzle
            const puzzleRaw = await redis.get(`post:${postId}:puzzle`);
            if (!puzzleRaw) break;
            const puzzle: PuzzleData = JSON.parse(puzzleRaw);

            // Deterministic shuffle for this user
            const shuffled = seededShuffle(puzzle.items, `${postId}:${userId}`);

            // Check existing attempt
            const attemptRaw = await redis.get(`post:${postId}:attempt:${userId}`);
            let attempt: AttemptData | null = null;
            let correctOrder: string[] | null = null;
            if (attemptRaw) {
              attempt = JSON.parse(attemptRaw);
              correctOrder = puzzle.items; // reveal correct order after attempt
            }

            // Streak
            const streakRaw = await redis.get(`sub:${subredditId}:streak:${userId}`);
            const streak: StreakData = streakRaw
              ? JSON.parse(streakRaw)
              : { current: 0, best: 0, lastPlayed: '' };

            // Games played
            const gamesPlayedRaw = await redis.get(`sub:${subredditId}:played:${userId}`);
            const gamesPlayed = gamesPlayedRaw ? parseInt(gamesPlayedRaw, 10) : 0;

            // Leaderboard (cumulative / all-time)
            const lbKey = `sub:${subredditId}:lb`;
            const topEntries = await redis.zRange(lbKey, 0, 9, { reverse: true, by: 'rank' });
            const leaderboard: LeaderboardEntry[] = topEntries.map((e) => ({
              username: e.member,
              score: e.score,
            }));

            // Today leaderboard (per-post)
            const todayLbRaw = await redis.zRange(`post:${postId}:lb`, 0, 9, { reverse: true, by: 'rank' });
            const todayLb: LeaderboardEntry[] = todayLbRaw.map((e) => ({
              username: e.member,
              score: e.score,
            }));

            // This week leaderboard (subreddit cumulative)
            const weekLb = leaderboard; // same as cumulative for now

            postMessage({
              type: 'INIT_RESPONSE',
              payload: {
                postId,
                subredditId,
                category: puzzle.category,
                direction: puzzle.direction,
                items: shuffled,
                attempt,
                correctOrder,
                leaderboard,
                todayLb,
                weekLb,
                streak,
                gamesPlayed,
                username,
              },
            });
            break;
          }

          /* ────────────── SUBMIT_ANSWER ────────────── */
          case 'SUBMIT_ANSWER': {
            if (!redis || !postId || !userId) {
              postMessage({ type: 'SUBMIT_ANSWER_ACK', payload: { success: false, error: 'Missing context.' } });
              break;
            }

            // Check if already attempted
            const existingAttempt = await redis.get(`post:${postId}:attempt:${userId}`);
            if (existingAttempt) {
              postMessage({ type: 'SUBMIT_ANSWER_ACK', payload: { success: false, error: 'You already submitted.' } });
              break;
            }

            const puzzleRaw2 = await redis.get(`post:${postId}:puzzle`);
            if (!puzzleRaw2) {
              postMessage({ type: 'SUBMIT_ANSWER_ACK', payload: { success: false, error: 'Puzzle not found.' } });
              break;
            }
            const puzzle2: PuzzleData = JSON.parse(puzzleRaw2);
            const shuffled2 = seededShuffle(puzzle2.items, `${postId}:${userId}`);

            const playerOrder: number[] = data.payload.order;
            const timeTaken: number = data.payload.timeTaken ?? 0;
            if (!playerOrder || playerOrder.length !== 5) {
              postMessage({ type: 'SUBMIT_ANSWER_ACK', payload: { success: false, error: 'Invalid submission.' } });
              break;
            }

            // Score: how many items in the correct position
            const playerItems = playerOrder.map((idx) => shuffled2[idx]);
            let score = 0;
            for (let i = 0; i < 5; i++) {
              if (playerItems[i] === puzzle2.items[i]) score++;
            }

            // Composite score: correctness * 10000 + time bonus
            // Time bonus: max(0, 6000 - timeTakenInTenths) → faster = higher bonus, cap at 600s
            const timeTenths = Math.floor(timeTaken / 100);
            const timeBonus = Math.max(0, 6000 - timeTenths);
            const compositeScore = score * 10000 + timeBonus;

            // Store attempt
            const attemptData: AttemptData = {
              order: playerOrder,
              score,
              timeTaken,
              compositeScore,
              timestamp: Date.now(),
            };
            await redis.set(`post:${postId}:attempt:${userId}`, JSON.stringify(attemptData));

            // ── Track per-post stats ──
            const prevAttemptCount = await redis.get(`post:${postId}:attemptCount`);
            await redis.set(`post:${postId}:attemptCount`, String((prevAttemptCount ? parseInt(prevAttemptCount, 10) : 0) + 1));
            const prevTotalTime = await redis.get(`post:${postId}:totalTime`);
            await redis.set(`post:${postId}:totalTime`, String((prevTotalTime ? parseInt(prevTotalTime, 10) : 0) + timeTaken));
            await redis.zAdd(`post:${postId}:lb`, { member: username, score: compositeScore });

            // Update cumulative composite score
            const scoreKey = `sub:${subredditId}:score:${userId}`;
            const currentScore = await redis.get(scoreKey);
            const newCumulative = (currentScore ? parseInt(currentScore, 10) : 0) + compositeScore;
            await redis.set(scoreKey, String(newCumulative));

            // Update leaderboard sorted set (composite score for tiebreaking)
            await redis.zAdd(`sub:${subredditId}:lb`, { member: username, score: newCumulative });

            // Update streak
            const today = todayStr();
            const streakKey = `sub:${subredditId}:streak:${userId}`;
            const streakRaw2 = await redis.get(streakKey);
            const streak2: StreakData = streakRaw2
              ? JSON.parse(streakRaw2)
              : { current: 0, best: 0, lastPlayed: '' };

            const yesterday = new Date();
            yesterday.setDate(yesterday.getDate() - 1);
            const yesterdayStr = yesterday.toISOString().slice(0, 10);

            if (streak2.lastPlayed === today) {
              // Already played today — don't update streak
            } else if (streak2.lastPlayed === yesterdayStr) {
              streak2.current += 1;
            } else {
              streak2.current = 1;
            }
            streak2.lastPlayed = today;
            if (streak2.current > streak2.best) streak2.best = streak2.current;
            await redis.set(streakKey, JSON.stringify(streak2));

            // Update games played
            const playedKey = `sub:${subredditId}:played:${userId}`;
            const currentPlayed = await redis.get(playedKey);
            await redis.set(playedKey, String((currentPlayed ? parseInt(currentPlayed, 10) : 0) + 1));

            // Format time for comment
            const timeSec = Math.floor(timeTaken / 1000);
            const timeMin = Math.floor(timeSec / 60);
            const timeRemSec = timeSec % 60;
            const timeStr = timeMin > 0
              ? `${timeMin}:${timeRemSec.toString().padStart(2, '0')}`
              : `${timeSec}s`;

            // Post a comment with the score
            const emojiRow2 = puzzle2.items.map((_, i) => (playerItems[i] === puzzle2.items[i] ? '🟩' : '🟥')).join('');

            try {
              await context.reddit.submitComment({
                id: postId,
                text: `Sort5 — ${puzzle2.category}\n\n${emojiRow2} **${score}/5** | ⏱ ${timeStr}${streak2.current > 1 ? ` | 🔥${streak2.current}-day streak` : ''}`,
              });
            } catch {
              // Non-critical — continue even if comment fails
            }

            // Fetch updated leaderboards to send back
            const updatedTodayLb = await redis.zRange(`post:${postId}:lb`, 0, 9, { reverse: true, by: 'rank' });
            const updatedWeekLb = await redis.zRange(`sub:${subredditId}:lb`, 0, 9, { reverse: true, by: 'rank' });

            postMessage({
              type: 'SUBMIT_ANSWER_ACK',
              payload: {
                success: true,
                score,
                timeTaken,
                compositeScore,
                correctOrder: puzzle2.items,
                todayLb: updatedTodayLb.map((e) => ({ username: e.member, score: e.score })),
                weekLb: updatedWeekLb.map((e) => ({ username: e.member, score: e.score })),
              },
            });
            break;
          }

          /* ────────────── SUBMIT_PUZZLE (UGC) ────────────── */
          case 'SUBMIT_PUZZLE': {
            if (!redis || !subredditId) {
              postMessage({ type: 'SUBMIT_PUZZLE_ACK', payload: { success: false, error: 'Missing context.' } });
              break;
            }

            const { category, direction, items } = data.payload;
            if (!category?.trim() || !direction?.trim() || !items || items.length !== 5 || items.some((i) => !i?.trim())) {
              postMessage({ type: 'SUBMIT_PUZZLE_ACK', payload: { success: false, error: 'All 5 items, category, and direction are required.' } });
              break;
            }

            const submission = {
              category: category.trim(),
              direction: direction.trim(),
              items: items.map((i) => i.trim()),
              submittedBy: username,
              submittedAt: Date.now(),
            };

            const listKey = `sub:${subredditId}:submissions`;
            await redis.set(
              `${listKey}:${Date.now()}:${userId}`,
              JSON.stringify(submission)
            );

            // Also track count for easy retrieval
            const countKey = `sub:${subredditId}:submissionCount`;
            const count = await redis.get(countKey);
            await redis.set(countKey, String((count ? parseInt(count, 10) : 0) + 1));

            // Store in a sorted set for ordered retrieval by mods
            await redis.zAdd(`sub:${subredditId}:submissionQueue`, {
              member: JSON.stringify(submission),
              score: Date.now(),
            });

            postMessage({ type: 'SUBMIT_PUZZLE_ACK', payload: { success: true } });
            break;
          }

          default:
            break;
        }
      },
    });

    /* ── Derived data ── */
    const cat = bannerData?.puzzle?.category ?? 'Sorting Puzzle';
    const dir = bannerData?.puzzle?.direction ?? '';
    const puzzleNum = bannerData?.puzzleNumber ?? 0;
    const totalRuns = bannerData?.attemptCount ?? 0;
    const avgTimeStr = fmtAvgTime(bannerData?.avgTimeMs ?? 0);
    const todayLb = bannerData?.todayLb ?? [];
    const weekLb = bannerData?.weekLb ?? [];
    const userPlayed = bannerData?.userPlayed ?? 0;
    const userStreak = bannerData?.userStreak ?? { current: 0, best: 0, lastPlayed: '' };

    const WDAYS = ['SUNDAY','MONDAY','TUESDAY','WEDNESDAY','THURSDAY','FRIDAY','SATURDAY'];
    const MONS = ['JANUARY','FEBRUARY','MARCH','APRIL','MAY','JUNE','JULY','AUGUST','SEPTEMBER','OCTOBER','NOVEMBER','DECEMBER'];
    const postDate = bannerData?.createdAt ? new Date(bannerData.createdAt) : new Date();
    const dateStr = `${WDAYS[postDate.getUTCDay()]}, ${MONS[postDate.getUTCMonth()]} ${postDate.getUTCDate()}${ordSuffix(postDate.getUTCDate())}, ${postDate.getUTCFullYear()}`;

    /* ════════════════════ LEADERBOARD VIEW ════════════════════ */
    if (view === 'leaderboard') {
      const entries = lbTab === 'today' ? todayLb : weekLb;
      const isToday = lbTab === 'today';

      const renderEntry = (entry: { username: string; score: number }, i: number) => {
        const rc = i === 0 ? '#ffd700' : i === 1 ? '#c0c0c0' : i === 2 ? '#cd7f32' : '#8fa4c4';
        const correct = scoreFromComposite(entry.score);
        const pct = Math.round((correct / 5) * 100);
        const pctColor = pct >= 100 ? '#06d6a0' : pct >= 60 ? '#ffd166' : '#ff922b';
        const info = isToday
          ? `${String(correct)}/5`
          : `${String(entry.score)} pts`;
        const tm = isToday ? timeFromComposite(entry.score) : '';
        return (
          <hstack gap="small" alignment="center middle" padding="small" backgroundColor="#0c1628" cornerRadius="medium" width="100%">
            <text size="medium" weight="bold" color={rc}>{String(i + 1)}</text>
            <vstack grow>
              <text size="medium" weight="bold" color="#ffffff">{entry.username}</text>
              <text size="xsmall" color="#8fa4c4">{info}</text>
            </vstack>
            {isToday ? <text size="medium" weight="bold" color={pctColor}>{`${String(pct)}%`}</text> : null}
            {isToday ? <text size="medium" weight="bold" color="#06d6a0">{tm}</text> : null}
          </hstack>
        );
      };

      return (
        <zstack height="100%" width="100%" alignment="center middle">
          <vstack height="100%" width="100%" backgroundColor="#040810" />
          <vstack height="100%" width="100%" padding="medium" gap="small">

            {/* Header */}
            <hstack alignment="center middle" width="100%">
              <button size="small" appearance="secondary" onPress={() => setView('main')}>Back</button>
              <spacer grow />
              <text size="large" weight="bold" color="#ffffff" style="heading">Rankings</text>
              <spacer grow />
            </hstack>

            <spacer size="xsmall" />

            {/* Tab buttons */}
            <hstack gap="small" alignment="center middle" width="100%">
              <button appearance={lbTab === 'today' ? 'success' : 'secondary'} size="small" grow onPress={() => setLbTab('today')}>TODAY</button>
              <button appearance={lbTab === 'week' ? 'success' : 'secondary'} size="small" grow onPress={() => setLbTab('week')}>THIS WEEK</button>
            </hstack>

            {/* Date */}
            <text size="xsmall" color="#8fa4c4" alignment="center">{dateStr}</text>

            <spacer size="xsmall" />

            {/* Entries */}
            {entries.length === 0 ? (
              <vstack alignment="center middle" padding="large" grow>
                <text size="medium" color="#8fa4c4">No entries yet. Be the first!</text>
              </vstack>
            ) : null}
            {entries[0] ? renderEntry(entries[0], 0) : null}
            {entries[1] ? renderEntry(entries[1], 1) : null}
            {entries[2] ? renderEntry(entries[2], 2) : null}
            {entries[3] ? renderEntry(entries[3], 3) : null}
            {entries[4] ? renderEntry(entries[4], 4) : null}

          </vstack>
        </zstack>
      );
    }

    /* ════════════════════ MAIN VIEW ════════════════════ */
    const pNum = puzzleNum > 0 ? puzzleNum : 1;

    return (
      <zstack height="100%" width="100%" alignment="center middle">
        <vstack height="100%" width="100%" backgroundColor="#040810" />
        <vstack height="100%" width="100%" alignment="center middle" padding="medium" gap="small">

          {/* ── Top row: challenge # (left) + date (right) ── */}
          <hstack width="100%" alignment="center middle">
            <text size="medium" weight="bold" color="#f5b342">{`Daily Sorting Challenge #${String(pNum)}`}</text>
            <spacer grow />
            <text size="xsmall" color="#8fa4c4">{dateStr}</text>
          </hstack>

          {/* ── Title block ── */}
          <text size="xxlarge" weight="bold" color="#06d6a0" style="heading">{'SORT5'}</text>
          <text size="medium" weight="bold" color="#ffffff">Arrange 5 options in the correct order</text>

          <spacer size="xsmall" />

          {/* ── Category card ── */}
          <vstack alignment="center middle" gap="xsmall" padding="small" cornerRadius="medium" backgroundColor="#0c1628" width="100%">
            <text size="large" weight="bold" color="#ffd43b">{cat.toUpperCase()}</text>
            {dir ? <text size="medium" color="#ffffff">{dir.toLowerCase()}</text> : null}
          </vstack>

          <spacer size="xsmall" />

          {/* ── Play button ── */}
          <hstack width="40%" alignment="center middle" padding="medium">
            <button appearance="success" size="large" icon="play-fill" grow onPress={() => mount()}>PLAY</button>
          </hstack>

          {/* ── Stats row ── */}
          <hstack gap="medium" alignment="center middle" backgroundColor="#0c1628" padding="small" cornerRadius="medium" width="100%">
            <vstack alignment="center middle" grow>
              <text size="xsmall" color="#8fa4c4" weight="bold">COMMUNITY AVG</text>
              <text size="large" color="#4da7f7" weight="bold">{avgTimeStr}</text>
            </vstack>
            <vstack alignment="center middle" grow>
              <text size="xsmall" color="#8fa4c4" weight="bold">TOTAL RUNS</text>
              <text size="large" color="#ffffff" weight="bold">{String(totalRuns)}</text>
            </vstack>
          </hstack>

          {/* ── Leaderboard button ── */}
          <hstack width="40%" alignment="center middle" padding="medium">
            <hstack
              grow
              alignment="center middle"
              backgroundColor="#f59f00"
              cornerRadius="full"
              padding="small"
              onPress={() => setView('leaderboard')}
            >
              <spacer grow />
              <text size="medium" weight="bold" color="#1a1a2e">{'🏆  RANKINGS'}</text>
              <spacer grow />
            </hstack>
          </hstack>

          {/* ── Player stats ── */}
          <hstack gap="medium" alignment="center middle" backgroundColor="#0c1628" padding="small" cornerRadius="medium" width="100%">
            <vstack alignment="center middle" grow>
              <text size="large" color="#ffffff" weight="bold">{String(userPlayed)}</text>
              <text size="xsmall" color="#8fa4c4" weight="bold">PLAYED</text>
            </vstack>
            <vstack alignment="center middle" grow>
              <text size="large" color="#ffffff" weight="bold">{userStreak.current > 0 ? `🔥${String(userStreak.current)}` : '0'}</text>
              <text size="xsmall" color="#8fa4c4" weight="bold">STREAK</text>
            </vstack>
            <vstack alignment="center middle" grow>
              <text size="large" color="#ffffff" weight="bold">{String(userStreak.best)}</text>
              <text size="xsmall" color="#8fa4c4" weight="bold">BEST</text>
            </vstack>
          </hstack>

        </vstack>
      </zstack>
    );
  },
});

/* ═══════════════════════ Menu Items ═══════════════════════ */

Devvit.addMenuItem({
  label: 'Create Sort5 puzzle (custom)',
  location: 'subreddit',
  forUserType: 'moderator',
  onPress: async (_event, context) => {
    context.ui.showForm(createPostFormKey);
  },
});

/* ─── Quick create random puzzle ─── */

async function createPuzzlePost(
  puzzle: { category: string; direction: string; items: string[] },
  context: { reddit: any; redis: any; ui: any; subredditId?: string }
) {
  const { reddit, ui, redis } = context;
  const subreddit = await reddit.getCurrentSubreddit();

  const now = new Date();
  const WDAYS2 = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  const MONS2 = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const dateStr = `${WDAYS2[now.getUTCDay()]}, ${MONS2[now.getUTCMonth()]} ${now.getUTCDate()}`;

  const subId = context.subredditId ?? '';
  let puzzleNum = 1;
  if (redis && subId) {
    const cntRaw = await redis.get(`sub:${subId}:puzzleCount`);
    puzzleNum = (cntRaw ? parseInt(cntRaw, 10) : 0) + 1;
    await redis.set(`sub:${subId}:puzzleCount`, String(puzzleNum));
  }

  const post = await reddit.submitPost({
    subredditName: subreddit.name,
    title: `Sort5 #${puzzleNum} — ${dateStr} · ${puzzle.category}`,
    preview: (
      <zstack height="100%" width="100%" alignment="center middle">
        <vstack height="100%" width="100%" backgroundColor="#0a0e1a" />
        <vstack alignment="center middle" gap="medium" padding="large">
          <text size="xxlarge" weight="bold" color="white">Sort5</text>
          <text size="medium" color="#96a7c6">Loading your puzzle...</text>
          <spacer size="small" />
          <icon name="load" color="#00d4ff" size="large" />
        </vstack>
      </zstack>
    ),
  });

  const postId = post.id ?? '';
  if (postId && redis) {
    const puzzleData: PuzzleData = { category: puzzle.category, direction: puzzle.direction, items: puzzle.items };
    await redis.set(`post:${postId}:puzzle`, JSON.stringify(puzzleData));
    await redis.set(`post:${postId}:subredditId`, subId);
    await redis.set(`post:${postId}:puzzleNumber`, String(puzzleNum));
    await redis.set(`post:${postId}:createdAt`, String(Date.now()));
  }

  ui.showToast({ text: `Sort5 #${puzzleNum} created!`, appearance: 'success' });
  ui.navigateTo(post.url);
}

Devvit.addMenuItem({
  label: 'Quick create random puzzle',
  location: 'subreddit',
  forUserType: 'moderator',
  onPress: async (_event, context) => {
    // Pick a random puzzle from the bank
    const idx = Math.floor(Math.random() * PUZZLE_BANK.length);
    const puzzle = PUZZLE_BANK[idx];
    await createPuzzlePost(puzzle, context);
  },
});

/* ─── Create Trending Puzzle (real-world trending topics) ─── */

// Large pools of real-world data for generating diverse puzzles

const WORLD_COUNTRIES_POPULATION = [
  { name: 'India', val: 1440 }, { name: 'China', val: 1425 }, { name: 'United States', val: 340 },
  { name: 'Indonesia', val: 278 }, { name: 'Pakistan', val: 240 }, { name: 'Nigeria', val: 230 },
  { name: 'Brazil', val: 216 }, { name: 'Bangladesh', val: 173 }, { name: 'Russia', val: 144 },
  { name: 'Ethiopia', val: 130 }, { name: 'Mexico', val: 130 }, { name: 'Japan', val: 124 },
  { name: 'Philippines', val: 117 }, { name: 'Egypt', val: 112 }, { name: 'DR Congo', val: 105 },
  { name: 'Vietnam', val: 100 }, { name: 'Turkey', val: 86 }, { name: 'Iran', val: 89 },
  { name: 'Germany', val: 84 }, { name: 'Thailand', val: 72 }, { name: 'UK', val: 68 },
  { name: 'France', val: 66 }, { name: 'Italy', val: 59 }, { name: 'South Africa', val: 62 },
  { name: 'Tanzania', val: 67 }, { name: 'South Korea', val: 52 }, { name: 'Colombia', val: 52 },
  { name: 'Kenya', val: 56 }, { name: 'Spain', val: 48 }, { name: 'Argentina', val: 46 },
];

const WORLD_COUNTRIES_AREA = [
  { name: 'Russia', val: 17098 }, { name: 'Canada', val: 9985 }, { name: 'United States', val: 9834 },
  { name: 'China', val: 9597 }, { name: 'Brazil', val: 8516 }, { name: 'Australia', val: 7692 },
  { name: 'India', val: 3287 }, { name: 'Argentina', val: 2780 }, { name: 'Kazakhstan', val: 2725 },
  { name: 'Algeria', val: 2382 }, { name: 'DR Congo', val: 2345 }, { name: 'Saudi Arabia', val: 2150 },
  { name: 'Mexico', val: 1964 }, { name: 'Indonesia', val: 1905 }, { name: 'Sudan', val: 1886 },
  { name: 'Libya', val: 1760 }, { name: 'Iran', val: 1648 }, { name: 'Mongolia', val: 1564 },
  { name: 'Peru', val: 1285 }, { name: 'Chad', val: 1284 },
];

const TALLEST_MOUNTAINS = [
  { name: 'Mount Everest', val: 8849 }, { name: 'K2', val: 8611 }, { name: 'Kangchenjunga', val: 8586 },
  { name: 'Lhotse', val: 8516 }, { name: 'Makalu', val: 8485 }, { name: 'Cho Oyu', val: 8188 },
  { name: 'Dhaulagiri', val: 8167 }, { name: 'Manaslu', val: 8163 }, { name: 'Nanga Parbat', val: 8126 },
  { name: 'Annapurna', val: 8091 }, { name: 'Gasherbrum I', val: 8080 }, { name: 'Broad Peak', val: 8051 },
  { name: 'Mont Blanc', val: 4809 }, { name: 'Mount Kilimanjaro', val: 5895 }, { name: 'Denali', val: 6190 },
];

const LONGEST_RIVERS = [
  { name: 'Nile', val: 6650 }, { name: 'Amazon', val: 6400 }, { name: 'Yangtze', val: 6300 },
  { name: 'Mississippi', val: 6275 }, { name: 'Yenisei', val: 5539 }, { name: 'Yellow River', val: 5464 },
  { name: 'Ob-Irtysh', val: 5410 }, { name: 'Congo', val: 4700 }, { name: 'Amur', val: 4444 },
  { name: 'Mekong', val: 4350 }, { name: 'Lena', val: 4400 }, { name: 'Mackenzie', val: 4241 },
  { name: 'Niger', val: 4200 }, { name: 'Ganges', val: 2525 }, { name: 'Danube', val: 2860 },
];

const LARGEST_OCEANS_SEAS = [
  { name: 'Pacific Ocean', val: 165250 }, { name: 'Atlantic Ocean', val: 106460 },
  { name: 'Indian Ocean', val: 70560 }, { name: 'Southern Ocean', val: 21960 },
  { name: 'Arctic Ocean', val: 14060 }, { name: 'South China Sea', val: 3500 },
  { name: 'Caribbean Sea', val: 2754 }, { name: 'Mediterranean Sea', val: 2500 },
  { name: 'Bering Sea', val: 2292 }, { name: 'Sea of Okhotsk', val: 1583 },
];

const BIGGEST_MOVIES_BOXOFFICE = [
  { name: 'Avatar (2009)', val: 2923 }, { name: 'Avengers: Endgame', val: 2799 },
  { name: 'Avatar: Way of Water', val: 2320 }, { name: 'Titanic', val: 2264 },
  { name: 'Star Wars: Force Awakens', val: 2071 }, { name: 'Avengers: Infinity War', val: 2052 },
  { name: 'Spider-Man: No Way Home', val: 1922 }, { name: 'Inside Out 2', val: 1699 },
  { name: 'Jurassic World', val: 1672 }, { name: 'The Lion King (2019)', val: 1663 },
  { name: 'The Avengers (2012)', val: 1519 }, { name: 'Furious 7', val: 1516 },
  { name: 'Top Gun: Maverick', val: 1496 }, { name: 'Frozen II', val: 1453 },
  { name: 'Barbie (2023)', val: 1442 }, { name: 'Black Panther', val: 1349 },
];

const PLANETS_SIZE = [
  { name: 'Jupiter', val: 139820 }, { name: 'Saturn', val: 116460 },
  { name: 'Uranus', val: 50724 }, { name: 'Neptune', val: 49244 },
  { name: 'Earth', val: 12742 }, { name: 'Venus', val: 12104 },
  { name: 'Mars', val: 6779 }, { name: 'Mercury', val: 4879 },
];

const PLANETS_DISTANCE = [
  { name: 'Mercury', val: 58 }, { name: 'Venus', val: 108 }, { name: 'Earth', val: 150 },
  { name: 'Mars', val: 228 }, { name: 'Jupiter', val: 778 }, { name: 'Saturn', val: 1434 },
  { name: 'Uranus', val: 2871 }, { name: 'Neptune', val: 4495 },
];

const TECH_COMPANIES_VALUE = [
  { name: 'Apple', val: 3400 }, { name: 'Microsoft', val: 3100 }, { name: 'NVIDIA', val: 2900 },
  { name: 'Alphabet (Google)', val: 2200 }, { name: 'Amazon', val: 2100 },
  { name: 'Meta (Facebook)', val: 1500 }, { name: 'Taiwan Semiconductor', val: 900 },
  { name: 'Tesla', val: 800 }, { name: 'Samsung', val: 400 }, { name: 'Netflix', val: 350 },
  { name: 'Adobe', val: 230 }, { name: 'Salesforce', val: 270 }, { name: 'Intel', val: 100 },
  { name: 'Spotify', val: 90 }, { name: 'Uber', val: 150 },
];

const HISTORICAL_EVENTS = [
  { name: 'Printing press invented', val: 1440 }, { name: 'Columbus reaches Americas', val: 1492 },
  { name: 'American Revolution begins', val: 1775 }, { name: 'French Revolution', val: 1789 },
  { name: 'First photograph taken', val: 1826 }, { name: 'Telephone invented', val: 1876 },
  { name: 'First powered flight', val: 1903 }, { name: 'World War I begins', val: 1914 },
  { name: 'TV invented', val: 1927 }, { name: 'World War II ends', val: 1945 },
  { name: 'DNA structure discovered', val: 1953 }, { name: 'Moon landing', val: 1969 },
  { name: 'World Wide Web created', val: 1991 }, { name: 'iPhone launched', val: 2007 },
  { name: 'ChatGPT released', val: 2022 }, { name: 'First email sent', val: 1971 },
  { name: 'Fall of Berlin Wall', val: 1989 }, { name: 'Titanic sinks', val: 1912 },
  { name: 'First computer (ENIAC)', val: 1945 }, { name: 'Gutenberg Bible printed', val: 1455 },
];

const CITIES_POPULATION = [
  { name: 'Tokyo', val: 37400 }, { name: 'Delhi', val: 32900 }, { name: 'Shanghai', val: 29200 },
  { name: 'S\u00e3o Paulo', val: 22600 }, { name: 'Mexico City', val: 22100 },
  { name: 'Cairo', val: 22000 }, { name: 'Mumbai', val: 21700 }, { name: 'Beijing', val: 21500 },
  { name: 'Dhaka', val: 23200 }, { name: 'Osaka', val: 19100 }, { name: 'New York City', val: 18900 },
  { name: 'Karachi', val: 16800 }, { name: 'Istanbul', val: 15900 }, { name: 'Buenos Aires', val: 15400 },
  { name: 'Kolkata', val: 15100 }, { name: 'Lagos', val: 15900 }, { name: 'Manila', val: 14400 },
  { name: 'Rio de Janeiro', val: 13600 }, { name: 'London', val: 9500 }, { name: 'Paris', val: 11100 },
  { name: 'Los Angeles', val: 12500 }, { name: 'Bangkok', val: 11100 }, { name: 'Seoul', val: 9900 },
];

const FASTEST_ANIMALS = [
  { name: 'Peregrine Falcon', val: 389 }, { name: 'Golden Eagle', val: 320 },
  { name: 'White-throated Needletail', val: 170 }, { name: 'Cheetah', val: 120 },
  { name: 'Sailfish', val: 110 }, { name: 'Pronghorn Antelope', val: 98 },
  { name: 'Blue Wildebeest', val: 80 }, { name: 'Lion', val: 80 },
  { name: 'Thomson\'s Gazelle', val: 80 }, { name: 'Greyhound', val: 72 },
  { name: 'Horse', val: 70 }, { name: 'Ostrich', val: 70 },
  { name: 'Grizzly Bear', val: 56 }, { name: 'Elephant', val: 40 },
  { name: 'Human (Usain Bolt)', val: 45 },
];

const TALLEST_BUILDINGS = [
  { name: 'Burj Khalifa', val: 828 }, { name: 'Merdeka 118', val: 679 },
  { name: 'Shanghai Tower', val: 632 }, { name: 'Abraj Al-Bait', val: 601 },
  { name: 'Ping An Finance Centre', val: 599 }, { name: 'Lotte World Tower', val: 555 },
  { name: 'One World Trade Center', val: 541 }, { name: 'Guangzhou CTF', val: 530 },
  { name: 'Taipei 101', val: 508 }, { name: 'Shanghai World Financial', val: 492 },
  { name: 'Empire State Building', val: 443 }, { name: 'Eiffel Tower', val: 330 },
];

const MOST_SPOKEN_LANGUAGES = [
  { name: 'English', val: 1460 }, { name: 'Mandarin Chinese', val: 1120 },
  { name: 'Hindi', val: 600 }, { name: 'Spanish', val: 560 },
  { name: 'French', val: 310 }, { name: 'Arabic', val: 310 },
  { name: 'Bengali', val: 270 }, { name: 'Portuguese', val: 260 },
  { name: 'Russian', val: 255 }, { name: 'Japanese', val: 125 },
  { name: 'German', val: 135 }, { name: 'Korean', val: 82 },
  { name: 'Italian', val: 68 }, { name: 'Turkish', val: 80 },
];

const DEEPEST_OCEANS = [
  { name: 'Mariana Trench', val: 10994 }, { name: 'Tonga Trench', val: 10823 },
  { name: 'Philippine Trench', val: 10540 }, { name: 'Kuril-Kamchatka Trench', val: 10542 },
  { name: 'Kermadec Trench', val: 10047 }, { name: 'Japan Trench', val: 9810 },
  { name: 'Puerto Rico Trench', val: 8376 }, { name: 'South Sandwich Trench', val: 8266 },
  { name: 'Peru-Chile Trench', val: 8065 }, { name: 'Aleutian Trench', val: 7679 },
];

const LARGEST_DESERTS = [
  { name: 'Antarctic Desert', val: 14200 }, { name: 'Arctic Desert', val: 13985 },
  { name: 'Sahara Desert', val: 9200 }, { name: 'Arabian Desert', val: 2330 },
  { name: 'Gobi Desert', val: 1295 }, { name: 'Patagonian Desert', val: 673 },
  { name: 'Great Victoria Desert', val: 647 }, { name: 'Syrian Desert', val: 520 },
  { name: 'Great Basin Desert', val: 492 }, { name: 'Chihuahuan Desert', val: 453 },
];

const SOCIAL_MEDIA_USERS = [
  { name: 'Facebook', val: 3070 }, { name: 'YouTube', val: 2500 }, { name: 'WhatsApp', val: 2000 },
  { name: 'Instagram', val: 2000 }, { name: 'TikTok', val: 1580 }, { name: 'WeChat', val: 1340 },
  { name: 'Telegram', val: 900 }, { name: 'Snapchat', val: 800 },
  { name: 'X (Twitter)', val: 611 }, { name: 'Pinterest', val: 482 },
  { name: 'Reddit', val: 430 }, { name: 'LinkedIn', val: 310 },
];

const MOST_VISITED_COUNTRIES = [
  { name: 'France', val: 100 }, { name: 'Spain', val: 85 }, { name: 'United States', val: 79 },
  { name: 'Turkey', val: 57 }, { name: 'Italy', val: 57 }, { name: 'Mexico', val: 45 },
  { name: 'UK', val: 38 }, { name: 'Germany', val: 37 }, { name: 'Thailand', val: 35 },
  { name: 'Greece', val: 33 }, { name: 'Austria', val: 32 }, { name: 'Japan', val: 32 },
  { name: 'China', val: 30 }, { name: 'UAE', val: 28 }, { name: 'Malaysia', val: 26 },
];

const OLYMPIC_GOLD_MEDALS = [
  { name: 'United States', val: 1180 }, { name: 'Soviet Union', val: 473 },
  { name: 'Germany (all)', val: 428 }, { name: 'Great Britain', val: 296 },
  { name: 'France', val: 265 }, { name: 'China', val: 263 }, { name: 'Italy', val: 259 },
  { name: 'Sweden', val: 208 }, { name: 'Australia', val: 177 }, { name: 'Japan', val: 199 },
  { name: 'Hungary', val: 182 }, { name: 'South Korea', val: 110 }, { name: 'Russia', val: 149 },
];

// Helper: pick N random unique items from a pool (sorted by val), return top 5
function pickTrendingItems(
  pool: { name: string; val: number }[],
  sampleSize: number,
  sortDir: 'desc' | 'asc' = 'desc'
): { name: string; val: number }[] {
  const shuffled = [...pool].sort(() => Math.random() - 0.5).slice(0, sampleSize);
  shuffled.sort((a, b) => sortDir === 'desc' ? b.val - a.val : a.val - b.val);
  return shuffled.slice(0, 5);
}

// Trending puzzle generators (world topics)
const TRENDING_GENERATORS: {
  name: string;
  generate: () => { category: string; direction: string; items: string[] } | null;
}[] = [
  {
    name: 'Countries by population',
    generate: () => {
      const picks = pickTrendingItems(WORLD_COUNTRIES_POPULATION, 10, 'desc');
      return { category: 'Countries by population', direction: 'most people to fewest', items: picks.map((p) => p.name) };
    },
  },
  {
    name: 'Countries by area',
    generate: () => {
      const picks = pickTrendingItems(WORLD_COUNTRIES_AREA, 10, 'desc');
      return { category: 'Countries by area', direction: 'largest to smallest', items: picks.map((p) => p.name) };
    },
  },
  {
    name: 'Tallest mountains',
    generate: () => {
      const picks = pickTrendingItems(TALLEST_MOUNTAINS, 8, 'desc');
      return { category: 'Mountains by height', direction: 'tallest to shortest', items: picks.map((p) => p.name) };
    },
  },
  {
    name: 'Longest rivers',
    generate: () => {
      const picks = pickTrendingItems(LONGEST_RIVERS, 8, 'desc');
      return { category: 'Rivers by length', direction: 'longest to shortest', items: picks.map((p) => p.name) };
    },
  },
  {
    name: 'Oceans and seas by size',
    generate: () => {
      const picks = pickTrendingItems(LARGEST_OCEANS_SEAS, 8, 'desc');
      return { category: 'Oceans & seas by area', direction: 'largest to smallest', items: picks.map((p) => p.name) };
    },
  },
  {
    name: 'Movies by box office',
    generate: () => {
      const picks = pickTrendingItems(BIGGEST_MOVIES_BOXOFFICE, 10, 'desc');
      return { category: 'Movies by box office', direction: 'highest grossing to lowest', items: picks.map((p) => p.name) };
    },
  },
  {
    name: 'Planets by size',
    generate: () => {
      const picks = pickTrendingItems(PLANETS_SIZE, 8, 'desc');
      return { category: 'Planets by diameter', direction: 'largest to smallest', items: picks.map((p) => p.name) };
    },
  },
  {
    name: 'Planets by distance from Sun',
    generate: () => {
      const picks = pickTrendingItems(PLANETS_DISTANCE, 8, 'asc');
      return { category: 'Planets by distance from Sun', direction: 'closest to farthest', items: picks.map((p) => p.name) };
    },
  },
  {
    name: 'Tech companies by market cap',
    generate: () => {
      const picks = pickTrendingItems(TECH_COMPANIES_VALUE, 10, 'desc');
      return { category: 'Tech companies by market cap', direction: 'most valuable to least', items: picks.map((p) => p.name) };
    },
  },
  {
    name: 'Historical events timeline',
    generate: () => {
      const picks = pickTrendingItems(HISTORICAL_EVENTS, 10, 'asc');
      return { category: 'Historical events', direction: 'earliest to most recent', items: picks.map((p) => p.name) };
    },
  },
  {
    name: 'Cities by population',
    generate: () => {
      const picks = pickTrendingItems(CITIES_POPULATION, 10, 'desc');
      return { category: 'Cities by population', direction: 'most people to fewest', items: picks.map((p) => p.name) };
    },
  },
  {
    name: 'Fastest animals',
    generate: () => {
      const picks = pickTrendingItems(FASTEST_ANIMALS, 8, 'desc');
      return { category: 'Fastest animals', direction: 'fastest to slowest', items: picks.map((p) => p.name) };
    },
  },
  {
    name: 'Tallest buildings',
    generate: () => {
      const picks = pickTrendingItems(TALLEST_BUILDINGS, 8, 'desc');
      return { category: 'Tallest buildings in the world', direction: 'tallest to shortest', items: picks.map((p) => p.name) };
    },
  },
  {
    name: 'Most spoken languages',
    generate: () => {
      const picks = pickTrendingItems(MOST_SPOKEN_LANGUAGES, 8, 'desc');
      return { category: 'Languages by total speakers', direction: 'most speakers to fewest', items: picks.map((p) => p.name) };
    },
  },
  {
    name: 'Deepest ocean trenches',
    generate: () => {
      const picks = pickTrendingItems(DEEPEST_OCEANS, 8, 'desc');
      return { category: 'Deepest ocean trenches', direction: 'deepest to shallowest', items: picks.map((p) => p.name) };
    },
  },
  {
    name: 'Largest deserts',
    generate: () => {
      const picks = pickTrendingItems(LARGEST_DESERTS, 8, 'desc');
      return { category: 'Largest deserts in the world', direction: 'largest to smallest', items: picks.map((p) => p.name) };
    },
  },
  {
    name: 'Social media by users',
    generate: () => {
      const picks = pickTrendingItems(SOCIAL_MEDIA_USERS, 10, 'desc');
      return { category: 'Social media platforms by users', direction: 'most users to fewest', items: picks.map((p) => p.name) };
    },
  },
  {
    name: 'Most visited countries',
    generate: () => {
      const picks = pickTrendingItems(MOST_VISITED_COUNTRIES, 10, 'desc');
      return { category: 'Most visited countries', direction: 'most tourists to fewest', items: picks.map((p) => p.name) };
    },
  },
  {
    name: 'Olympic gold medals by country',
    generate: () => {
      const picks = pickTrendingItems(OLYMPIC_GOLD_MEDALS, 10, 'desc');
      return { category: 'Countries by Olympic gold medals', direction: 'most golds to fewest', items: picks.map((p) => p.name) };
    },
  },
];

Devvit.addMenuItem({
  label: 'Create Trending Puzzle (world topics)',
  location: 'subreddit',
  forUserType: 'moderator',
  onPress: async (_event, context) => {
    context.ui.showToast({ text: 'Generating trending world puzzle...', appearance: 'neutral' });

    // Pick a random generator
    const generators = [...TRENDING_GENERATORS].sort(() => Math.random() - 0.5);
    let puzzle: { category: string; direction: string; items: string[] } | null = null;

    for (const gen of generators) {
      try {
        puzzle = gen.generate();
        if (puzzle) break;
      } catch { /* try next */ }
    }

    if (!puzzle) {
      // Fallback to random puzzle bank
      context.ui.showToast({ text: 'Falling back to puzzle bank.', appearance: 'neutral' });
      const idx = Math.floor(Math.random() * PUZZLE_BANK.length);
      puzzle = PUZZLE_BANK[idx];
    }

    await createPuzzlePost(puzzle, context);
  },
});

/* ─── Create from template ─── */

const templateFormKey = Devvit.createForm(
  {
    title: 'Create from Template',
    description: 'Pick a category to auto-generate a puzzle.',
    fields: [
      {
        type: 'select',
        name: 'template',
        label: 'Choose a puzzle template',
        options: PUZZLE_BANK.map((p, i) => ({
          label: `${p.category} (${p.direction})`,
          value: String(i),
        })),
        required: true,
      },
    ],
  },
  async (event, context) => {
    const val = event.values.template;
    const idx = parseInt(Array.isArray(val) ? val[0] : String(val ?? '0'), 10);
    const puzzle = PUZZLE_BANK[idx] ?? PUZZLE_BANK[0];
    await createPuzzlePost(puzzle, context);
  }
);

Devvit.addMenuItem({
  label: 'Create Sort5 from template',
  location: 'subreddit',
  forUserType: 'moderator',
  onPress: async (_event, context) => {
    context.ui.showForm(templateFormKey);
  },
});

/* ─── Enable / Disable daily auto-post ─── */

Devvit.addMenuItem({
  label: 'Enable daily auto-puzzle',
  location: 'subreddit',
  forUserType: 'moderator',
  onPress: async (_event, context) => {
    const { scheduler, redis, ui } = context;
    const subredditId = context.subredditId ?? '';
    if (!scheduler || !redis) {
      ui.showToast({ text: 'Scheduler not available.', appearance: 'neutral' });
      return;
    }

    // Cancel any existing daily job first
    const existingJobId = await redis.get(`sub:${subredditId}:dailyJobId`);
    if (existingJobId) {
      try { await scheduler.cancelJob(existingJobId); } catch { /* ok */ }
    }

    // Schedule daily at 9:00 AM UTC
    const jobId = await scheduler.runJob({
      name: 'dailyPuzzle',
      cron: '0 9 * * *', // 9:00 AM UTC every day
    });
    await redis.set(`sub:${subredditId}:dailyJobId`, jobId);
    ui.showToast({ text: 'Daily auto-puzzle enabled! A new puzzle will post every day at 9 AM UTC.', appearance: 'success' });
  },
});

Devvit.addMenuItem({
  label: 'Disable daily auto-puzzle',
  location: 'subreddit',
  forUserType: 'moderator',
  onPress: async (_event, context) => {
    const { scheduler, redis, ui } = context;
    const subredditId = context.subredditId ?? '';
    if (!scheduler || !redis) {
      ui.showToast({ text: 'Scheduler not available.', appearance: 'neutral' });
      return;
    }

    const existingJobId = await redis.get(`sub:${subredditId}:dailyJobId`);
    if (existingJobId) {
      try { await scheduler.cancelJob(existingJobId); } catch { /* ok */ }
      await redis.del(`sub:${subredditId}:dailyJobId`);
      ui.showToast({ text: 'Daily auto-puzzle disabled.', appearance: 'success' });
    } else {
      ui.showToast({ text: 'No daily auto-puzzle is currently scheduled.', appearance: 'neutral' });
    }
  },
});

/* ─── Auto-setup on app install ─── */

Devvit.addTrigger({
  event: 'AppInstall',
  onEvent: async (_event, context) => {
    const { scheduler, redis } = context;
    const subredditId = context.subredditId ?? '';
    if (!scheduler || !redis || !subredditId) return;

    // Auto-enable daily puzzle on install
    const jobId = await scheduler.runJob({
      name: 'dailyPuzzle',
      cron: '0 9 * * *', // 9:00 AM UTC every day
    });
    await redis.set(`sub:${subredditId}:dailyJobId`, jobId);
    console.log(`[Sort5] Daily auto-puzzle scheduled for sub ${subredditId}`);
  },
});

/* ─── Review submissions (moderator) ─── */

const reviewFormKey = Devvit.createForm(
  (data) => {
    const sub = data?.submission as { category: string; direction: string; items: string[]; submittedBy: string } | undefined;
    if (!sub) {
      return {
        title: 'No Pending Submissions',
        description: 'There are no puzzle submissions to review.',
        fields: [],
      };
    }
    return {
      title: `Review Submission by u/${sub.submittedBy}`,
      description: `Category: ${sub.category}\nDirection: ${sub.direction}\nItems (in order): ${sub.items.join(', ')}`,
      fields: [
        {
          type: 'select',
          name: 'action',
          label: 'Action',
          options: [
            { label: 'Approve & Create Post', value: 'approve' },
            { label: 'Skip', value: 'skip' },
          ],
          defaultValue: ['skip'],
        },
      ],
    };
  },
  async (event, context) => {
    const action = Array.isArray(event.values.action) ? event.values.action[0] : event.values.action;
    if (action !== 'approve') {
      context.ui.showToast({ text: 'Skipped.', appearance: 'neutral' });
      return;
    }

    // The submission data was passed via context — retrieve from Redis
    const subredditId = context.subredditId ?? '';
    const redis = context.redis;
    if (!redis || !subredditId) return;

    const queueKey = `sub:${subredditId}:submissionQueue`;
    const oldest = await redis.zRange(queueKey, 0, 0, { by: 'rank' });
    if (!oldest.length) {
      context.ui.showToast({ text: 'No submissions.', appearance: 'neutral' });
      return;
    }

    const sub = JSON.parse(oldest[0].member) as { category: string; direction: string; items: string[]; submittedBy: string };

    // Remove from queue
    await redis.zRem(queueKey, [oldest[0].member]);

    // Create the post
    const subreddit = await context.reddit.getCurrentSubreddit();
    const dateStr = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });

    // Track puzzle number
    const cntRaw2 = await redis.get(`sub:${subredditId}:puzzleCount`);
    const puzzleNum2 = (cntRaw2 ? parseInt(cntRaw2, 10) : 0) + 1;
    await redis.set(`sub:${subredditId}:puzzleCount`, String(puzzleNum2));

    const post = await context.reddit.submitPost({
      subredditName: subreddit.name,
      title: `Sort5 #${puzzleNum2} — ${dateStr} · ${sub.category} (by u/${sub.submittedBy})`,
      preview: (
        <zstack height="100%" width="100%" alignment="center middle">
          <vstack height="100%" width="100%" backgroundColor="#0a0e1a" />
          <vstack alignment="center middle" gap="medium" padding="large">
            <text size="xxlarge" weight="bold" color="white">Sort5</text>
            <text size="medium" color="#96a7c6">Loading your puzzle...</text>
            <spacer size="small" />
            <icon name="load" color="#00d4ff" size="large" />
          </vstack>
        </zstack>
      ),
    });

    const postId = post.id ?? '';
    if (postId) {
      const puzzle: PuzzleData = { category: sub.category, direction: sub.direction, items: sub.items };
      await redis.set(`post:${postId}:puzzle`, JSON.stringify(puzzle));
      await redis.set(`post:${postId}:subredditId`, subredditId);
      await redis.set(`post:${postId}:puzzleNumber`, String(puzzleNum2));
      await redis.set(`post:${postId}:createdAt`, String(Date.now()));
    }

    context.ui.showToast({ text: `Puzzle by u/${sub.submittedBy} published!`, appearance: 'success' });
    context.ui.navigateTo(post.url);
  }
);

Devvit.addMenuItem({
  label: 'Review Sort5 submissions',
  location: 'subreddit',
  forUserType: 'moderator',
  onPress: async (_event, context) => {
    const redis = context.redis;
    const subredditId = context.subredditId ?? '';
    if (!redis || !subredditId) {
      context.ui.showToast({ text: 'Error loading submissions.', appearance: 'neutral' });
      return;
    }

    const queueKey = `sub:${subredditId}:submissionQueue`;
    const oldest = await redis.zRange(queueKey, 0, 0, { by: 'rank' });
    if (!oldest.length) {
      context.ui.showToast({ text: 'No pending submissions!', appearance: 'neutral' });
      return;
    }

    const sub = JSON.parse(oldest[0].member);
    context.ui.showForm(reviewFormKey, { submission: sub });
  },
});

export default Devvit;
