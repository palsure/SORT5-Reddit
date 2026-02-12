/* ───────────────────────── Sort5 shared types ───────────────────────── */

/** Puzzle data stored in Redis (correct order is items array order) */
export type PuzzleData = {
  category: string;
  direction: string; // e.g. "oldest to newest"
  items: string[]; // 5 items in CORRECT order
};

/** A player's recorded attempt */
export type AttemptData = {
  order: number[]; // indices into the shuffled array the player placed
  score: number; // 0-5 correct items
  timeTaken: number; // milliseconds from puzzle load to submission
  compositeScore: number; // score * 10000 + timeBonus
  timestamp: number;
};

/** Streak info */
export type StreakData = {
  current: number;
  best: number;
  lastPlayed: string; // ISO date string (YYYY-MM-DD)
};

/** Leaderboard entry */
export type LeaderboardEntry = {
  username: string;
  score: number; // composite score (cumulative)
};

/* ───────────── Webview → Blocks messages ───────────── */

export type WebviewToBlockMessage =
  | { type: 'INIT' }
  | { type: 'SUBMIT_ANSWER'; payload: { order: number[]; timeTaken: number } }
  | { type: 'SUBMIT_PUZZLE'; payload: { category: string; direction: string; items: string[] } };

/* ───────────── Blocks → Webview messages ───────────── */

export type BlocksToWebviewMessage =
  | {
      type: 'INIT_RESPONSE';
      payload: {
        postId: string;
        subredditId: string;
        category: string;
        direction: string;
        items: string[]; // shuffled for this user
        attempt: AttemptData | null; // null if not yet attempted
        correctOrder: string[] | null; // only sent if attempt exists
        leaderboard: LeaderboardEntry[];
        todayLb?: LeaderboardEntry[];
        weekLb?: LeaderboardEntry[];
        streak: StreakData;
        gamesPlayed: number;
        username: string;
        theme?: 'light' | 'dark';
      };
    }
  | {
      type: 'SUBMIT_ANSWER_ACK';
      payload: {
        success: boolean;
        score?: number;
        timeTaken?: number;
        compositeScore?: number;
        correctOrder?: string[];
        todayLb?: LeaderboardEntry[];
        weekLb?: LeaderboardEntry[];
        error?: string;
      };
    }
  | {
      type: 'SUBMIT_PUZZLE_ACK';
      payload: { success: boolean; error?: string };
    };

/** Wrapper that Devvit sends to the webview */
export type DevvitMessage = {
  type: 'devvit-message';
  data: { message: BlocksToWebviewMessage };
};
