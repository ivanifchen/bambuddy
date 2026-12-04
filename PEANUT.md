# Bambuddy on peanut

This fork runs on peanut (Unraid) as the `Bambuddy` container, from `ghcr.io/ivanifchen/bambuddy:latest`.

- `peanut` (default branch): upstream's latest release plus our patches. Everything deployed comes from here.
- `main`: upstream's `main`, untouched. Ignore it.

## Patching

Commit fixes to `peanut` and push. `.github/workflows/peanut.yml` builds and publishes the image in a few minutes. Then on peanut: Unraid Docker tab, Bambuddy, apply update.

Keep each fix its own commit. A fix that would help everyone can also go upstream as a PR to maziggy/bambuddy (branch it off the release tag); once upstream releases it, the merge drops our copy and it can't conflict again.

## Upstream releases

Daily, the workflow merges upstream's latest release (not prereleases or `main`) into `peanut` and pushes, which builds a new image. Peanut only changes when you apply the update in Unraid.

If a release conflicts with our patches, the run fails and GitHub emails you; the last image stays published. Merge it by hand:

```sh
git fetch upstream tag v1.3.3 --no-tags
git merge v1.3.3   # resolve, commit, push
```

The merge job pushes with the `MERGE_TOKEN` secret, a fine-grained token for this repo only with Contents and Workflows read and write. When it expires the merge job fails: make a new one and replace the secret.

Upstream's own workflows are disabled in this fork (Actions tab). Leave them off: `cleanup-ghcr.yml` deletes registry images.
