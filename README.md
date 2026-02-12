# Sort5

A daily sorting puzzle game for Reddit built with [Devvit](https://developers.reddit.com/docs/). Players arrange 5 items in the correct order — by date, size, popularity, distance, or any other criteria. One attempt per day, time-based scoring, streaks, rankings, and community-submitted puzzles.

## How It Works

1. **A new puzzle appears daily** — either auto-generated from a bank of 19 real-world topic categories or created by moderators.
2. **Players** open the post and see 5 items shuffled randomly (deterministic per user).
3. **Tap an option** from the bank, then **tap a numbered slot** to place it. Tap a filled slot to remove it.
4. **Lock In Answer** submits when all 5 slots are filled. Score = correct positions (0–5), combined with time taken for composite ranking.
5. **Results** show accuracy percentage, score, time, and a color-coded comparison of your order vs. the correct order.
6. **Share** your results as a copyable Wordle-style text block.
7. **Rankings** track today's best scores and this week's cumulative leaders.
8. **User contributions**: After playing, submit a puzzle idea. Moderators review and publish via the mod queue.

## How to Play

1. Open a Sort5 post in a subreddit where the app is installed
2. Tap **PLAY** on the post banner to launch the game
3. Read the **instructions page**, then tap **START PLAYING**
4. Read the category and direction (e.g. "Countries by population — most to fewest")
5. Tap an option chip to select it, then tap a numbered slot to place it
6. Tap a filled slot to remove an item back to the bank
7. Once all 5 slots are filled, tap **Lock In Answer**
8. View your results, accuracy, and rankings

## Features

- **Daily mechanic**: One attempt per post — no retries, every decision counts
- **Time-based scoring**: Composite score from correctness (0–5) and speed. Faster solves rank higher at equal accuracy
- **Tap-to-place interaction**: Select from a horizontal option bank, place into numbered slots — intuitive and mobile-friendly
- **19 real-world puzzle categories**: Countries, mountains, rivers, planets, movies, tech companies, historical events, cities, animals, buildings, languages, oceans, deserts, social media, and more — randomly sampled each time for variety
- **Deterministic shuffle**: Each player sees a unique random order, consistent on reload
- **Streaks**: Track consecutive days played
- **Rankings**: Today's leaderboard (accuracy % + time) and this week's cumulative scores — displayed in both the post banner and game screen
- **Shareable results**: Copy a Wordle-style result block with emoji indicators
- **Order comparison modal**: After playing, view correct order vs. your order side-by-side
- **User-generated content**: Players submit puzzle ideas; moderators approve and publish as new posts
- **Auto daily posting**: Scheduled cron job posts a fresh puzzle each day (50% chance of world-topic puzzle, 50% from curated bank)
- **Dark/light theme**: Automatic detection with manual toggle
- **Responsive design**: Mobile-first with full desktop support
- **Post banner**: Rich Devvit Blocks UI showing puzzle info, community stats, player stats (Played, Streak, Best), and rankings

## Architecture

```
┌─────────────────────────────────────────────────────────┐
│                    Reddit Post                          │
│  ┌───────────────────────────────────────────────────┐  │
│  │  Post Banner (Devvit Blocks UI)                   │  │
│  │  - Puzzle title, date, challenge number           │  │
│  │  - Community stats (avg time, total runs)         │  │
│  │  - Player stats (Played, Streak, Best)            │  │
│  │  - Rankings view (Today / This Week tabs)         │  │
│  │  - PLAY button → launches webview                 │  │
│  └───────────────────────────────────────────────────┘  │
│                         │                               │
│                    [postMessage]                         │
│                         ▼                               │
│  ┌───────────────────────────────────────────────────┐  │
│  │  Game Webview (React + Vite)                      │  │
│  │  - Instructions → Game play → Results             │  │
│  │  - Tap-to-place: option bank + numbered slots     │  │
│  │  - Timer, move counter, score animation           │  │
│  │  - Rankings modal, UGC submission modal           │  │
│  │  - Order comparison modal                         │  │
│  │  - Dark/light theme with auto-detection           │  │
│  └───────────────────────────────────────────────────┘  │
│                         │                               │
│                    [postMessage]                         │
│                         ▼                               │
│  ┌───────────────────────────────────────────────────┐  │
│  │  Devvit Backend (src/index.tsx)                   │  │
│  │  - Redis: puzzles, attempts, scores, streaks,     │  │
│  │    leaderboards, UGC submissions                  │  │
│  │  - Scheduler: daily auto-posting (cron)           │  │
│  │  - Seeded shuffle for deterministic ordering      │  │
│  │  - Composite scoring (correctness × 10000 +      │  │
│  │    time bonus)                                    │  │
│  └───────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────┘
```

## Tech Stack

- **Devvit** — Reddit's Developer Platform (custom posts, Redis, scheduler, Reddit API)
- **React 18** — Webview frontend (game UI, animations, modals)
- **Vite** — Build tooling for the webview
- **TypeScript** — End-to-end type safety
- **Redis** — Puzzle storage, attempts, scores, streaks, leaderboards, UGC submissions

## Project Structure

```
├── src/
│   ├── index.tsx          # Devvit backend: scheduler, message handlers,
│   │                      #   Redis logic, Blocks UI (post banner),
│   │                      #   puzzle bank, world-topic generators,
│   │                      #   moderator menu items, UGC review
│   └── shared.ts          # Shared TypeScript types (backend)
├── game/
│   ├── App.tsx            # React UI: instructions, game board (slot-based),
│   │                      #   results, rankings, UGC form, order comparison
│   ├── useDevvit.ts       # React hook for Devvit ↔ webview communication
│   ├── shared.ts          # Shared TypeScript types (frontend)
│   ├── index.css          # Mobile-first CSS with dark/light themes,
│   │                      #   animations, responsive breakpoints
│   ├── index.html         # HTML entry for webview
│   ├── main.tsx           # React root with theme detection
│   └── tsconfig.json      # TypeScript config for React/webview
├── webroot/               # Built webview output (generated by Vite)
├── main.ts                # Devvit entry point
├── devvit.yaml            # Devvit app config (name, version)
├── package.json           # Dependencies & scripts
├── vite.config.ts         # Vite build config
├── tsconfig.json          # TypeScript config for Devvit/backend
├── Dockerfile             # Docker config for local testing
└── docker-compose.yml     # Docker Compose for local dev
```

## Redis Data Model

| Key Pattern | Type | Description |
|---|---|---|
| `post:{id}:puzzle` | String (JSON) | Puzzle data (category, direction, 5 items) |
| `post:{id}:attempt:{userId}` | String (JSON) | Player's attempt (order, score, time, composite) |
| `post:{id}:subredditId` | String | Subreddit ID for the post |
| `post:{id}:puzzleNumber` | String | Sequential puzzle number |
| `post:{id}:createdAt` | String | Timestamp of post creation |
| `sub:{id}:puzzleCount` | String | Total puzzles created in subreddit |
| `sub:{id}:lb` | Sorted Set | All-time leaderboard (cumulative scores) |
| `sub:{id}:lb:today:{date}` | Sorted Set | Today's leaderboard (composite scores) |
| `sub:{id}:lb:week:{weekId}` | Sorted Set | This week's leaderboard |
| `sub:{id}:streak:{userId}` | String (JSON) | User streak data (current, best, lastPlayed) |
| `sub:{id}:ugc` | List | User-submitted puzzle ideas (pending review) |
| `sub:{id}:attemptCount:{postId}` | String | Number of attempts on a post |
| `sub:{id}:totalTime:{postId}` | String | Sum of all attempt times on a post |
| `sub:{id}:lastRandomIdx` | String | Last random puzzle bank index (avoid repeats) |

## Deploy & Test on Reddit

### Prerequisites

- Node.js 18+
- Reddit account
- Devvit CLI: `npm install -g devvit`

### Steps

1. **Login to Devvit**
   ```bash
   devvit login
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Build the webview and upload**
   ```bash
   npm run build:game && devvit upload
   ```

4. **Create a test subreddit** (or use an existing one with < 200 members)

5. **Install the app** in your subreddit:
   ```bash
   devvit install <your-subreddit> sort5-puzzle@latest
   ```

6. **Create a puzzle**: In your subreddit, open the mod menu (three dots):
   - **Create Sort5 puzzle** — manual entry (category, direction, 5 items)
   - **Create Trending Puzzle (world topics)** — auto-generated from real-world data
   - **Create from Template** — pick from the curated puzzle bank
   - **Create Random Puzzle** — random pick from the bank

7. **Play!** Open the created post and tap **PLAY**.

### Local Development

```bash
npm run dev          # Devvit local dev server
npm run dev:game     # Vite watch mode for webview
```

### Docker (standalone testing)

```bash
docker-compose up --build
# Opens at http://localhost:3000 in demo mode
```

## Hackathon Submission

- **App listing**: [developers.reddit.com/apps/sort5-puzzle](https://developers.reddit.com/apps/sort5-puzzle)
- **Category**: The Best Daily Game
- **Sub-categories targeted**:
  - **Best Mobile Game Play** — tap-to-place UX, responsive design, large touch targets
  - **Best Use of User Contributions** — community puzzle submissions with moderator review pipeline
- **Demo subreddit**: [r/sort5test](https://www.reddit.com/r/sort5test)
