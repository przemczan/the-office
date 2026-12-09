# Storage providers on the direct and the Compose installs

Question: what does each storage provider (the local disk, S3-compatible, SMB) need on the direct install and on the Compose install, as the installs stand today?

Facts only, checked 2026-12-09 against this repository's `main` and the sources linked. The providers themselves are in [local-disk.md](local-disk.md), [s3-compatible.md](s3-compatible.md) and [smb.md](smb.md).

## The direct install today

- Supported machines: Debian 12 or 13, Ubuntu 22.04 or 24.04, x64 or arm64, with systemd. ([source](../../spec/5.1.1-releases-and-installs.md#installing-on-debianubuntu))
- It installs only these, where missing: `git`, the ssh client, Node 22, Docker Engine with Compose and buildx, and PostgreSQL 18. ([source](../../spec/5.1.1-releases-and-installs.md#installing-on-debianubuntu))
- The service runs as the non-root system user `the-office`, in the `docker` group. ([source](../../../tools/install/install.sh))
- The unit `the-office.service` sets `User=`, `Group=`, `SupplementaryGroups=docker`, `EnvironmentFile=`, and no sandboxing, capability or mount settings (no `NoNewPrivileges=`, `ProtectSystem=`, `RequiresMountsFor=`). ([source](../../../tools/install/install.sh))
- The unit's `After=` and `Wants=` name `network-online.target`, `postgresql.service` and `docker.service`. ([source](../../../tools/install/install.sh))
- The data folder is `/var/lib/the-office` by default, owned by `the-office`, and can't be changed by a rerun. ([source](../../installing.md#options), [spec](../../spec/5.1.1-releases-and-installs.md#installing-on-debianubuntu))
- Variables The Office reads come from `/etc/the-office/office.env`, readable by root alone; lines the user adds there are kept across reruns. ([source](../../spec/5.1.1-releases-and-installs.md#installing-on-debianubuntu))

## The Compose install today

- The image is built `FROM node:22.23.4-trixie-slim` (Debian 13) and adds only `ca-certificates`, `git`, `openssh-client`, `tini` and the Docker CLI with Compose and buildx. ([source](../../../Dockerfile))
- The service runs as the image's user `office`, uid 10001, with no `user:` override. ([source](../../../Dockerfile), [compose](../../../deploy/compose/docker-compose.yml))
- The `office` service has `network_mode: host`, joins the Docker socket's group, and adds no `cap_add`, `devices`, `privileged` or `security_opt`. ([source](../../../deploy/compose/docker-compose.yml))
- Its volumes are the Docker socket and the data folder, mounted at the same absolute path on the host and in the container. ([source](../../../deploy/compose/docker-compose.yml))
- The one named volume is `postgres-data`, for Postgres. ([source](../../../deploy/compose/docker-compose.yml))
- The one-shot `data-folder` step runs as root and makes only the data folder's top owned by uid 10001, never what is inside. ([source](../../../deploy/compose/docker-compose.yml))
- The container gets only the variables listed one by one under `environment:`, never an `env_file`; a new variable for the service is a new line in `docker-compose.yml`. ([source](../../../deploy/compose/docker-compose.yml))
- A container sees a host folder only through a mount the compose file declares. ([source](https://docs.docker.com/engine/storage/bind-mounts/))

## Local disk

- Direct, under the data folder: `the-office` already owns the data folder, so a new folder beside `attachments/` needs no install change. ([source](../../installing.md#what-it-creates))
- Direct, a folder the user names elsewhere: creating, renaming or deleting in it needs write and search permission on it for the user `the-office`. ([source](https://man7.org/linux/man-pages/man7/path_resolution.7.html))
- Compose, under the data folder: the data folder is already mounted, so a folder inside it is reachable at the same path. ([source](../../../deploy/compose/docker-compose.yml))
- Compose, a folder the user names elsewhere: it is reachable only through a bind mount added to `docker-compose.yml`, and writable only if uid 10001 may write it. ([source](https://docs.docker.com/engine/storage/bind-mounts/), [Dockerfile](../../../Dockerfile))
- A folder on another filesystem than the data folder makes a rename between the two fail with `EXDEV`; this holds for a bind mount too, as each mount point counts apart. ([source](https://man7.org/linux/man-pages/man2/rename.2.html))
- Uninstalling the direct install keeps the data folder; `--purge` removes it only when it is The Office's own folder. ([source](../../installing.md#direct-install-2))
- `docker compose down` keeps the data folder; `down -v` deletes only the named volume `postgres-data`. ([source](../../installing.md#compose-install-2))
- A folder outside the data folder is not named by either uninstall. ([source](../../spec/5.1.1-releases-and-installs.md#uninstalling), [Compose](../../installing.md#compose-install-2))
- The installs' backups cover the database, the data folder and the configuration. ([source](../../installing.md#backups))

## S3-compatible

- `@aws-sdk/client-s3` and `@aws-sdk/lib-storage` 3.1187.0 have no install script and need Node 20 or later. ([source](https://registry.npmjs.org/@aws-sdk/client-s3/latest), [lib-storage](https://registry.npmjs.org/@aws-sdk/lib-storage/latest))
- Both installs reach the provider over HTTPS from the service; neither has an outbound firewall setting. ([install.sh](../../../tools/install/install.sh), [compose](../../../deploy/compose/docker-compose.yml))
- Node checks TLS certificates against its own bundled root CAs by default. ([source](https://nodejs.org/docs/latest-v22.x/api/cli.html#--use-bundled-ca---use-openssl-ca))
- `NODE_EXTRA_CA_CERTS=<file>` adds certificates, such as a MinIO's own CA, to the bundled ones; it is read once at start. ([source](https://nodejs.org/docs/latest-v22.x/api/cli.html#node_extra_ca_certsfile))
- `--use-system-ca` (Node 22.15 and later) trusts the system store as well; on Linux that is OpenSSL's trusted folder and file. ([source](https://nodejs.org/docs/latest-v22.x/api/cli.html#--use-system-ca))
- On the direct install such a variable is a line in `office.env`; on the Compose install it is a line in `environment:` plus a mount of the file. ([spec](../../spec/5.1.1-releases-and-installs.md#installing-on-debianubuntu), [compose](../../../deploy/compose/docker-compose.yml))
- With the host's network, a MinIO listening on the host's `127.0.0.1` is reachable from the Compose install's container at the same address. ([source](https://docs.docker.com/engine/network/drivers/host/), [compose](../../../deploy/compose/docker-compose.yml))
- `lib-storage`'s `Upload` keeps `queueSize` parts of `partSize` bytes in memory at once (defaults 4 and 5 MiB). ([source](https://github.com/aws/aws-sdk-js-v3/blob/main/lib/lib-storage/README.md))

## SMB: a library in the service

- A pure JavaScript or TypeScript library needs nothing on either install beyond the npm package. ([smb.md](smb.md#node-libraries-what-exists))
- `@openinc/smb-client` needs Samba's `libsmbclient`, and `samba-client` the `smbclient` program; neither is installed by `install.sh` or in the image today. ([smb.md](smb.md#node-libraries-what-exists), [install.sh](../../../tools/install/install.sh), [Dockerfile](../../../Dockerfile))
- Samba is 4.17 on Debian 12, 4.22 on Debian 13 (the image's base), 4.15 on Ubuntu 22.04 and 4.19 on Ubuntu 24.04. ([smb.md](smb.md#distribution-packages))
- `node-libsmb2` compiles its bundled libsmb2 when installed, which needs a compiler and Python on the machine that runs `npm install`. ([smb.md](smb.md#node-libraries-what-exists))
- A library needs no root, capability or unit change on the direct install, and no `cap_add`, device or volume on the Compose install. ([smb.md](smb.md#compared))
- The share's user name and password go to the library from the service, so they are kept wherever the service keeps them. ([smb.md](smb.md#compared))

## SMB: a system mount

- The kernel client needs the `cifs` module; `mount -t cifs` needs the `mount.cifs` helper from `cifs-utils`, which neither install adds today. ([smb.md](smb.md#system-mount-the-kernel-client), [install.sh](../../../tools/install/install.sh))
- `cifs-utils` is 7.0 on Debian 12, 7.4 on Debian 13, 6.14 on Ubuntu 22.04 and 7.0 on Ubuntu 24.04. ([smb.md](smb.md#distribution-packages))
- mount(2) needs CAP_SYS_ADMIN, which `the-office` doesn't have; root can mount the share through `/etc/fstab` or a systemd `.mount` unit. ([source](https://man7.org/linux/man-pages/man2/mount.2.html), [install.sh](../../../tools/install/install.sh))
- Debian ships `mount.cifs` setuid root, so an fstab line with `user` lets a non-root user such as `the-office` mount it; the unit sets no `NoNewPrivileges=` that would stop it. ([smb.md](smb.md#distribution-packages), [install.sh](../../../tools/install/install.sh))
- `uid=` and `gid=` set the owner the mount shows, `credentials=` names a file with the password. ([smb.md](smb.md#system-mount-options))
- `_netdev`, `nofail` and `x-systemd.automount` set how the mount waits for the network and the boot; `RequiresMountsFor=` in the service orders it after the mount. ([smb.md](smb.md#system-mount-boot-and-systemd))
- Compose, a host mount: the host mounts the share and `docker-compose.yml` binds it in; propagation `rslave` or `rshared` is needed when the share is mounted after the container started. ([smb.md](smb.md#containers))
- Compose, a `local` volume of `type: cifs`: the Docker daemon, as root, mounts it on the host with mount(2), and the password sits in the volume's `driver_opts`. ([smb.md](smb.md#containers))
- Compose, a mount inside the container: needs CAP_SYS_ADMIN and relaxing both Docker's default seccomp profile and the `docker-default` AppArmor profile, and `cifs-utils` in the image. ([smb.md](smb.md#containers))
- A share mounted outside the data folder is on another filesystem, so a rename between it and the data folder fails with `EXDEV`. ([source](https://man7.org/linux/man-pages/man2/rename.2.html))
- Neither uninstall removes an fstab line, a `.mount` unit or a Docker volume it didn't create. ([source](../../spec/5.1.1-releases-and-installs.md#uninstalling), [Compose](../../installing.md#compose-install-2))

## Compared

| Provider | Direct install needs | Compose install needs |
| --- | --- | --- |
| Local disk, in the data folder | nothing new | nothing new |
| Local disk, a folder the user names | write access for `the-office` | a bind mount in `docker-compose.yml`, write access for uid 10001 |
| S3-compatible | the npm packages; a CA file line in `office.env` for a private CA | the npm packages in the image; a variable and a mount for a private CA |
| SMB, pure-JS library | the npm package | the npm package in the image |
| SMB, library over Samba | `libsmbclient` or `smbclient` | the same packages in the image |
| SMB, system mount | `cifs-utils`, an fstab line or `.mount` unit set by root | a host mount bound in, or a `local` cifs volume; or CAP_SYS_ADMIN, relaxed seccomp and AppArmor and `cifs-utils` in the image |

## Open facts

- Whether a `local` cifs volume mounts on a host without `cifs-utils` installed: needs a test ([smb.md](smb.md#open-facts)).
- Whether `--cap-add SYS_ADMIN` reaches a process running as the non-root uid 10001 without file capabilities on `mount.cifs`: needs a test ([smb.md](smb.md#open-facts)).
- Whether `install.sh`'s check that a non-empty data folder belongs to `the-office` passes on an SMB mount, where ownership is what `uid=` shows: needs a test ([install docs](../../installing.md#options)).
