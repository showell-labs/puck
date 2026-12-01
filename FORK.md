# Showell fork of Puck

This is Showell's fork of [Puck](https://github.com/puckeditor/puck). It adds what the Showell app's Layout Builder needs on top of upstream releases. Everything else is upstream Puck; this file lists only our changes.

## What the fork adds

### React Native rendering (`overrides.slot`)

`<Render>` can render pages on React Native when `config.overrides.slot` replaces the `div` that wraps slots and drop zones:

```tsx
const config = {
  components: { … },
  overrides: { slot: Slot },
};
```

A slot's own `as` component still wins over the override.

The override also wraps the drop zones in the editor. There it must forward `ref` and spread the other props (such as `data-puck-dropzone`) onto a DOM element, or drag and drop stops working. A wrapper that renders a React Native `View` in the editor breaks dropping, so render a `div` while editing, for example:

```tsx
const Slot = forwardRef((props, ref) => {
  const { isEditing } = useContext(EditorContext);

  return isEditing ? <div {...props} ref={ref} /> : <View {...props} />;
});
```

`lib/bubble-pointer-event.ts` also falls back to a small event shim when neither `PointerEvent` nor `Event` exists, as on React Native.

### `newItemPosition` for slot fields

A slot field can set `newItemPosition: "start" | "end"` to always insert components dragged in from the component list at the start or end of the slot, wherever they are dropped. Moving existing components is not affected. See [the slot field docs](apps/docs/pages/docs/editor/api-reference/fields/slot.mdx). Added in [#1](https://github.com/showell-labs/puck/pull/1) and [#4](https://github.com/showell-labs/puck/pull/4).

### Slot props while a component is loading

While a component's `resolveData` is running, its slots keep their children and the props passed to the slot (for example props forwarded to the slot's `as` component). Fixed in [#2](https://github.com/showell-labs/puck/pull/2) and [#7](https://github.com/showell-labs/puck/pull/7).

## Syncing with upstream

1. Fetch upstream without tags (our release tags can clash with upstream's): `git fetch upstream --no-tags`, then fetch the release tag you need.
2. On a new branch from `main`, merge the upstream **release tag**, not `upstream/main`: `git merge --no-ff v<version>`. Never rebase fork commits.
3. Test the build in the Showell app (web and native) before merging.
4. Merge the pull request with **Create a merge commit**, never squash. Afterwards `git rev-list --count origin/main..v<version>` must print `0`.

## Releasing

Releases are GitHub releases with a `.tgz` asset that the Showell app installs from its URL.

1. On an up-to-date `main`, set the package version to the release version, for example `cd packages/core && npm pkg set version=0.24.2-showell.3`.
2. From the repo root, run `pnpm build-core`. It builds the package and writes `packages/core/puckeditor-core-<version>.tgz`.
3. Revert the version change (it stays uncommitted).
4. Create the release with tag `v<version>` (for example `v0.24.2-showell.3`) on that `main` commit, and upload the file as `puckeditor-core-v<version>.tgz`.
5. Point `@puckeditor/core` in the Showell app's `package.json` at the new asset URL.

Setting the version matters: the app's webpack dev cache treats a package in `node_modules` as unchanged while its version stays the same.
