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
