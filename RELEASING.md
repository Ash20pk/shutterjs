# Releasing

Releases are cut by pushing a version tag. The `release` workflow then:

1. checks the tag matches `package.json` and that `CHANGELOG.md` has a `## <version>` section,
2. runs the full CI suite (Linux and macOS, Node 20, 22 and 24),
3. publishes the package to npm (`latest`, or `next` for a version with a `-`, like `0.2.0-beta.1`),
4. creates the GitHub release with that CHANGELOG section as its notes and the tarball attached.

Re-running a failed release is safe: a version already on npm is skipped, and an existing GitHub release only gets the
tarball re-uploaded.

## One-time setup

- **`NPM_TOKEN`**: an npm granular access token with read and write access to `shutterjs` (for the very first
  publish, scope it to all packages, since the package doesn't exist yet). Add it under
  Settings → Environments → `npm` → Environment secrets. The `npm` environment is created the first time the
  workflow runs, or add it by hand first and, if you like, require your own approval before each publish.
- Provenance is added automatically once the repository is public. npm rejects it from private repositories.

## Cutting a release

```bash
# 1. add a "## 0.2.0" section to CHANGELOG.md and commit it
npm version 0.2.0 -m "Release %s"   # bumps package.json, commits, tags v0.2.0
git push --follow-tags
```

Watch it under Actions → release. For a prerelease: `npm version 0.2.0-beta.1` and the same push.
