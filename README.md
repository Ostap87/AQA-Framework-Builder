# AQA-Framework-Builder
Step-by-step wizard that builds a production-ready test automation framework: pick your goals, tools and patterns, then download a working Maven project with expert-curated, compatibility-checked libraries.

## Web app

The wizard runs in the browser. You choose the options step by step, fill in the project details and
download the generated Maven project as a ZIP file.

Requirements: Node.js `^22.18.0` or `>=24.3.0`.

```sh
npm install
npm run app:dev       # development server with live reload
npm run app:build     # production build into packages/app/dist
npm run app:preview   # serves the production build locally
```

What the app offers:

- **Step-by-step choices.** Each option shows its badges and a short summary; an unavailable option
  explains why and links to the step that fixes it.
- **Build.** The button stays disabled while the selection has problems; each problem is listed with a
  link to its step. The ZIP is byte-identical to the one the CLI produces for the same selection
  (`npm run fb -- generate --selection <file> --out <dir> --zip`).
- **Saved progress.** Your progress is kept in the browser's local storage.
- **Export, import and share.** Export the selection as JSON, import it again later, or copy a link
  that contains the selection. The exported file can be passed to the CLI as is (`--selection`). Both
  the app and the CLI also read a bare selection and a generated project's `framework-builder.json`.
- **Languages.** English and Ukrainian; the generated project is always in English.

### Privacy

The app runs entirely in your browser; nothing you enter leaves it; no trackers. It has no analytics,
loads no external fonts or scripts, and sends no requests to other servers. Downloads are created in the
browser. An automated end-to-end check verifies that every request goes to the site that serves the app.

### Checks

```sh
npm test            # unit tests
npm run typecheck
npm run app:e2e     # end-to-end, accessibility (axe, WCAG 2.2 AA) and privacy checks in a browser
```

`npm run app:e2e` uses Playwright. On a machine without Playwright's browsers, run it against an
installed browser channel instead, for example Microsoft Edge: set `PW_CHANNEL=msedge`
(PowerShell: `$env:PW_CHANNEL='msedge'; npm run app:e2e`).

### Publishing to GitHub Pages

The `pages` workflow builds the app and deploys it to GitHub Pages on every push to `main` (it can also
be started by hand). One-time step for the repository owner: **Settings → Pages → Source: GitHub
Actions**. Until then the workflow cannot publish the site; the other workflows are not affected.
