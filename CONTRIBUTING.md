# Contributing

## Local setup

Requires Node.js 26 (see `.nvmrc`) and pnpm (version pinned in `package.json`; `npm install -g pnpm@12` or use `npx pnpm`).

```sh
pnpm install
pnpm check   # format, lint, typecheck and tests — same as CI
pnpm format  # fix formatting
```

## Workflow

- `main` is protected: every change goes through a pull request, and only squash merges are allowed.
- Required checks: lint and typecheck, tests, Docker image build with smoke test and Trivy scan, CodeQL, dependency review and PR title.
- PR titles follow [Conventional Commits](https://www.conventionalcommits.org/). The title becomes the squash commit message and drives the next version: `fix:` → patch, `feat:` → minor, `feat!:` or `BREAKING CHANGE` → major (minor while below 1.0.0). The first release is 0.1.0; 1.0.0 is reserved for the V1 release.
- Dependabot opens weekly update PRs. Patch and minor updates merge automatically once all checks pass. TypeScript major updates are ignored until typescript-eslint supports them.

## Releases (CD)

1. Every merge to `main` updates a release PR maintained by release-please, with the next version, the changelog in `kaleido/CHANGELOG.md` and the version in `kaleido/config.yaml`.
2. Merging that release PR creates the Git tag and GitHub release, builds `ghcr.io/bertvanbaelen/kaleido-amd64:<version>`, pushes it to GHCR and scans it.
3. Home Assistant then offers the update.

Release PRs are created with the workflow token, so CI does not run on them automatically. Either add a fine-grained personal access token (contents and pull requests: read/write) as the `RELEASE_PLEASE_TOKEN` secret, or merge the release PR using the admin bypass.

After the first release, set the GHCR package `kaleido-amd64` to **public** once (Package settings → Change visibility) so Home Assistant can pull it without credentials.

Dependabot auto-merges are performed by the workflow token and therefore do not trigger the release workflow on their own; they are included in the next release triggered by any other merge.
