# CI patterns for shared lab devices

Patterns for when several pipelines, often in different repositories, deploy to and test the same lab devices. These are designs to adapt rather than code in this repo, since they depend on your device management and GitHub setup.

## A lock per device, across repositories

GitHub's `concurrency` groups only work **within one repository**. When service repos A and B both call a reusable "deploy, test, restore" workflow on the same device, their jobs interleave: A deploys, B deploys over it, A's tests run against B's build.

What works is a lock held **outside GitHub**, for the whole deploy → test → restore sequence:

- **Store it with the device**, e.g. as a tag or attribute in your device-management service, or as a file on the device. Its value is `{ owner: "<repo>#<run id>", url, acquiredAt }`.
- **Write it with compare-and-swap.** Use ETag/If-Match on the API, or `mkdir`/`flock` on the device. When two runs try at once, one wins and the other reads the lock again and waits.
- **Wait on a GitHub-hosted runner, never on the device's own runner.** The run holding the lock needs that runner for its tests and restore.
- **Expire stale locks** after a maximum run time, and log a link to the run you're waiting on, so people can see why their run is queued.
- **Release in an `if: always()` job** that only removes the lock when it is still yours.

## Let a service PR choose the tests' branch

When a service change needs a test change, a service PR should be able to run the tests from a matching branch of the test repo. Resolve the test ref once per run, so every job uses the same commit:

1. An explicit `tests_ref` input
2. A directive in the PR description, e.g. a fenced block:
   ````
   ```e2e-versions
   device-tests: my-feature-branch
   ```
   ````
3. A test-repo branch with the same name as the service branch
4. `main`

A branch that has already been merged resolves to `main`. Write the chosen SHA and the reason to the step summary. Keep the resolver a small script with unit tests (`node --test`), since every pipeline depends on it.

## Pick the device by label, keep the list in the repo

Keep a JSON file of lab devices (name → runner label, release, config) in the test repo. A workflow input picks one, so "which device does this run on" is reviewed like code, not hidden in workflow defaults.

## Off-device checks stay off the device

Lint, typecheck, unit tests, mutation tests and workflow lint run on GitHub-hosted runners (`checks.yml`). Device runners are scarce, so they only run what needs hardware.
