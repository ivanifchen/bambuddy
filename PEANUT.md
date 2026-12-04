# Bambuddy on peanut

This fork runs on peanut (Unraid) as the `Bambuddy` container, from `ghcr.io/ivanifchen/bambuddy:latest`. Web UI: http://10.0.0.10:8008/

- `peanut` (default branch): upstream's latest release plus our patches. Everything deployed comes from here.
- `main`: upstream's `main`, untouched. Ignore it.

## Patching

Commit fixes to `peanut` and push. `.github/workflows/peanut.yml` builds and publishes the image (about 4 minutes), and Watchtower on peanut pulls it within 5 minutes and recreates the container. To skip that wait: `ssh peanut 'docker exec watchtower /watchtower --run-once'`.

Keep each fix its own commit. A fix that would help everyone can also go upstream as a PR to maziggy/bambuddy (branch it off the release tag); once upstream releases it, the merge drops our copy and it can't conflict again.

## Upstream releases

Daily, the workflow merges upstream's latest release (not prereleases or `main`) into `peanut` and pushes, which builds a new image that Watchtower deploys.

If a release conflicts with our patches, the run fails and GitHub emails you; the last image stays live. Merge it by hand:

```sh
git fetch upstream tag v1.3.3 --no-tags
git merge v1.3.3   # resolve, commit, push
```

The merge job pushes with the `MERGE_TOKEN` secret, a fine-grained token for this repo only with Contents and Workflows read and write. When it expires the merge job fails: make a new one and replace the secret.

Upstream's own workflows are disabled in this fork (Actions tab). Leave them off: `cleanup-ghcr.yml` deletes registry images.

## The container

The container has no Unraid template, so Unraid can't edit or update it; Watchtower updates it (label `com.centurylinklabs.watchtower.enable=true`). To change a setting, recreate it on peanut with the same settings:

```sh
docker stop Bambuddy && docker rm Bambuddy
docker run -d --name Bambuddy \
  --network host --restart unless-stopped \
  --log-driver json-file --log-opt max-size=50m --log-opt max-file=1 \
  --pids-limit 2048 --stop-timeout 30 \
  -e HOST_OS=Unraid -e HOST_HOSTNAME=peanut -e HOST_CONTAINERNAME=Bambuddy \
  -e PORT=8008 -e TZ=America/New_York \
  -e CA_TS_FALLBACK_DIR=/app/data -e BAMBUDDY_EXTERNAL_ROOTS=/mnt/peanut/bambuddy \
  -v /mnt/user/appdata/bambuddy/data:/app/data \
  -v /mnt/user/appdata/bambuddy/virtual_printer:/app/data/virtual_printer \
  -v /mnt/user/appdata/bambuddy/logs:/app/logs \
  -v /mnt/user/data/bambuddy:/mnt/peanut/bambuddy \
  -l com.centurylinklabs.watchtower.enable=true \
  -l net.unraid.docker.managed=dockerman \
  -l 'net.unraid.docker.webui=http://[IP]:[Config:PORT]/' \
  -l net.unraid.docker.icon=https://raw.githubusercontent.com/devzwf/unraid-docker-templates/main/images/bambuddy-logo.png \
  ghcr.io/ivanifchen/bambuddy:latest
```

If the GHCR package is private, the first pull needs peanut's Docker to be logged in to ghcr.io (Unraid forgets that login on reboot; Watchtower has its own).
