# 0016: Angular for the UI

Status: accepted, 2026-11-28

## Context

The UI has three screens: an approval queue with previews, an account's memory with sources and history, and results with the holdout. One operator uses it, locally. The rest of the system is TypeScript on Node.

## Options

1. **Angular**, built to static files and served by the API process.
2. **Next.js.** Server rendering, and the React-first UI helpers of the AI SDK.
3. **A React single-page app** (Vite) served the same way as option 1.

## Decision

Angular. It is the author's speciality: the fastest route to a UI held to a high standard, by the person who will maintain it. The build is static, so the API process serves it and the system still starts with one command. The app is zoneless and uses signals.

## Consequences

- No server rendering. Nothing here needs it: the UI is local and behind no search engine.
- The AI SDK's UI hooks are React-first. A streaming chat screen would have to be written by hand against the HTTP stream.
- Fewer reviewers of AI projects read Angular than React. The UI is a thin client; the logic under review lives in the server.

## How we would know we were wrong

We would move to Next.js if:

- public or shareable pages need server rendering;
- a streaming conversational screen becomes central, and writing it without the AI SDK's React hooks costs more than a rewrite of three screens.
