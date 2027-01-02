# Development flow

Kind: library. [`dev-flow.toml`](../dev-flow.toml) names the kind and the pinned checker; the path is the model in
[architecture/dev-flow](architecture/dev-flow/atlas.yaml). Change them together with the hooks, recipes or workflows
they describe.

| Tier | When | What runs |
| --- | --- | --- |
| T0 | commit | the prek hooks |
| T1 | push | none |
| T2 | landing | `just q-check` on the branch merged with `origin/main`; `check.yml` on a pull request |
| T3 | main | `check.yml` again; `pages.yml` publishes `docs/site/` |
| T4 | nightly | none |
| Release | a version tag | `just release <version>` tags locally; a pushed tag runs `release.yml`, which takes the notes from `CHANGELOG.md` |

Outside the tiers, `spike-sqlite.yml` runs the logic tests of `spikes/sqlite-in-nextcloud`, and its extension against a
throwaway Nextcloud, on a pull request that touches them; it is not a required check.
