import { useEffect, useRef, useState, useCallback } from 'react';
import type { BlocksToWebviewMessage, DevvitMessage, AttemptData, StreakData, LeaderboardEntry } from './shared';

/* ── Demo data for standalone / localhost testing ── */
const DEMO_PUZZLES = [
  { category: 'Planets by distance from the Sun', direction: 'closest to farthest', items: ['Mercury', 'Venus', 'Earth', 'Mars', 'Jupiter'] },
  { category: 'Movies by release year', direction: 'oldest to newest', items: ['Jaws', 'E.T.', 'Jurassic Park', 'Titanic', 'Avatar'] },
  { category: 'Countries by population', direction: 'most to least', items: ['India', 'China', 'USA', 'Indonesia', 'Brazil'] },
  { category: 'Elements by atomic number', direction: 'lowest to highest', items: ['Hydrogen', 'Carbon', 'Oxygen', 'Iron', 'Gold'] },
  { category: 'Social media by launch year', direction: 'earliest to latest', items: ['Facebook', 'Twitter', 'Instagram', 'TikTok', 'Threads'] },
];

function shuffleArray<T>(arr: T[]): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function useDevvit() {
  const [postId, setPostId] = useState('');
  const [subredditId, setSubredditId] = useState('');
  const [category, setCategory] = useState('');
  const [direction, setDirection] = useState('');
  const [items, setItems] = useState<string[]>([]);
  const [attempt, setAttempt] = useState<AttemptData | null>(null);
  const [correctOrder, setCorrectOrder] = useState<string[] | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [todayLb, setTodayLb] = useState<LeaderboardEntry[]>([]);
  const [weekLb, setWeekLb] = useState<LeaderboardEntry[]>([]);
  const [streak, setStreak] = useState<StreakData>({ current: 0, best: 0, lastPlayed: '' });
  const [gamesPlayed, setGamesPlayed] = useState(0);
  const [username, setUsername] = useState('');
  const [loading, setLoading] = useState(true);
  const [isDemo, setIsDemo] = useState(false);

  const ackAnswerRef = useRef<((v: { success: boolean; score?: number; timeTaken?: number; compositeScore?: number; correctOrder?: string[]; error?: string }) => void) | null>(null);
  const ackPuzzleRef = useRef<((v: { success: boolean; error?: string }) => void) | null>(null);
  const readyRef = useRef(false);
  const demoCorrectRef = useRef<string[]>([]);

  useEffect(() => {
    const handler = (event: MessageEvent<DevvitMessage>) => {
      const msg = event.data;
      if (msg?.type !== 'devvit-message' || !msg.data?.message) return;
      const data = msg.data.message as BlocksToWebviewMessage;

      switch (data.type) {
        case 'INIT_RESPONSE':
          setPostId(data.payload.postId);
          setSubredditId(data.payload.subredditId);
          setCategory(data.payload.category);
          setDirection(data.payload.direction);
          setItems(data.payload.items);
          setAttempt(data.payload.attempt);
          setCorrectOrder(data.payload.correctOrder);
          setLeaderboard(data.payload.leaderboard);
          setTodayLb(data.payload.todayLb ?? []);
          setWeekLb(data.payload.weekLb ?? []);
          setStreak(data.payload.streak);
          setGamesPlayed(data.payload.gamesPlayed);
          setUsername(data.payload.username);
          // Apply theme from Devvit host if provided
          if (data.payload.theme) {
            document.documentElement.setAttribute('data-theme', data.payload.theme);
          }
          setLoading(false);
          readyRef.current = true;
          break;

        case 'SUBMIT_ANSWER_ACK':
          // Update leaderboards if returned
          if (data.payload.todayLb) setTodayLb(data.payload.todayLb);
          if (data.payload.weekLb) setWeekLb(data.payload.weekLb);
          if (ackAnswerRef.current) {
            ackAnswerRef.current(data.payload);
            ackAnswerRef.current = null;
          }
          break;

        case 'SUBMIT_PUZZLE_ACK':
          if (ackPuzzleRef.current) {
            ackPuzzleRef.current(data.payload);
            ackPuzzleRef.current = null;
          }
          break;
      }
    };

    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, []);

  // Send INIT on mount, fall back to demo mode after 1s if no response
  useEffect(() => {
    if (readyRef.current) return;
    window.parent.postMessage({ type: 'INIT' }, '*');

    const timeout = setTimeout(() => {
      if (readyRef.current) return;
      // No Devvit response — load demo mode
      const puzzle = DEMO_PUZZLES[Math.floor(Math.random() * DEMO_PUZZLES.length)];
      demoCorrectRef.current = puzzle.items;
      setCategory(puzzle.category);
      setDirection(puzzle.direction);
      setItems(shuffleArray(puzzle.items));
      setStreak({ current: 3, best: 7, lastPlayed: '' });
      setGamesPlayed(12);
      setUsername('demo_user');
      setLeaderboard([
        { username: 'puzzlemaster', score: 48 },
        { username: 'demo_user', score: 35 },
        { username: 'sortking', score: 29 },
      ]);
      setTodayLb([
        { username: 'puzzlemaster', score: 50000 },
        { username: 'demo_user', score: 45000 },
      ]);
      setWeekLb([
        { username: 'puzzlemaster', score: 48 },
        { username: 'demo_user', score: 35 },
        { username: 'sortking', score: 29 },
      ]);
      setIsDemo(true);
      setLoading(false);
    }, 1000);

    return () => clearTimeout(timeout);
  }, []);

  const submitAnswer = useCallback((order: number[], timeTaken: number) => {
    if (isDemo) {
      // Score locally in demo mode
      const playerItems = order.map((idx) => items[idx]);
      const correct = demoCorrectRef.current;
      let score = 0;
      for (let i = 0; i < 5; i++) {
        if (playerItems[i] === correct[i]) score++;
      }
      const timeBonus = Math.max(0, 6000 - Math.floor(timeTaken / 100));
      const compositeScore = score * 10000 + timeBonus;
      return Promise.resolve({ success: true, score, timeTaken, compositeScore, correctOrder: correct });
    }
    return new Promise<{ success: boolean; score?: number; timeTaken?: number; compositeScore?: number; correctOrder?: string[]; error?: string }>((resolve) => {
      ackAnswerRef.current = resolve;
      window.parent.postMessage({ type: 'SUBMIT_ANSWER', payload: { order, timeTaken } }, '*');
    });
  }, [isDemo, items]);

  const submitPuzzle = useCallback((cat: string, dir: string, puzzleItems: string[]) => {
    if (isDemo) {
      return Promise.resolve({ success: true });
    }
    return new Promise<{ success: boolean; error?: string }>((resolve) => {
      ackPuzzleRef.current = resolve;
      window.parent.postMessage({ type: 'SUBMIT_PUZZLE', payload: { category: cat, direction: dir, items: puzzleItems } }, '*');
    });
  }, [isDemo]);

  return {
    postId,
    subredditId,
    category,
    direction,
    items,
    attempt,
    correctOrder,
    leaderboard,
    todayLb,
    weekLb,
    streak,
    gamesPlayed,
    username,
    loading,
    setAttempt,
    setCorrectOrder,
    setStreak,
    submitAnswer,
    submitPuzzle,
  };
}
