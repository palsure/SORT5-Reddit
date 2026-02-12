import { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import { useDevvit } from './useDevvit';

/* ═══════════════════════════ Theme Toggle ═══════════════════════════ */

function useTheme() {
  const [theme, setThemeState] = useState<'light' | 'dark'>(() => {
    return (document.documentElement.getAttribute('data-theme') as 'light' | 'dark') || 'dark';
  });

  const toggle = useCallback(() => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setThemeState(next);
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem('sort5-theme', next);
  }, [theme]);

  // Observe external changes (from polling in main.tsx)
  useEffect(() => {
    const observer = new MutationObserver(() => {
      const current = document.documentElement.getAttribute('data-theme') as 'light' | 'dark';
      if (current && current !== theme) setThemeState(current);
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, [theme]);

  return { theme, toggle };
}

function ThemeToggle({ theme, onToggle }: { theme: 'light' | 'dark'; onToggle: () => void }) {
  return (
    <button
      className="theme-toggle"
      onClick={onToggle}
      type="button"
      aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
      title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
    >
      {theme === 'dark' ? '\u2600\uFE0F' : '\uD83C\uDF19'}
    </button>
  );
}

/* ═══════════════════════════ App ═══════════════════════════ */

const SCORE_LABELS: Record<number, { text: string; cls: string }> = {
  5: { text: 'PERFECT SORT!', cls: 'perfect' },
  4: { text: 'So close! Amazing work.', cls: 'great' },
  3: { text: 'Nice effort!', cls: 'good' },
  2: { text: 'Keep practicing!', cls: 'ok' },
  1: { text: 'Tricky one, huh?', cls: 'ok' },
  0: { text: 'Better luck tomorrow!', cls: 'ok' },
};

const CONFETTI_COLORS = ['#818cf8', '#c084fc', '#34d399', '#fbbf24', '#f87171', '#38bdf8', '#fb923c'];
const PARTICLE_COLORS = ['rgba(6,214,160,0.3)', 'rgba(224,64,251,0.2)', 'rgba(77,171,247,0.25)', 'rgba(255,212,59,0.2)'];

function FloatingParticles() {
  return (
    <div className="particles-container">
      {Array.from({ length: 20 }).map((_, i) => (
        <div
          key={i}
          className="particle"
          style={{
            left: `${Math.random() * 100}%`,
            width: `${2 + Math.random() * 4}px`,
            height: `${2 + Math.random() * 4}px`,
            background: PARTICLE_COLORS[i % PARTICLE_COLORS.length],
            animationDuration: `${8 + Math.random() * 12}s`,
            animationDelay: `${Math.random() * 10}s`,
            '--drift': `${-40 + Math.random() * 80}px`,
          } as React.CSSProperties}
        />
      ))}
    </div>
  );
}

function SparkleOverlay() {
  return (
    <div className="sparkle-container">
      {Array.from({ length: 30 }).map((_, i) => (
        <div
          key={i}
          className="sparkle"
          style={{
            left: `${10 + Math.random() * 80}%`,
            top: `${10 + Math.random() * 80}%`,
            animationDelay: `${Math.random() * 2}s`,
            animationDuration: `${1 + Math.random() * 1.5}s`,
            width: `${2 + Math.random() * 4}px`,
            height: `${2 + Math.random() * 4}px`,
          }}
        />
      ))}
    </div>
  );
}

export function App() {
  const {
    postId,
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
  } = useDevvit();

  /* ──── local state ──── */
  const [slots, setSlots] = useState<(number | null)[]>([null, null, null, null, null]);
  const [selectedChip, setSelectedChip] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const [showUgc, setShowUgc] = useState(false);
  const [showCorrectOrderModal, setShowCorrectOrderModal] = useState(false);
  const [ugcCategory, setUgcCategory] = useState('');
  const [ugcDirection, setUgcDirection] = useState('');
  const [ugcItems, setUgcItems] = useState(['', '', '', '', '']);
  const [ugcSubmitting, setUgcSubmitting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [showConfetti, setShowConfetti] = useState(false);
  const [lbTab, setLbTab] = useState<'today' | 'week'>('today');
  const [gameStarted, setGameStarted] = useState(false);
  const [moveCount, setMoveCount] = useState(0);
  const [finalMoveCount, setFinalMoveCount] = useState(0);
  const [animatedScore, setAnimatedScore] = useState(0);
  const confettiTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  /* ──── Timer ──── */
  const startTimeRef = useRef<number>(Date.now());
  const [elapsedMs, setElapsedMs] = useState(0);
  const [finalTimeMs, setFinalTimeMs] = useState<number | null>(null);

  const { theme, toggle: toggleTheme } = useTheme();

  const hasAttempt = attempt !== null;
  const isStandalone = !postId;

  /* Reset slots when items arrive (don't start timer yet) */
  const itemsKey = items.join('|||');
  useEffect(() => {
    if (items.length === 5 && !hasAttempt) {
      setSlots([null, null, null, null, null]);
      setSelectedChip(null);
      setMoveCount(0);
      setGameStarted(false);
      setElapsedMs(0);
      setFinalTimeMs(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemsKey, hasAttempt]);

  /* Live timer tick — only runs after user clicks "Start" */
  useEffect(() => {
    if (hasAttempt || loading || items.length !== 5 || !gameStarted) return;
    const interval = setInterval(() => {
      setElapsedMs(Date.now() - startTimeRef.current);
    }, 100);
    return () => clearInterval(interval);
  }, [hasAttempt, loading, items.length, gameStarted]);

  /* If attempt was loaded from server (already played), use stored time */
  useEffect(() => {
    if (attempt?.timeTaken) {
      setFinalTimeMs(attempt.timeTaken);
    }
  }, [attempt]);

  /* ──── result helpers ──── */
  const resultData = useMemo(() => {
    if (!attempt || !correctOrder) return null;
    const playerItems = attempt.order.map((idx) => items[idx]);
    return correctOrder.map((correctItem, i) => ({
      playerItem: playerItems[i],
      correctItem,
      isCorrect: playerItems[i] === correctItem,
      position: i + 1,
    }));
  }, [attempt, correctOrder, items]);

  // Derive display score from resultData to ensure consistency with emoji blocks
  const displayScore = resultData ? resultData.filter((r) => r.isCorrect).length : (attempt?.score ?? 0);

  /* Animate score counter — uses displayScore for consistency */
  useEffect(() => {
    if (!attempt || !resultData) return;
    const target = displayScore;
    setAnimatedScore(0);
    if (target === 0) return; // no animation needed for 0
    let current = 0;
    const interval = setInterval(() => {
      current++;
      setAnimatedScore(current);
      if (current >= target) clearInterval(interval);
    }, 120);
    return () => clearInterval(interval);
  }, [attempt, resultData, displayScore]);

  /* ──── Slot-based interaction (bank + slots) ──── */
  const bankItems = useMemo(() => {
    const placed = new Set(slots.filter((s): s is number => s !== null));
    return Array.from({ length: items.length }, (_, i) => i).filter((i) => !placed.has(i));
  }, [slots, items.length]);

  const allSlotsFilled = slots.every((s) => s !== null);

  // Tap a chip in the bank
  const handleChipTap = useCallback((itemIdx: number) => {
    if (hasAttempt || submitting) return;
    if (selectedChip === itemIdx) {
      setSelectedChip(null); // deselect
    } else {
      setSelectedChip(itemIdx);
    }
  }, [hasAttempt, submitting, selectedChip]);

  // Tap a slot
  const handleSlotTap = useCallback((slotIdx: number) => {
    if (hasAttempt || submitting) return;

    if (selectedChip !== null) {
      // Place selected chip into this slot
      setSlots((prev) => {
        const next = [...prev];
        // If slot already has something, it goes back to bank
        next[slotIdx] = selectedChip;
        return next;
      });
      setSelectedChip(null);
      setMoveCount((c) => c + 1);
    } else if (slots[slotIdx] !== null) {
      // Tapping a filled slot removes the item (sends back to bank)
      setSlots((prev) => {
        const next = [...prev];
        next[slotIdx] = null;
        return next;
      });
    }
  }, [hasAttempt, submitting, selectedChip, slots]);

  /* ──── submit ──── */
  const handleSubmit = useCallback(async () => {
    if (!allSlotsFilled) return;
    const submitOrder = slots as number[];
    setSubmitting(true);
    setFeedback(null);
    setFinalMoveCount(moveCount);
    const timeTaken = Date.now() - startTimeRef.current;
    setFinalTimeMs(timeTaken);
    try {
      const result = await submitAnswer(submitOrder, timeTaken);
      if (result.success && result.score !== undefined) {
        const composite = result.compositeScore ?? result.score * 10000;
        setAttempt({ order: submitOrder, score: result.score, timeTaken, compositeScore: composite, timestamp: Date.now() });
        if (result.correctOrder) setCorrectOrder(result.correctOrder);

        setStreak((prev) => {
          const today = new Date().toISOString().slice(0, 10);
          const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
          let current = prev.current;
          if (prev.lastPlayed === today) { /* noop */ }
          else if (prev.lastPlayed === yesterday) { current += 1; }
          else { current = 1; }
          return { current, best: Math.max(current, prev.best), lastPlayed: today };
        });

        if (result.score >= 4) {
          setShowConfetti(true);
          confettiTimeoutRef.current = setTimeout(() => setShowConfetti(false), 3000);
        }
      } else {
        setFeedback({ type: 'error', msg: (result as any).error ?? 'Submission failed.' });
        setFinalTimeMs(null); // reset on failure
      }
    } catch {
      setFeedback({ type: 'error', msg: 'Network error. Try again.' });
      setFinalTimeMs(null);
    } finally {
      setSubmitting(false);
    }
  }, [slots, allSlotsFilled, moveCount, submitAnswer, setAttempt, setCorrectOrder, setStreak]);

  /* ──── time formatter ──── */
  const formatTime = useCallback((ms: number) => {
    const totalSec = Math.floor(ms / 1000);
    const min = Math.floor(totalSec / 60);
    const sec = totalSec % 60;
    const tenths = Math.floor((ms % 1000) / 100);
    if (min > 0) return `${min}:${sec.toString().padStart(2, '0')}.${tenths}`;
    return `${sec}.${tenths}s`;
  }, []);

  /* ──── share ──── */
  const shareText = useMemo(() => {
    if (!attempt || !correctOrder) return '';
    const playerItems = attempt.order.map((idx) => items[idx]);
    const emojis = correctOrder.map((item, i) => (playerItems[i] === item ? '🟩' : '🟥')).join('');
    const timeStr = attempt.timeTaken ? ` | ⏱${formatTime(attempt.timeTaken)}` : '';
    return `Sort5 — ${category}\n${emojis} ${attempt.score}/5${timeStr}${streak.current > 1 ? ` | 🔥${streak.current}-day streak` : ''}\nPlay on Reddit!`;
  }, [attempt, correctOrder, items, category, streak, formatTime]);

  const handleShare = useCallback(() => {
    if (!shareText) return;
    navigator.clipboard.writeText(shareText).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }, [shareText]);

  /* ──── UGC submit ──── */
  const handleUgcSubmit = useCallback(async () => {
    if (!ugcCategory.trim() || !ugcDirection.trim() || ugcItems.some((i) => !i.trim())) {
      setFeedback({ type: 'error', msg: 'Fill in all fields for your puzzle idea.' });
      return;
    }
    setUgcSubmitting(true);
    setFeedback(null);
    try {
      const result = await submitPuzzle(ugcCategory.trim(), ugcDirection.trim(), ugcItems.map((i) => i.trim()));
      if (result.success) {
        setFeedback({ type: 'success', msg: 'Puzzle submitted! A mod will review it.' });
        setUgcCategory('');
        setUgcDirection('');
        setUgcItems(['', '', '', '', '']);
        setShowUgc(false);
      } else {
        setFeedback({ type: 'error', msg: (result as any).error ?? 'Submission failed.' });
      }
    } finally {
      setUgcSubmitting(false);
    }
  }, [ugcCategory, ugcDirection, ugcItems, submitPuzzle]);

  const scoreLabel = attempt ? SCORE_LABELS[displayScore] ?? SCORE_LABELS[0] : null;

  /* ══════════════════════ RENDER ══════════════════════ */

  if (loading) {
    return (
      <div className="app-container">
        <FloatingParticles />
        <div className="loading">
          <div className="loading-spinner" />
          <p>Loading puzzle...</p>
        </div>
      </div>
    );
  }

  if (!category && !isStandalone) {
    return (
      <div className="app-container">
        <h1 className="game-title">Sort5</h1>
        <p className="game-subtitle">Puzzle not found.</p>
      </div>
    );
  }

  return (
    <div className="app-container">
      <FloatingParticles />

      {/* ─── Confetti ─── */}
      {showConfetti && (
        <div className="confetti-container">
          {Array.from({ length: 60 }).map((_, i) => (
            <div
              key={i}
              className="confetti-piece"
              style={{
                left: `${Math.random() * 100}%`,
                animationDelay: `${Math.random() * 0.8}s`,
                animationDuration: `${1.5 + Math.random() * 1.5}s`,
                backgroundColor: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
                width: `${6 + Math.random() * 8}px`,
                height: `${6 + Math.random() * 8}px`,
                borderRadius: Math.random() > 0.5 ? '50%' : '2px',
              }}
            />
          ))}
        </div>
      )}

      {/* ─── Sparkles for perfect score ─── */}
      {attempt && attempt.score === 5 && <SparkleOverlay />}

      {/* ─── Header ─── */}
      <header className="header">
        <div className="header-top-row">
          <ThemeToggle theme={theme} onToggle={toggleTheme} />
          <h1 className="game-title">Sort5</h1>
          <button
            className="leaderboard-toggle-btn"
            onClick={() => setShowLeaderboard((v) => !v)}
            type="button"
            aria-label="Toggle rankings"
            title="Rankings"
          >
            {'\uD83C\uDFC6'}
          </button>
        </div>
        <p className="game-subtitle">Arrange the 5 options in the correct order</p>
      </header>

      {/* ─── Category ─── */}
      <div className="category-card">
        <p className="category-name">{category || 'Sample Category'}</p>
        <p className="category-direction">{direction || 'in order'}</p>
      </div>

      {/* ═══ INSTRUCTIONS (before game starts) ═══ */}
      {!hasAttempt && items.length === 5 && !gameStarted && (
        <div className="instructions-page">
          <div className="instructions-card">
            <h2 className="instructions-title">How to Play</h2>
            <div className="instructions-steps">
              <div className="instruction-step">
                <span className="step-num">1</span>
                <span className="step-text">Read the category and sorting direction</span>
              </div>
              <div className="instruction-step">
                <span className="step-num">2</span>
                <span className="step-text">Tap an option from the list to select it</span>
              </div>
              <div className="instruction-step">
                <span className="step-num">3</span>
                <span className="step-text">Tap a numbered slot (1-5) to place it</span>
              </div>
              <div className="instruction-step">
                <span className="step-num">4</span>
                <span className="step-text">Tap a filled slot to remove it back</span>
              </div>
              <div className="instruction-step">
                <span className="step-num">5</span>
                <span className="step-text">Fill all 5 slots, then lock in your answer!</span>
              </div>
            </div>
            <p className="instructions-note">{'\u23F1'} Timer starts when you begin. Faster = higher score!</p>
            <button
              className="btn btn-cta"
              onClick={() => { setGameStarted(true); startTimeRef.current = Date.now(); }}
              type="button"
            >
              START PLAYING
            </button>
          </div>
        </div>
      )}

      {/* ═══ GAME (after start) ═══ */}
      {!hasAttempt && items.length === 5 && gameStarted && (
        <div className="game-area">
          {/* Timer + Move counter row */}
          <div className="game-meta-row">
            <div className="timer-display">
              <span className="timer-icon">{'\u23F1'}</span>
              <span className="timer-value">{formatTime(elapsedMs)}</span>
            </div>
            <div className="move-counter">
              <span>
                Moves: <span className="move-count">{moveCount}</span>
              </span>
            </div>
          </div>

          <p className="instruction">Tap an option, then tap a slot to place it</p>

          {/* ── Option bank (horizontal chips) ── */}
          <div className="option-bank">
            {bankItems.map((itemIdx) => (
              <button
                key={`chip-${itemIdx}`}
                className={`option-chip${selectedChip === itemIdx ? ' chip-selected' : ''}`}
                onClick={() => handleChipTap(itemIdx)}
                disabled={submitting}
                type="button"
              >
                {items[itemIdx]}
              </button>
            ))}
            {bankItems.length === 0 && (
              <span className="bank-empty">All options placed!</span>
            )}
          </div>

          {/* ── Numbered slots ── */}
          <div className="slot-list">
            {slots.map((itemIdx, slotIdx) => (
              <button
                key={`slot-${slotIdx}`}
                className={`slot-card${itemIdx !== null ? ' slot-filled' : ' slot-empty'}${selectedChip !== null && itemIdx === null ? ' slot-ready' : ''}`}
                onClick={() => handleSlotTap(slotIdx)}
                disabled={submitting}
                type="button"
              >
                <span className="slot-num">{slotIdx + 1}</span>
                {itemIdx !== null ? (
                  <span className="slot-text">{items[itemIdx]}</span>
                ) : (
                  <span className="slot-placeholder">Drop here</span>
                )}
                {itemIdx !== null && (
                  <span className="slot-remove">{'\u2715'}</span>
                )}
              </button>
            ))}
          </div>

          <button
            className="btn btn-primary btn-submit"
            onClick={handleSubmit}
            disabled={submitting || !allSlotsFilled}
            type="button"
          >
            {submitting ? 'Submitting...' : !allSlotsFilled ? 'Place All 5 Options' : 'Lock In Answer'}
          </button>
        </div>
      )}

      {/* ═══ RESULTS (Blinkwords-style) ═══ */}
      {hasAttempt && resultData && (
        <div className="results-area">
          {/* Result badge */}
          <div className="result-badge result-badge-blue">
            <span className="result-badge-text">RUN RESULT</span>
          </div>

          {/* Stats card */}
          <div className="result-card">
            <div className="result-card-stat">
              <span className="result-card-label">ACCURACY</span>
              {(() => {
                const pct = Math.round((displayScore / 5) * 100);
                const pctColor = pct >= 100 ? '#06d6a0' : pct >= 60 ? '#ffd166' : '#ff922b';
                return <span className="result-card-value" style={{ color: pctColor }}>{pct}%</span>;
              })()}
            </div>
            <div className="result-card-divider" />
            <div className="result-card-stat">
              <span className="result-card-label">SCORE</span>
              <span className="result-card-value">{animatedScore}/{5}</span>
            </div>
            <div className="result-card-divider" />
            <div className="result-card-stat">
              <span className="result-card-label">TIME</span>
              <span className="result-card-value result-card-accent">{finalTimeMs != null ? formatTime(finalTimeMs) : '--'}</span>
            </div>
          </div>

          {/* Motivational message */}
          {scoreLabel && (
            <p className={`score-label ${scoreLabel.cls}`}>{scoreLabel.text}</p>
          )}

          {/* Emoji blocks */}
          <div className="emoji-row">
            {resultData.map((row, i) => (
              <div key={i} className={`emoji-block ${row.isCorrect ? 'correct' : 'wrong'}`}>
                <span className="emoji-num">{row.position}</span>
                <span className="emoji-icon">{row.isCorrect ? '\u2713' : '\u2717'}</span>
              </div>
            ))}
          </div>

          {/* View correct order button (hide if perfect score) */}
          {correctOrder && attempt && displayScore < 5 && (
            <button
              className="btn btn-rankings"
              onClick={() => setShowCorrectOrderModal(true)}
              type="button"
            >
              {'\uD83D\uDCCB'} VIEW CORRECT ORDER
            </button>
          )}

          {/* Share button (primary CTA) */}
          <button className="btn btn-cta" onClick={handleShare} type="button">
            {copied ? 'COPIED!' : 'SHARE RESULTS'}
          </button>

          {/* UGC toggle */}
          <button
            className="btn btn-rankings"
            onClick={() => setShowUgc(true)}
            type="button"
          >
            {'\uD83D\uDCA1'} SUBMIT A PUZZLE IDEA
          </button>
        </div>
      )}

      {/* ─── Stats (bottom) ─── */}
      <div className="stats-bar">
        <div className="stat">
          <span className="stat-value">{gamesPlayed}</span>
          <span className="stat-label">Played</span>
        </div>
        <div className="stat">
          <span className="stat-value">
            {streak.current > 0 && <span className="stat-icon">{'\uD83D\uDD25'}</span>}
            {streak.current}
          </span>
          <span className="stat-label">Streak</span>
        </div>
        <div className="stat">
          <span className="stat-value">{streak.best}</span>
          <span className="stat-label">Best</span>
        </div>
      </div>

      {/* ═══ LEADERBOARD OVERLAY ═══ */}
      {showLeaderboard && (
        <div className="lb-overlay" onClick={() => setShowLeaderboard(false)}>
          <div className="lb-modal" onClick={(e) => e.stopPropagation()}>
            <div className="lb-modal-header">
              <h2 className="lb-modal-title">{'\uD83C\uDFC6'} Rankings</h2>
              <button
                className="lb-modal-close"
                onClick={() => setShowLeaderboard(false)}
                type="button"
              >
                {'\u2715'}
              </button>
            </div>

            {/* Tabs */}
            <div className="lb-tabs">
              <button
                className={`lb-tab${lbTab === 'today' ? ' lb-tab-active' : ''}`}
                onClick={() => setLbTab('today')}
                type="button"
              >
                TODAY
              </button>
              <button
                className={`lb-tab${lbTab === 'week' ? ' lb-tab-active' : ''}`}
                onClick={() => setLbTab('week')}
                type="button"
              >
                THIS WEEK
              </button>
            </div>

            {/* Entries */}
            {(() => {
              const entries = lbTab === 'today' ? todayLb : weekLb;
              if (entries.length === 0) {
                return <p className="leaderboard-empty">No entries yet. Be the first to play!</p>;
              }
              return (
                <ol className="leaderboard-list">
                  {entries.map((entry, i) => {
                    const correctItems = Math.floor(entry.score / 10000);
                    const pct = Math.round((correctItems / 5) * 100);
                    const timeBonus = entry.score % 10000;
                    const timeTenths = 6000 - timeBonus;
                    const timeSec = timeTenths > 0 ? (timeTenths / 10).toFixed(1) : '600+';
                    return (
                      <li
                        key={entry.username}
                        className={`leaderboard-row${entry.username === username ? ' is-you' : ''}`}
                      >
                        <span className="lb-rank">{i + 1}</span>
                        <span className="lb-user">u/{entry.username}</span>
                        {lbTab === 'today' ? (
                          <span className="lb-stats">
                            <span className="lb-pct">{pct}%</span>
                            <span className="lb-time">{timeSec}s</span>
                          </span>
                        ) : (
                          <span className="lb-score">{entry.score} pts</span>
                        )}
                      </li>
                    );
                  })}
                </ol>
              );
            })()}
          </div>
        </div>
      )}

      {/* ═══ CORRECT ORDER MODAL ═══ */}
      {showCorrectOrderModal && correctOrder && (
        <div className="lb-overlay" onClick={() => setShowCorrectOrderModal(false)}>
          <div className="ugc-modal" onClick={(e) => e.stopPropagation()}>
            <div className="lb-modal-header">
              <h2 className="lb-modal-title">{'\uD83D\uDCCB'} Order Comparison</h2>
              <button
                className="lb-modal-close"
                onClick={() => setShowCorrectOrderModal(false)}
                type="button"
              >
                {'\u2715'}
              </button>
            </div>

            {/* Column headers */}
            <div className="order-compare-header">
              <span className="order-compare-col">#</span>
              <span className="order-compare-col order-col-correct">Correct</span>
              <span className="order-compare-col order-col-yours">Yours</span>
              <span className="order-compare-col order-col-status">{''}</span>
            </div>

            <ol className="correct-order-list">
              {correctOrder.map((item, i) => {
                const playerItem = attempt ? items[attempt.order[i]] : '';
                const isCorrect = playerItem === item;
                return (
                  <li key={i} className={`correct-order-item ${isCorrect ? 'correct' : 'wrong'}`}>
                    <span className="correct-order-num">{i + 1}</span>
                    <span className="correct-order-text">{item}</span>
                    <span className={`order-yours-text${isCorrect ? '' : ' order-yours-wrong'}`}>{playerItem}</span>
                    {isCorrect
                      ? <span className="correct-order-icon correct">{'\u2713'}</span>
                      : <span className="correct-order-icon wrong">{'\u2717'}</span>
                    }
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      )}

      {/* ═══ CREATE PUZZLE MODAL ═══ */}
      {showUgc && (
        <div className="lb-overlay" onClick={() => setShowUgc(false)}>
          <div className="ugc-modal" onClick={(e) => e.stopPropagation()}>
            <div className="lb-modal-header">
              <h2 className="lb-modal-title">{'\u270F\uFE0F'} Create Your Puzzle</h2>
              <button
                className="lb-modal-close"
                onClick={() => setShowUgc(false)}
                type="button"
              >
                {'\u2715'}
              </button>
            </div>
            <p className="ugc-card-desc">Submit an idea and it may become a daily challenge!</p>

            <div className="ugc-field">
              <label className="ugc-field-label">Category</label>
              <input
                className="ugc-field-input"
                value={ugcCategory}
                onChange={(e) => setUgcCategory(e.target.value)}
                placeholder='e.g. "Tallest mountains"'
                maxLength={80}
              />
            </div>

            <div className="ugc-field">
              <label className="ugc-field-label">Direction</label>
              <input
                className="ugc-field-input"
                value={ugcDirection}
                onChange={(e) => setUgcDirection(e.target.value)}
                placeholder='e.g. "tallest to shortest"'
                maxLength={60}
              />
            </div>

            <div className="ugc-items-grid">
              {ugcItems.map((val, i) => (
                <div key={i} className="ugc-item-field">
                  <span className="ugc-item-num">{i + 1}</span>
                  <input
                    className="ugc-field-input"
                    value={val}
                    onChange={(e) => {
                      const next = [...ugcItems];
                      next[i] = e.target.value;
                      setUgcItems(next);
                    }}
                    placeholder={i === 0 ? 'First (correct order)' : i === 4 ? 'Last' : `Item ${i + 1}`}
                    maxLength={60}
                  />
                </div>
              ))}
            </div>

            <button
              className="btn btn-cta"
              onClick={handleUgcSubmit}
              disabled={ugcSubmitting}
              type="button"
              style={{ marginTop: '8px' }}
            >
              {ugcSubmitting ? 'SUBMITTING...' : 'SUBMIT PUZZLE'}
            </button>
          </div>
        </div>
      )}

      {/* Feedback toast */}
      {feedback && (
        <div className={`feedback ${feedback.type}`}>{feedback.msg}</div>
      )}
    </div>
  );
}
