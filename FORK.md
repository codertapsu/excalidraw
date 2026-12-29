# codertapsu/excalidraw — fork notes

A fork of [excalidraw/excalidraw](https://github.com/excalidraw/excalidraw) that
ships as tarballs installed straight from GitHub, so customizations land in our
apps without waiting on an upstream release. Same workflow as our
Yoopta-Editor fork.

- `origin`   → `codertapsu/excalidraw` (this fork)
- `upstream` → `excalidraw/excalidraw` (push disabled)

---

## Installing in an app

Packages are published as **GitHub release assets**. Only the top-level package
needs to be declared — its intra-repo `@excalidraw/*` dependencies point at the
sibling tarballs by URL and npm follows them automatically:

```json
"@excalidraw/excalidraw": "https://github.com/codertapsu/excalidraw/releases/download/v0.18.0-codertapsu.10/excalidraw-excalidraw-0.18.0-codertapsu.10.tgz"
```

The current URL is always in
[`dist-packages/dependencies.json`](./dist-packages/dependencies.json).
You also need `react` and `react-dom` in your own dependencies.

Release-asset URLs are used rather than `raw.githubusercontent.com/master/…`
because they are **immutable**: a branch path serves whatever is at the head, so
a force-push would change the bytes behind a URL consumers have already pinned
with an integrity hash. It also keeps binaries out of git — revisions 1-7 added
~575 MB of committed tarballs to history this way.

> **Migrating from revisions ≤7:** the old
> `raw.githubusercontent.com/codertapsu/excalidraw/master/dist-packages/…` URLs
> stopped resolving when the tarballs left the tree. Replace the entry with the
> release URL above and reinstall.

**Never republish a release tag.** npm caches by URL and lockfiles pin an
integrity hash — changing the bytes behind an existing URL fails installs with
`EINTEGRITY`. Bump the revision instead (`yarn fork:revision`); `fork:pack` and
`fork:publish` both refuse to reuse an existing tag.

---

## Versioning

Workspace `package.json` files keep the **pristine upstream versions**
(excalidraw/common/math/element `0.18.0`, fractional-indexing `3.3.0`,
laser-pointer `1.3.1`, utils `0.1.2`). The fork suffix (`-codertapsu.<revision>`) is applied **ephemerally at
pack time** on each package's own base, and the release tag comes from
`@excalidraw/excalidraw` (e.g. `v0.18.0-codertapsu.10`).

This is deliberate: the previous tooling committed bumped versions into every
package.json, which guaranteed merge conflicts on every upstream sync. Now
version lines never differ from upstream, and yarn workspaces keeps symlinking
siblings normally during development.

---

## Local development

All upstream commands work unchanged:

```bash
yarn install            # install all workspace deps
yarn start              # run excalidraw-app dev server
yarn test:typecheck     # tsc
yarn test:update        # vitest with snapshot updates
yarn fix                # prettier + eslint --fix
```

---

## Releasing a new build

Either run the **Fork release** workflow from the Actions tab, or locally:

```bash
yarn install
yarn fork:revision          # bump; use `yarn fork:revision 1` after an upstream version bump
git commit -am "chore(fork): revision 10"
yarn fork:pack              # builds all 7 packages, writes dist-packages/
yarn fork:publish           # creates the GitHub release with the tarballs attached
git add dist-packages && git commit -m "chore(fork): manifest for v0.18.0-codertapsu.10"
git push origin master
```

Commit source changes first: the tarballs record the source commit under
`excalidrawFork`, and `fork:pack` refuses a dirty tree (`--allow-dirty`
overrides for local experiments). `yarn fork:notes` previews the release notes.

`yarn fork:pack` beyond plain `npm pack`:

- builds via the repo's own chain (`build:packages`, then utils);
- applies the fork suffix to each package's own upstream base version;
- rewrites intra-repo `@excalidraw/*` deps to the matching tarball URLs —
  external `@excalidraw/*` packages that live in other repos
  (`mermaid-to-excalidraw`, `random-username`) stay on the npm registry;
- strips publish-time hooks and records provenance under `excalidrawFork`;
- takes the folder it was built in out of the files, which the development
  builds name: one commit packs to the same bytes on every machine, so a local
  pack can be held against the CI's (`shasum -a 256 dist-packages/*.tgz`);
- repoints `repository`/`bugs` at this fork.

Workspace package.json files are edited in place and always restored, so a
failed run leaves the tree clean. Verify a tarball on the way out:

```bash
tar -xzOf dist-packages/excalidraw-excalidraw-*.tgz package/package.json \
  | node -p "Object.entries(JSON.parse(require('fs').readFileSync(0,'utf8')).dependencies).filter(([k])=>k.startsWith('@excalidraw/')).map(([k,v])=>k+': '+v).join('\n')"
```

Intra-repo siblings should show `releases/download/...` URLs; the external
`@excalidraw/*` packages should show registry version ranges.

---

## Syncing with upstream

### Upstream lineage — read before running `fork:sync`

The fork's history was rewritten in place on 2026-08-11 (excalidraw) and
2026-08-17 (Yoopta): a `git filter-branch` across all refs stripped
`Co-Authored-By` trailers, and the result was force-pushed to `origin`.

Every rewritten commit kept a byte-identical tree, so nothing was censored and
no licence or attribution file was lost. Two things did change.

The first is **signatures**. filter-branch re-creates commit objects, which
drops the `gpgsig` header, so every rewritten copy of an upstream commit lost
GitHub's PGP signature. That — not the trailer — is what distinguishes a
genuine upstream commit from a rewritten one: `git cat-file commit <sha>` on
the real `786ab266` shows a `gpgsig` block, its rewritten twin `bb7716c4` does
not, and both still carry the upstream contributors' own `Co-authored-by`
trailers. Do not try to tell them apart by trailer.

The second is **ancestry**. The
rewrite re-created the vendored **upstream** commits too, under new SHAs, so a
fresh clone of this fork no longer shares history with the real upstream:

| | `git merge-base HEAD upstream/master` after a fresh fetch |
|---|---|
| excalidraw | nothing — the two graphs are disjoint |
| Yoopta | resolves to `96edde3d` (2022-11-04), thousands of commits too early |

Locally this is invisible, because the `upstream/master` remote-tracking ref was
itself rewritten and *does* sit in the fork's history. It only shows up in CI,
which clones fresh and fetches the genuine upstream.

**What was done about it.** `fork.config.json` now carries
`upstreamSyncedCommit`, the real upstream commit this fork was last synced to,
and both the weekly workflow and `fork:sync` prefer it over `merge-base`. When
neither yields a usable base they now fail with this message instead of dying
silently under `bash -e`. That restores the *watch* — you will hear about
upstream movement — and keeps the file-overlap report meaningful.

**How ancestry was restored.** With a published `git replace` graft, not a
history rewrite. The fork's sync seam — the commit whose parent was the
rewritten copy of the upstream tip — is grafted onto the genuine upstream
commit instead. The two have byte-identical trees, so this changes no file and
no existing commit: it only tells git what the parent should have been.

The graft is pushed to `refs/replace/*` on origin, and both the sync workflow
and anyone working locally must fetch that namespace explicitly, because git
does not include it in the default refspec:

```
git fetch origin '+refs/replace/*:refs/replace/*'
```

With it in place `git merge-base HEAD upstream/master` resolves to the real
upstream commit again and `fork:sync` works normally. To undo, `git replace -d
<sha>` locally and delete the remote ref — nothing else is affected.

**Do not force-push the release tags.** They still point at the pre-rewrite
commits, which are exactly the SHAs recorded in each release's
`dist-packages/manifest.json`. Published tarballs, their manifests and the
remote tags form one coherent set; re-pointing the tags at the rewritten
commits would orphan every manifest and destroy the only intact provenance
link. The local clone is the copy that diverges — reconcile that instead.

```bash
yarn fork:sync:check   # report what changed upstream and whether it collides with our edits
yarn fork:sync         # fetch, branch, merge
```

`fork:sync` creates a `sync/upstream-<sha>` branch and runs a normal
`git merge`. Our changes live in ordinary commits, so git's three-way merge
keeps them and raises real conflicts rather than silently choosing a side. A
weekly **Upstream sync check** workflow opens a tracking issue when upstream
moves ahead.

After a merge:

```bash
yarn install
yarn test:typecheck && yarn build:packages
yarn fork:revision 1        # if upstream's version changed
yarn fork:pack && yarn fork:publish
```

Files the fork owns outright — on conflict, keep ours (`git checkout --ours`):

```
FORK.md  fork.config.json  dist-packages/
scripts/fork-utils.mjs  scripts/pack-fork.mjs  scripts/publish-release.mjs
scripts/sync-upstream.mjs  scripts/set-fork-revision.mjs
.github/workflows/fork-ci.yml  .github/workflows/fork-release.yml
.github/workflows/upstream-sync.yml
```

---

## What this fork adds vs upstream

Source-level changes (everything under [packages/excalidraw/](packages/excalidraw/)):

- **A hidden library** — the props `hideLibrary` and `hideLibraryBrowseButton`.
  See [types.ts](packages/excalidraw/types.ts) and the prop chain in
  [index.tsx](packages/excalidraw/index.tsx) →
  [App.tsx](packages/excalidraw/components/App.tsx) →
  [LayerUI.tsx](packages/excalidraw/components/LayerUI.tsx) →
  [DefaultSidebar.tsx](packages/excalidraw/components/DefaultSidebar.tsx) →
  [LibraryMenu.tsx](packages/excalidraw/components/LibraryMenu.tsx) /
  [LibraryMenuItems.tsx](packages/excalidraw/components/LibraryMenuItems.tsx).
  Since revision 10 the context menu and the command palette obey `hideLibrary`
  as well, and an empty library obeys `hideLibraryBrowseButton`.
- **Switches for single parts of the interface** (revision 10), in `UIOptions`.
  Without them everything is there, as upstream has it:
  - `tools: { image, frame, embeddable, laser, mermaid }`: `false` takes one out
    of both toolbars, the command palette, the shortcuts and the context menu.
    Upstream knows `image` only, and its toolbar for phones ignores that.
    Without `embeddable` a pasted link becomes text.
  - `fontFamilies`: the families the font picker offers. One the scene uses
    already stays on offer.
  - `helpButton`: `false` leaves out the question mark in the corner.
- **`objectsSnapModeEnabled`** (revision 10) — upstream documents this prop and
  reads it nowhere. Here it works like `gridModeEnabled`.
- **An editor that is part of a page** (revision 10). It cuts off what lies
  outside of it, and on a phone it can be wider than high although the phone is
  held upright. So menus measure their room by the editor, not by the window
  ([DropdownMenuContent.tsx](packages/excalidraw/components/dropdownMenu/DropdownMenuContent.tsx)),
  the popovers for colours, fonts and styles open above or below their button
  where there is no room beside it, and scroll
  ([PropertiesPopover.tsx](packages/excalidraw/components/PropertiesPopover.tsx)),
  and the popup of a link is never wider than the editor
  ([Hyperlink.tsx](packages/excalidraw/components/hyperlink/Hyperlink.tsx)).
- **Defensive null-checks** on `appState.searchMatches.matches` in
  [renderer/interactiveScene.ts](packages/excalidraw/renderer/interactiveScene.ts),
  [components/App.tsx](packages/excalidraw/components/App.tsx), and
  [components/SearchMenu.tsx](packages/excalidraw/components/SearchMenu.tsx).
- **Vietnamese translation**, complete in
  [locales/vi-VN.json](packages/excalidraw/locales/vi-VN.json). Revision 10 also
  translates the labels that were written into the code: the forms of a tool,
  the fonts, arrowheads, shades, and the button that closes a message.

[tests/hostSwitches.test.tsx](packages/excalidraw/tests/hostSwitches.test.tsx)
covers what revision 10 brought, but for the places of menus and popovers, which
only a browser knows. After an upstream sync it says which of these patches got
lost, and which texts the translation lacks. Upstream has rewritten
the toolbars and the font picker since, and brought a font choice of its own:
look there first whether a patch is still needed.

### Known unguarded entry points

With `hideLibrary` these still surface the library. They are left to the host:

- `excalidrawAPI.updateLibrary({ openLibraryMenu: true })`, see
  [data/library.ts](packages/excalidraw/data/library.ts).
- A `.excalidrawlib` file dropped onto the canvas, see `loadFileToCanvas` in
  [components/App.tsx](packages/excalidraw/components/App.tsx).

### Traps when running the tests locally

- `packages/*/dist` from an earlier `fork:pack` shadows the sources: some test
  helpers import a package by its folder, and then load a second copy of the
  editor. Ten sidebar tests fail, and `yarn test:typecheck` reports two errors
  in `MermaidToExcalidraw.test.tsx`. Move the `dist` folders away first.
- Three tests of `animation.test.ts` count the timers there are, and count one
  of vitest's own where yarn has installed `@vitest/utils` twice
  (`node_modules/vitest/node_modules`). They say nothing about the editor.

---

## History

- **Revisions 1-7** (`0.18.0-codertapsu.1` … `.7`): released by the retired
  `scripts/release-local.js` / `scripts/pack-all.js` — versions bumped and
  committed in-tree, tarballs committed to `dist-packages/` and served from raw
  URLs on `master`, pushed to a `secondary` remote. Five of those tarballs were
  restored to `dist-packages/` in `52ecc7f7` and are tracked in the tree again,
  because seven release branches (v4.0.0 – v5.3.0) still pin their raw URLs.
  `fork:pack` used to wipe its output directory wholesale; it now preserves
  anything git tracks, so a release can no longer delete them.
- **Revision 8 onward**: the workflow described above — pristine workspace
  versions, immutable release assets, `origin`/`upstream` remote convention.
