# 0016: Angular for the UI

Status: accepted, 2026-11-28. Amended 2026-11-30: one argument was wrong, the decision stands (see Sources).

## Context

The UI has four screens: an approval queue with previews, the accounts and one account's memory with sources and history, results with the holdout, and the eval figures. (Three when this was written.) One operator uses it, locally. The rest of the system is TypeScript on Node.

## Options

1. **Angular**, built to static files and served by the API process.
2. **Next.js.** Server rendering, and the UI helpers of the AI SDK, which this record first believed to be React-only.
3. **A React single-page app** (Vite) served the same way as option 1.

## Decision

Angular. It is the author's speciality: the fastest route to a UI held to a high standard, by the person who will maintain it. The build is static, so the API process serves it and the system still starts with one command. The app is zoneless and uses signals.

## Consequences

- No server rendering. Nothing here needs it: the UI is local and behind no search engine.
- ~~The AI SDK's UI hooks are React-first. A streaming chat screen would have to be written by hand against the HTTP stream.~~ Wrong when written: AI SDK UI supports Angular (see Sources). A streaming chat screen would use `@ai-sdk/angular`. The one feature of AI SDK UI that is React-only today is MCP Apps.
- Fewer reviewers of AI projects read Angular than React. The UI is a thin client; the logic under review lives in the server.

## How we would know we were wrong

We would move to Next.js if:

- public or shareable pages need server rendering;
- a screen needs something AI SDK UI only offers for React (today: MCP Apps), and doing without it costs more than rewriting four screens.

## Sources

Read on 2026-11-30.

- **AI SDK UI and Angular.** "AI SDK UI supports the following frameworks: React, Svelte, Vue.js, Angular, and SolidJS." Its table lists chat, completion and structured object for `@ai-sdk/angular`, and MCP Apps for React only. ([AI SDK UI, overview](https://ai-sdk.dev/docs/ai-sdk-ui/overview)). The first version of this record said the UI hooks were React-first and counted that against Angular. That was written from memory and was not checked; it is corrected above. It removes one reason to prefer Next.js and changes nothing else.
- **Zoneless.** "Zoneless is the default in Angular v21+ so you do not need to do anything to enable it." ([Angular, zoneless](https://angular.dev/guide/zoneless)). The app is on Angular 22 (`web/package.json`).
- **Signals.** "A signal is a wrapper around a value that notifies interested consumers when that value changes." ([Angular, signals](https://angular.dev/guide/signals))
- **"The author's speciality", and "fewer reviewers of AI projects read Angular than React":** no external source. The first is a fact about the author. The second is an impression and is not measured anywhere.