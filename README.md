# GeekyKey shared packages

GeekyKey and event repositories check out this repository at `packages/`.
Both services import TypeScript through pnpm workspaces. Each consumer records
one Git commit for both packages. Neither package needs an npm release.

- `@geekshacking/handoff` defines station requests and replies. Its tests compare
  the JSON Schema files with the Zod schemas.
- `@geekshacking/login-link` signs and verifies browser login links and checks local paths.

See section 11 of the [API agreement](https://github.com/GeeksHacking/geekykey/blob/main/apps/API-AGREEMENT.md).
Use Node 24 and pnpm 12.10.0 in a standalone clone.

```sh
pnpm install --frozen-lockfile
pnpm check
```

After changing a schema, run `pnpm --filter @geekshacking/handoff json-schema`
and commit the generated files. Check both services against the previous peer.
For a breaking wire change, deploy readers that accept both formats first.
Switch writers one event at a time. Roll back writers first and keep readers
compatible until outstanding retries drain.

## Draft collection messages (BAC-232)

These [section 11.15 proposals](https://github.com/GeeksHacking/geekykey/blob/c6a7c4f53d345ed903031a69801b9ad5b56b8ad9/apps/API-AGREEMENT.md#1115-live-collections-and-event-memories-bac-231-draft)
remain disabled pending policy review. Keep using `tapsRequest` with existing peers.
Only when both peers opt in may a writer use `memoryTapsRequest` and attach an
`evidence_ref` to a verified tap. Parsing cannot prove ownership or eligibility.

See [the JSON fixtures](handoff/fixtures) for activation, its receipt, a later
award and their release. Parse with `memoryGrantRequest` and check replies with
`memoryGrantReceiptMatching(request)`. After authentication and scope checks,
look up the environment, event and operation ID. For an existing operation,
compare the bound account privately and use `sameMemoryGrant` on parsed requests.
Return the stored receipt on a match or `operation_conflict` on a change.

For a new operation, check evidence binding and eligibility in the service.
Use `releaseManifest` to check unique IDs and asset references, then
`memoryGrantForRelease(manifest)` to check the grant against the published
release. JSON Schema alone cannot check these relationships. The service owns
publication, evidence reuse prevention and atomic receipt storage.

## Upgrade a consumer

After review, use a commit reachable from this repository's main branch.
From a clean consumer checkout, initialise with
`git submodule update --init --recursive`. Run `git -C packages fetch origin`
and `git -C packages checkout --detach <reviewed-commit>`. Update any recorded
bootstrap pin and regenerate the consumer lockfile if dependencies changed.
Run a frozen install, tests and builds. Commit the gitlink and related files
together. Each event can upgrade separately. To roll back, revert that commit,
update submodules and repeat the frozen install.

## Licence

Both packages and this repository use the [Apache License 2.0](LICENSE).
