# Testing

Use the smallest test suite that covers the changes. Run the full suite before major milestones or integration.

| Level | Command |
| --- | --- |
| Unit | `npm run test:unit` |
| Quick | `npm run test:e2e:quick` |
| Targeted | `npm run test:e2e -- --only sequence,export` |
| Full | `npm run test:e2e` |
| Drawing quality | `node tests/e2e/baseline.mjs` (after `npm run build`) |

## E2E options

- `--only a,b` — Run selected sections or tags.
- `--skip a` — Exclude sections.
- `--list` — List available sections and tags.

When rebuilding is unnecessary, run `node tests/e2e/smoke.mjs --only name` directly.

## Test guidelines

- Keep sections independent, with isolated settings and project files.
- Add tests to the relevant feature section.
- Place shared helpers under Helpers.
- Prefer condition-based waits over fixed delays.
- Preserve cross-feature integration coverage.

## Window modes

E2E tests use offscreen Electron windows by default.

- `SHOW_WINDOWS=1` — Show test windows.
- `AEKUMI_HIDE_WINDOW=1` — Use hidden windows.

Run only one E2E suite at a time to avoid keyboard focus conflicts.
