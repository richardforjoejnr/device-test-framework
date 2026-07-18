# Local API tests

Tests are split by the local-api version they apply to.

| Folder | When to use | Constraint to apply |
| --- | --- | --- |
| `any/` | Tests that work on every local-api version | none — no `describe.runIf` needed |
| `v1/`  | Behaviour specific to local-api **1.x** (e.g. v1 startup sequence, v1-only endpoints) | `matchesVersion({ localApi: '>=1.0.0 <2.0.0' })` |
| `v2/`  | Behaviour specific to local-api **2.x and above** | `matchesVersion({ localApi: '>=2.0.0' })` |

**Convention:** every `describe` in `v1/` and `v2/` must guard with `describe.runIf(matchesVersion({...}))`. Otherwise the test runs on the wrong version and gives a misleading failure.

See `../../../docs/version-conditions.md` for the full guide.
