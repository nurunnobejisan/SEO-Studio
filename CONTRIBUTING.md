# Contributing to SEO Studio

We welcome contributions! By participating in this project you agree to follow our
[Code of Conduct](CODE_OF_CONDUCT.md).

## How to Contribute

1. **Fork the repository** and clone your fork locally.
2. **Create a feature branch**:
   ```bash
   git checkout -b feature/your-feature-name
   ```
3. **Make your changes**. Keep the code style consistent – we run `npm run lint`
   as part of CI.
4. **Write tests** for new functionality (Vitest for TypeScript, Pytest for Python).
5. **Run the full test suite** locally:
   ```bash
   npm run typecheck && npm run lint && npm test
   npm run lint:seo && npm run test:seo && npm run test:ts
   pytest tests/python -q
   ```
6. **Commit with a clear message** and push to your fork.
7. **Open a Pull Request** targeting the `main` branch of the upstream repo.
   - Include a brief description of the change.
   - Reference any related issue (e.g., `Closes #12`).
   - Use a conventional-commit title (`feat:`, `fix:`, `docs:`, `test:`, `ci:`).
   - Fill in the pull request template and tick its verification checklist.

## Adding documentation

Link docs with repository-relative paths (for example, `docs/GEMINI.md`) or
root-absolute app routes (for example, `/daily-session`). `pytest tests/python -q`
includes a link-health check so a stale link fails CI.

## Review Process

- CI will automatically run linting, tests, and the build.
- A maintainer will review the PR, request changes if needed, and merge it once all checks pass.

## Development Scripts

- `npm run dev` – Starts the Next.js dev server (`next dev`).
- `npm run build` – Production build of the Next.js app (`next build`).
- `npm run build:extension` / `npm run extension:build` – Builds the Chrome extension.
- `npm run lint` – Runs ESLint via `next lint`.
- `npm run typecheck` – Runs `tsc --noEmit`.
- `npm test` – Runs the Vitest suite.
- `npm run lint:seo` – Runs the 10-gate SEO integrity linter.
- `npm run test:seo` / `npm run test:ts` – Runs the `node:test` integration suites.
- `pytest tests/python -q` – Runs Python unit tests.

## Guidelines for Adding or Improving Audit Checks

1. **Be explicit about `basis`:**
   - Use `"rules-based"` only when a check verifies an objective standard (HTML spec, HTTP status, UTF-8 / NFC encoding, valid JSON-LD syntax, `hreflang` format).
   - Use `"interpretive"` when a check offers heuristic guidance (e.g., readability, summary clarity for AI extraction).
2. **Provide an actionable `howToFix`:** Every failing or warning check must tell the user how to resolve it with a concrete code or HTML example.
3. **Handle edge cases gracefully:** Never throw uncaught exceptions on malformed HTML, empty tags, or missing attributes.
4. **Never commit private site data:** All test fixtures must use synthetic HTML or `example.com`.
5. **Keep dependencies lean:** Prefer standard Web / Node APIs (`Intl.Segmenter`, `URL`, `fetch`, `String.prototype.normalize`) so the core engine runs identically in the Web App and the Chrome Extension.

## Pull Request Checklist

- [ ] Added or updated unit tests in `tests/`
- [ ] `npm run typecheck` and `npm run lint` pass locally
- [ ] `npm test` passes locally
- [ ] Updated `README.md` if user-facing checks or CLI/UI steps changed
- [ ] Updated `CHANGELOG.md` under `[Unreleased]`
- [ ] No API keys, credentials, client URLs, or analytics data committed

## Code Style

- Use **Tailwind** utility classes for styling.
- Follow the **semantic‑HTML5** guidelines in [docs/GEMINI.md](docs/GEMINI.md).
- Keep TypeScript types strict; avoid `any` where possible.

Happy hacking! 🎉
