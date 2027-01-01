# copilot-deliver-guide

Bilingual (English / Simplified Chinese) tutorial site for [copilot-deliver](https://github.com/Torres7707/copilot-deliver), built with Astro and deployed to GitHub Pages.

## Live site

- English: https://torres7707.github.io/copilot-deliver-guide/en/01-what-is-copilot-deliver/
- 简体中文: https://torres7707.github.io/copilot-deliver-guide/zh/01-what-is-copilot-deliver/

The site is served under the `/copilot-deliver-guide` base path configured in `astro.config.mjs`.

## Local development

Requires Node.js 22 and npm.

```sh
npm ci
npm run dev
npm run build
npm run check
```

- `npm run dev` — start the local dev server
- `npm run build` — build the static site into `dist/`
- `npm run check` — run Astro type and content checks

## Deployment

Pushing to `main` triggers the GitHub Actions workflow in `.github/workflows/deploy.yml`, which builds the site and deploys `dist/` to GitHub Pages using the official GitHub Pages artifact flow. Pull requests run the CI workflow in `.github/workflows/ci.yml` (install, check, build) and never deploy.

## License

MIT — see [LICENSE](./LICENSE).
