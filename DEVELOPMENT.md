# Development Workflow

## Branch Strategy

- `main` is production-ready; client sites installed from `#main` receive updates on rebuild.
- Develop on feature/fix branches, run the full suite, and open a pull request against `main`.
- Keep breaking changes in a major-version branch with a compatibility layer or migration notes.

## Local Checks

```bash
npm ci
npm test
npm run typecheck
npm run build
```

Tests use Node's built-in test runner. Fixture build tests execute `astro build` against the fixtures in `tests/fixtures/`, and property tests exercise schema, template, spintax, footer/location selection, static suburbs, and content validation invariants.

## Suburb Data

Location features read static `src/data/suburbs.json` when `POSTGIS_HOST` is unset/localhost or `USE_STATIC_SUBURBS=true`; otherwise they use the PostGIS module in `src/utils/locations.ts`. The static module preserves population fields (`population`, `populationDensity`, `households`, `medianAge`) and caches the loaded file for the process lifetime.

## Version Management

Bump the patch/minor/major version in `package.json` for releases using semantic versioning. Client sites may pin a Git reference, commit, branch, or tag; keep `package-lock.json` in sync when dependencies change.

## Testing Strategy

- Component source checks guard schema ownership and render-only widgets.
- Fixture builds verify rendered HTML, JSON-LD, contact compatibility, hours, footer locations, and static footprint.
- Property tests compare optimized selection against a reference implementation and cover prior bug fixes.

## Troubleshooting

If a client site does not pick up updates, clear its lockfile/node_modules cache and reinstall. Pin a commit or tag with `github:mcoster/astro-local-package#<ref>` when stability matters.

For workflow questions, open an issue in the repository.
