<div align="center">
  <img src="public/kanji-study-logo.png" width="96" height="96" alt="JLPT Atlas logo">
  <h1>JLPT Atlas</h1>
  <p>A multilingual web app for learning JLPT kanji, from N5 to N1.</p>
  <p>
    <a href="https://github.com/mdaninas/kanji-atlas/actions/workflows/ci.yml"><img src="https://github.com/mdaninas/kanji-atlas/actions/workflows/ci.yml/badge.svg?branch=master" alt="CI status"></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-1F3558" alt="MIT license"></a>
  </p>
  <p>
    <a href="https://kanji-atlas.nasution.online"><strong>Live app</strong></a> ·
    <a href="#features">Features</a> ·
    <a href="#getting-started">Getting started</a> ·
    <a href="#configuration">Configuration</a> ·
    <a href="#license">License</a>
  </p>
</div>

![JLPT Atlas home page with a painting of Mount Fuji, a torii gate and paper lanterns](docs/preview-light.webp)

JLPT Atlas combines a kanji reference, flashcards, and reading practice. Learners choose up to 10 kanji, study the vocabulary, and test their readings in Japanese sentences written by Claude.

## Features

| Feature | Details |
| --- | --- |
| **Kanji collection** | 2,211 kanji with readings, stroke order, components, and audio |
| **Vocabulary** | 7,297 entries, each translated into five languages |
| **Flashcards** | Spaced repetition with review intervals of up to 30 days |
| **Quizzes** | Up to 10 questions on readings, kanji spelling, missing words, or similar meanings, matched to the JLPT level |
| **Learning from mistakes** | New questions for the words you missed, and an explanation of why an answer was wrong |
| **Stories** | A short text with questions, written from the kanji in the deck |
| **Progress tracking** | Accuracy and daily streaks, stored in the browser with JSON export and import |
| **Languages** | English, Indonesian, Simplified Chinese, Tagalog, and Vietnamese |

## How it works

The browser app is built with React and Vite. It reads the kanji and vocabulary from static files and keeps all progress in the browser, so everything except the Claude features works without an account or a server.

Quizzes, stories, and answer explanations go through a small Hono API. The API checks each word against the study data, applies the daily limits in Upstash Redis, asks Claude for structured output, and validates the result before it reaches the learner. Vercel hosts both parts, and a Docker image runs them together.

| Folder | Contents |
| --- | --- |
| `src/` | React app: components, hooks, and translations |
| `server/` | Hono API: prompts, validation, and rate limits |
| `api/` | Vercel entry point for the API |
| `Data/` | Kanji and vocabulary in each language |
| `scripts/` | Data tools and the quiz quality check |

## Getting started

Requires Node.js 22.22.2 or later in the 22.x series, or 24.15 or later.

```bash
git clone https://github.com/mdaninas/kanji-atlas.git
cd kanji-atlas
npm ci
npm run dev
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173). To enable quizzes, copy `.env.example` to `.env`, set `ANTHROPIC_API_KEY`, and run `npm run api` in a second terminal.

To run the full app with Docker instead, build the image and open [http://127.0.0.1:8787](http://127.0.0.1:8787).

```bash
docker build -t jlpt-atlas .
docker run --rm --init -p 127.0.0.1:8787:8787 -e ANTHROPIC_API_KEY jlpt-atlas
```

## Configuration

Only the features that use Claude need configuration. See [`.env.example`](.env.example) for the other options.

| Variable | Purpose |
| --- | --- |
| `ANTHROPIC_API_KEY` | Required for quizzes, explanations, and stories |
| `ANTHROPIC_MODEL` | Default Claude model |
| `ALLOWED_MODELS` | Claude models that learners can choose, separated by commas |
| `UPSTASH_REDIS_REST_URL` | Redis URL for rate limiting, required on Vercel |
| `UPSTASH_REDIS_REST_TOKEN` | Redis token for rate limiting, required on Vercel |
| `QUIZ_DAILY_LIMIT` | Daily quizzes and stories for all visitors together, `100` by default |
| `QUIZ_DAILY_LIMIT_PER_PERSON` | Daily quizzes and stories for one visitor, counted by IP address, `20` by default |
| `EXPLAIN_DAILY_LIMIT` | Daily answer explanations for all visitors together, `200` by default |
| `EXPLAIN_DAILY_LIMIT_PER_PERSON` | Daily answer explanations for one visitor, `40` by default |

## Development

| Command | Purpose |
| --- | --- |
| `npm test` | Run the test suite |
| `npm run lint` | Check the code with ESLint |
| `npm run data:validate` | Validate the study data |
| `npm run eval:quiz` | Show the plan for a quiz quality check; add `-- --yes` to run it, which costs API credit |
| `npm run build` | Build for production |

## License

Developed by [Muhammad Dani Nasution](https://www.linkedin.com/in/muhammad-dani-nasution) and released under the [MIT License](LICENSE).

Study data from KANJIDIC2, [KanjiVG](https://kanjivg.tagaini.net), and [JMdict](https://www.edrdg.org/edrdg/licence.html) (© EDRDG) is licensed under CC BY-SA. See the notices for [Chinese](public/chinese-data-notice.txt) and [Tagalog and Vietnamese](public/tagalog-vietnamese-data-notice.txt).
