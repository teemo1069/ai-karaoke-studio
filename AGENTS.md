# AI Karaoke Studio

## Product rules

- The production site is `https://teemo1069.github.io/ai-karaoke-studio/` from the `main` branch.
- GitHub Pages must contain the complete static app. Never redirect it to `chatgpt.site`.
- Audio stays on the user's device. Do not add uploads, client-side API keys, tokens, or secrets.
- The microphone must remain optional, off by default, and independently controlled.
- Real-time key shifting must preserve tempo and must not transpose the microphone input.
- Do not describe model download, worker startup, or DSP fallback as successful AI stem separation.

## Required verification

Before handing off a change, run:

```bash
npm run lint
npm run test:unit
npm run test:pages
npm test
npm audit --audit-level=high
```

Update tests whenever the audio graph or deployment output changes. Confirm the deployed GitHub Pages URL does not redirect and serves the current build.

## Deployment

- GitHub Actions publishes `dist-pages` to GitHub Pages.
- Keep `.openai/hosting.json` for the secondary Sites preview, but never use that preview as the production URL.
