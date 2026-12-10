# SMB from Node on Linux

Question: how can the service read and write files on an SMB share, from a Node library inside the service or from a system mount, on the direct and the Compose installs?

Checked on 2026-12-09. Weekly downloads are npm's counts for 2026-12-01 to 2026-12-07.

## The two installs today

- What the direct and the Compose installs run as, install and mount today is in [installs.md](installs.md#the-direct-install-today).

## SMB versions and server defaults

- SMBv1 is not installed by default since Windows 10 and Windows Server version 1709 ([source](https://learn.microsoft.com/en-us/windows-server/storage/file-server/troubleshoot/smbv1-not-installed-by-default-in-windows)).
- Samba's `server min protocol` defaults to `SMB2_02`, so a Samba server refuses SMB1 by default ([source](https://www.samba.org/samba/docs/current/man-html/smb.conf.5.html)).
- Samba's `ntlm auth` defaults to `ntlmv2-only` ([source](https://www.samba.org/samba/docs/current/man-html/smb.conf.5.html)).
- Samba's `server smb encrypt` defaults to `if_required`: a share may require SMB3 encryption, and then a client without it can't use the share ([source](https://www.samba.org/samba/docs/current/man-html/smb.conf.5.html)).
- Windows 11 24H2 Enterprise, Pro and Education require SMB signing inbound and outbound; Windows Server 2025 requires outbound signing only ([source](https://learn.microsoft.com/en-us/windows-server/storage/file-server/smb-signing)).
- The current Samba man page is for Samba 4.25.0 ([source](https://www.samba.org/samba/docs/current/man-html/smb.conf.5.html)).

## Node libraries: what exists

| Package | Latest, date | Weekly dl | Kind | Dialects | Signing / encryption | Auth | Streams | Locks, leases, notify | Licence |
|---|---|---|---|---|---|---|---|---|---|
| [`smb2`](https://www.npmjs.com/package/smb2) | 0.2.11, 2018-10-04 | 11,999 | pure JS | 2.0.2, 2.1 ([source](https://github.com/bchelli/node-smb2/blob/master/lib/structures/negotiate.js)) | none documented | NTLM (`ntlm` package) | no | none documented | none in manifest |
| [`@marsaud/smb2`](https://www.npmjs.com/package/@marsaud/smb2) | 0.18.0, 2021-04-12 | 17,359 | pure JS | 2.0.2, 2.1 ([source](https://github.com/Node-SMB/marsaud-smb2/blob/master/lib/structures/negotiate.js)) | none documented | NTLM (`ntlm` package) | `createReadStream`, `createWriteStream` | none documented | MIT |
| [`v9u-smb2`](https://www.npmjs.com/package/v9u-smb2) | 1.0.6, 2022-08-22 | 8,985 | pure JS, fork of `@marsaud/smb2` | as `@marsaud/smb2` | none documented | NTLMv2 (`ntlm2` package) | `createReadStream`, `createWriteStream` | none documented | MIT |
| [`@stifani/smb2`](https://www.npmjs.com/package/@stifani/smb2) | 0.3.0, 2021-02-05 | 54 | pure TS | not documented | none documented | NTLM | not documented | directory watch | MIT |
| [`@awo00/smb2`](https://www.npmjs.com/package/@awo00/smb2) | 1.1.1, 2025-05-21 | 7,335 | pure TS, fork of `@stifani/smb2` | not documented | none documented | NTLM | not documented | directory watch | MIT |
| [`node-smb2`](https://www.npmjs.com/package/node-smb2) | 1.3.5, 2025-10-21 | 4,601 | pure TS, fork of `@awo00/smb2` | 2.0.2, 2.1 ([source](https://github.com/drudge/node-smb2/blob/HEAD/src/client/Session.ts)) | none documented | NTLM | write stream | directory watch | MIT |
| [`@miguel-cagide/smb2`](https://www.npmjs.com/package/@miguel-cagide/smb2) | 1.6.1, 2026-11-02 | 151 | pure TS, same family | 2.0.2, 2.1 ([source](https://github.com/miguel-cagide/smb2/blob/HEAD/src/client/Session.ts)) | SMB2 signing | NTLMv2 (default), NTLMv1 | read and write streams | directory watch | MIT |
| [`@winlinux/smb2`](https://www.npmjs.com/package/@winlinux/smb2) | 1.1.0, 2026-10-12 | 423 | pure JS, fork of `node-smb2`, Node 22+ | 2.0.2 to 3.1.1 | signing; AES-128-GCM/CCM encryption | pluggable: NTLM, Kerberos via [`@winlinux/auth`](https://www.npmjs.com/package/@winlinux/auth) | `readRange`, `download`; no write stream documented | none documented | MIT |
| [`smb3-client`](https://www.npmjs.com/package/smb3-client) | 0.2.0, 2026-05-16 | 8,024 | pure TS, no dependencies | 2.1, 3.0, 3.0.2, 3.1.1 | signing; AES-CCM/GCM encryption, opt-in or required | NTLMv2 only; no Kerberos | `createReadStream`, `createWriteStream` | CHANGE_NOTIFY watch; no leases or durable handles | MIT |
| [`@clinth/smb3-client`](https://www.npmjs.com/package/@clinth/smb3-client) | 0.2.5, 2026-12-03 | 258 | fork of `smb3-client`, same repository link | as `smb3-client` | as `smb3-client` | as `smb3-client` | as `smb3-client` | adds `deleteOnClose` for lock files | MIT |
| [`@push.rocks/smartsamba`](https://www.npmjs.com/package/@push.rocks/smartsamba) | 0.12.0, 2026-11-21 | 682 | TS over a bundled Rust binary (static musl, amd64 and arm64) | server side lists 2.0.2 to 3.1.1 | signing; `requireEncryption` | NTLM | Buffer `readFile`/`writeFile`; no stream documented | exclusive byte-range lock in its "owned share" API | MIT |
| [`@openinc/smb-client`](https://www.npmjs.com/package/@openinc/smb-client) | 1.1.9, 2026-11-25 | 274 | koffi FFI over Samba's `libsmbclient` | SMB1, 2, 3 as the installed Samba allows | `encrypt` option | NTLM; Kerberos option | `createReadStream`, `createWriteStream` | none documented | MIT |
| [`node-libsmb2`](https://www.npmjs.com/package/node-libsmb2) | 1.4.2, 2026-11-09 | 275 | N-API addon, compiles bundled [libsmb2](https://github.com/sahlberg/libsmb2) at install | SMB2/3 | not documented by the binding | NTLM | range reads; no stream documented | none documented | MIT, libsmb2 LGPL-2.1 |
| [`node-smbx`](https://www.npmjs.com/package/node-smbx) | 0.3.0, 2026-03-23 | 8 | N-API addon over vendored libsmb2 | SMB2/3 | signing | NTLMv2 | not documented | none documented | MIT and LGPL-2.1-or-later |
| [`samba-client`](https://www.npmjs.com/package/samba-client) | 7.2.0, 2023-04-15 | 42,177 | runs the `smbclient` CLI | as `smbclient` (`maxProtocol`) | as `smbclient` | as `smbclient` | no: `sendFile`/`getFile` of local files | none | MIT |

- Every package's version, date, licence and dependencies come from the npm registry entry linked in its row; features come from its README unless a source link says otherwise.
- `smb3-client` lists as not supported: Kerberos, compound requests, leases, durable handles, multi-channel and DFS referrals ([source](https://www.npmjs.com/package/smb3-client)).
- `@openinc/smb-client` needs the `libsmbclient` shared library at runtime (Debian/Ubuntu: `apt install libsmbclient`), and runs its calls on the libuv threadpool ([source](https://www.npmjs.com/package/@openinc/smb-client)).
- `@openinc/smb-client`'s repository link, `github.com/open-inc/smb-client`, answered 404 on 2026-12-09 ([source](https://www.npmjs.com/package/@openinc/smb-client)).
- `node-libsmb2` ships no prebuilt binaries: install needs a C toolchain and Python 3 ([source](https://www.npmjs.com/package/node-libsmb2)).
- libsmb2 itself supports versions 2.02 to 3.1.1, `seal` (SMB3 encryption), `sign`, NTLMSSP and optional MIT Kerberos; its latest release is `libsmb2-7.0.0`, 2026-11-19 ([source](https://github.com/sahlberg/libsmb2)).
- `smb3-client` 0.2.0's public API has no ranged read, positioned write or append, and its `exports` allow only the package root, which blocks its internals; `@clinth/smb3-client` 0.2.5 adds `readRange`, `writeRange`, positioned `openStorage` handles with a rename that never replaces by default, and a delete whose failures the server reports at once (checked 2026-12-10 in each package's `dist/*.d.ts`).
- Neither `smb3-client` 0.2.0 nor `@clinth/smb3-client` 0.2.5 has a file-system size query or a way to cap the dialect (checked 2026-12-10).
- `samba-client` needs the `smbclient` package installed ([source](https://www.npmjs.com/package/samba-client)).
- `@filebox/smb-client` (1.0.0, 2026-07-29, 9 a week) is a NAPI-RS addon with streams; its README is in Chinese and lists no dialects ([source](https://www.npmjs.com/package/@filebox/smb-client)).

## Node libraries: maintenance

- `bchelli/node-smb2` (`smb2`): last push 2020-09-22, 22 open issues ([source](https://github.com/bchelli/node-smb2)).
- `Node-SMB/marsaud-smb2` (`@marsaud/smb2`): last push 2024-08-15, 34 open issues ([source](https://github.com/Node-SMB/marsaud-smb2)).
- `ardean/smb2` (`@stifani/smb2`): last push 2024-01-05, 10 open issues ([source](https://github.com/ardean/smb2)).
- `drudge/node-smb2` (`node-smb2`): last push 2025-10-29, 2 open issues ([source](https://github.com/drudge/node-smb2)).
- `euricojardim/smb3-client`: created 2026-05, last push 2026-05-16, 17 open issues ([source](https://github.com/euricojardim/smb3-client)).
- `eflexsystems/node-samba-client` (`samba-client`): last push 2023-10-31, 19 open issues ([source](https://github.com/eflexsystems/node-samba-client)).
- `sahlberg/libsmb2`: last push 2026-12-07, 2 open issues ([source](https://github.com/sahlberg/libsmb2)).

## Distribution packages

- `cifs-utils`: 2:7.0-2 on Debian 12, 2:7.4-1+deb13u2 on Debian 13 ([source](https://tracker.debian.org/pkg/cifs-utils)); 2:6.14-1ubuntu0.7 on Ubuntu 22.04, 2:7.0-2ubuntu0.6 on Ubuntu 24.04 ([source](https://launchpad.net/ubuntu/+source/cifs-utils)).
- Samba (`smbclient`, `libsmbclient`): 4.17.12 on Debian 12, 4.22.11 on Debian 13 (`libsmbclient0`) ([source](https://tracker.debian.org/pkg/samba)); 4.15.13 on Ubuntu 22.04, 4.19.5 on Ubuntu 24.04 ([source](https://launchpad.net/ubuntu/+source/samba)).
- Debian's packaging makes `/usr/sbin/mount.cifs` setuid root (`chmod u+s` in `debian/rules`, Debian 12 and 13) ([source](https://salsa.debian.org/samba-team/cifs-utils/-/blob/debian/2%257.4-1+deb13u2/debian/rules)).
- Upstream `cifs-utils` installs `mount.cifs` without the setuid bit ([source](https://git.samba.org/?p=cifs-utils.git;a=blob;f=Makefile.am)).

## System mount: the kernel client

- The kernel module is `fs/smb/client/cifs.ko`; `mount -t cifs` calls the `mount.cifs` helper, and `mount -t smb3` mounts SMB3 only ([source](https://docs.kernel.org/admin-guide/cifs/usage.html), [source](https://manpages.debian.org/trixie/cifs-utils/mount.cifs.8.en.html)).
- With no `vers=`, the client negotiates the highest version from 2.1 up, usually 3.1.1; `vers=3` forces 3.0 or later ([source](https://docs.kernel.org/admin-guide/cifs/usage.html), [source](https://manpages.debian.org/trixie/cifs-utils/mount.cifs.8.en.html)).
- SMB1 is no longer requested by default; `modprobe cifs disable_legacy_dialects=y` disables it ([source](https://manpages.debian.org/trixie/cifs-utils/mount.cifs.8.en.html)).
- `sec=` defaults to `ntlmssp` (NTLMv2 in NTLMSSP); `krb5` and `krb5i` use Kerberos; the `i` forms force signing ([source](https://manpages.debian.org/trixie/cifs-utils/mount.cifs.8.en.html)).
- `seal` requests SMB3 encryption ([source](https://manpages.debian.org/trixie/cifs-utils/mount.cifs.8.en.html)).
- `mount.cifs` ignores `smb.conf` ([source](https://manpages.debian.org/trixie/cifs-utils/mount.cifs.8.en.html)).

## System mount: who may mount

- mount(2) needs CAP_SYS_ADMIN ([source](https://man7.org/linux/man-pages/man2/mount.2.html)).
- `mount.cifs` runs only as root unless installed setuid; setuid mounts get `nosuid` and `noexec`, and the user must be able to `chdir()` into the mount point ([source](https://manpages.debian.org/trixie/cifs-utils/mount.cifs.8.en.html)).
- A user mount needs an `/etc/fstab` line with the `user` option, e.g. `//server/share /mnt/x cifs user 0 0` ([source](https://docs.kernel.org/admin-guide/cifs/usage.html)).
- A user unmount needs `umount.cifs` setuid and the same uid as the mounter ([source](https://docs.kernel.org/admin-guide/cifs/usage.html)).
- `user=` in options can make mount(8) think the mount is a non-superuser mount; `username=` avoids that ([source](https://manpages.debian.org/trixie/cifs-utils/mount.cifs.8.en.html)).

## System mount: options

- `credentials=<file>` reads `username=`, `password=`, `domain=` lines from a file; `PASSWD_FILE` is the environment variable form ([source](https://manpages.debian.org/trixie/cifs-utils/mount.cifs.8.en.html)).
- `uid=`/`gid=` set the owner shown when the server gives none, default 0; `forceuid`/`forcegid` always use them ([source](https://manpages.debian.org/trixie/cifs-utils/mount.cifs.8.en.html)).
- `file_mode=`/`dir_mode=` set the modes shown when Unix extensions aren't negotiated ([source](https://manpages.debian.org/trixie/cifs-utils/mount.cifs.8.en.html)).
- The server checks access with the mount's credentials, whichever local user accesses the files; `noperm` turns off the client-side check ([source](https://manpages.debian.org/trixie/cifs-utils/mount.cifs.8.en.html)).
- `multiuser` opens a server session per local user, needs a `sec=` that takes no password, and implies `noperm`; `cifscreds` puts each user's credentials in the kernel ([source](https://manpages.debian.org/trixie/cifs-utils/mount.cifs.8.en.html), [source](https://manpages.debian.org/trixie/cifs-utils/cifscreds.1.en.html)).
- `cache=strict` (default since kernel 3.7) trusts cached data only under an oplock or lease; `none` never caches; `loose` caches more ([source](https://manpages.debian.org/trixie/cifs-utils/mount.cifs.8.en.html)).
- `actimeo=` caches attributes, default 1 second; changes on the server stay unseen until it expires ([source](https://manpages.debian.org/trixie/cifs-utils/mount.cifs.8.en.html)).
- `serverino` (default) uses the server's inode numbers; they may exceed 2^32 ([source](https://manpages.debian.org/trixie/cifs-utils/mount.cifs.8.en.html)).
- `mfsymlinks` stores symlinks as Minshall+French files ([source](https://manpages.debian.org/trixie/cifs-utils/mount.cifs.8.en.html)).
- `posix`/`unix` (default) enables Unix extensions with vers=1.0 or 3.1.1 and a server that has them; `nounix` turns off POSIX ACLs, locks, paths, symlinks and server uids/modes ([source](https://manpages.debian.org/trixie/cifs-utils/mount.cifs.8.en.html)).
- Samba's `smb3 unix extensions` defaults to `yes` ([source](https://www.samba.org/samba/docs/current/man-html/smb.conf.5.html)).

## System mount: server unreachable

- `soft` (default): calls return errors after limited retries, usually one ([source](https://manpages.debian.org/trixie/cifs-utils/mount.cifs.8.en.html), [source](https://docs.kernel.org/admin-guide/cifs/usage.html)).
- `hard`: calls hang until the server answers ([source](https://manpages.debian.org/trixie/cifs-utils/mount.cifs.8.en.html)).
- `echo_interval=` (default 60 s, 1 to 600) sets the idle echo; reconnect happens at twice that for an unresponsive server ([source](https://manpages.debian.org/trixie/cifs-utils/mount.cifs.8.en.html)).
- `resilienthandles` (SMB 2.1) and `persistenthandles` (SMB3) keep open files across reconnects when the server supports it ([source](https://manpages.debian.org/trixie/cifs-utils/mount.cifs.8.en.html)).

## System mount: boot and systemd

- A cifs line in fstab becomes a systemd `.mount` unit; network filesystems are ordered after the network, and `_netdev` forces that ([source](https://man7.org/linux/man-pages/man5/systemd.mount.5.html)).
- `nofail` lets boot go on without the mount ([source](https://man7.org/linux/man-pages/man5/systemd.mount.5.html)).
- `x-systemd.automount` creates an `.automount` unit that mounts on first access ([source](https://man7.org/linux/man-pages/man5/systemd.mount.5.html), [source](https://man7.org/linux/man-pages/man5/systemd.automount.5.html)).
- `RequiresMountsFor=<path>` in a service adds `Requires=` and `After=` on the mount units for that path ([source](https://man7.org/linux/man-pages/man5/systemd.unit.5.html)).

## Node on a mount

- Node's `fs` calls are ordinary system calls on the mount; the behaviours below are the kernel client's.
- rename(2) across two mounts fails with `EXDEV`, even for the same filesystem mounted twice ([source](https://man7.org/linux/man-pages/man2/rename.2.html)).
- The SMB2+ client renames with `ReplaceIfExists = 1` ([source](https://github.com/torvalds/linux/blob/master/fs/smb/client/smb2inode.c), [source](https://learn.microsoft.com/en-us/openspecs/windows_protocols/ms-fscc/52aa0b70-8094-4971-862d-79793f41e6a8)).
- When that rename fails with `EACCES` or `EEXIST`, the client unlinks the target and renames again, so for a moment the target is missing ([source](https://github.com/torvalds/linux/blob/master/fs/smb/client/inode.c)).
- inotify sees only changes made through this machine's VFS, not changes made on the server or by other clients ([source](https://man7.org/linux/man-pages/man7/inotify.7.html)).
- The cifs client has no fsnotify hook; server change notifications are only the `CIFS_IOC_NOTIFY` and `CIFS_IOC_NOTIFY_INFO` ioctls on a directory ([source](https://github.com/torvalds/linux/blob/master/fs/smb/client/ioctl.c), [source](https://github.com/torvalds/linux/blob/master/fs/smb/client/cifs_ioctl.h)).
- Both `flock` and `fcntl` locks on cifs go to the server as SMB byte-range locks, mandatory style unless Unix extensions give POSIX locks ([source](https://github.com/torvalds/linux/blob/master/fs/smb/client/file.c), [source](https://github.com/torvalds/linux/blob/master/fs/smb/client/cifsfs.c)).
- Windows byte-range locks are mandatory and can block reads and writes; `nobrl` sends no lock requests, `forcemandatorylock` sends only mandatory ones ([source](https://manpages.debian.org/trixie/cifs-utils/mount.cifs.8.en.html), [source](https://docs.kernel.org/admin-guide/cifs/usage.html)).

## Containers

- Docker's default capabilities leave out CAP_SYS_ADMIN; `--cap-add` or `--privileged` give it ([source](https://docs.docker.com/engine/containers/run/#runtime-privilege-and-linux-capabilities)).
- Docker's default seccomp profile blocks `mount`, which is gated by CAP_SYS_ADMIN ([source](https://docs.docker.com/engine/security/seccomp/)).
- The `docker-default` AppArmor profile has `deny mount,` ([source](https://github.com/moby/profiles/blob/main/apparmor/template.go)).
- A host mount bind-mounted into a container: bind propagation defaults to `rprivate`, so a share mounted on the host after the container started stays unseen unless the bind uses `rslave` or `rshared` ([source](https://docs.docker.com/engine/storage/bind-mounts/#configure-bind-propagation)).
- The `local` volume driver mounts a CIFS share with `--opt type=cifs --opt device=//host/share --opt o=addr=...,username=...,password=...`; `addr` is required when the device names a host rather than an IP ([source](https://docs.docker.com/engine/storage/volumes/#create-cifssamba-volumes)).
- The `local` driver calls the mount system call with the options unchanged ([source](https://docs.docker.com/engine/storage/volumes/#block-storage-devices)).
- The daemon resolves the `addr=` or device host name to an IP itself before mounting ([source](https://github.com/moby/moby/blob/master/daemon/volume/local/local_unix.go)).
- The daemon mounts the volume when a container first uses it and unmounts it after the last ([source](https://github.com/moby/moby/blob/master/daemon/volume/local/local.go)).
- The daemon masks `password=` in a failed mount's error message ([source](https://github.com/moby/moby/blob/master/daemon/volume/local/local_unix.go)).
- Compose passes `driver_opts` to the volume's driver ([source](https://docs.docker.com/reference/compose-file/volumes/)).

## Name rules

- Windows reserves `< > : " / \ | ?` and `*`, NUL and characters 1 to 31 in names ([source](https://learn.microsoft.com/en-us/windows/win32/fileio/naming-a-file)).
- Windows reserves the names CON, PRN, AUX, NUL, COM1 to COM9, LPT1 to LPT9 and the superscript-digit forms, also with any extension (`NUL.txt`) ([source](https://learn.microsoft.com/en-us/windows/win32/fileio/naming-a-file)).
- A name may not end in a space or a period for the Windows shell ([source](https://learn.microsoft.com/en-us/windows/win32/fileio/naming-a-file)).
- Windows names are case-insensitive; NTFS can be case-sensitive but isn't by default ([source](https://learn.microsoft.com/en-us/windows/win32/fileio/naming-a-file)).
- MAX_PATH is 260 characters; extended paths reach about 32,767; a component is commonly at most 255 ([source](https://learn.microsoft.com/en-us/windows/win32/fileio/maximum-file-path-limitation)).
- Samba's `case sensitive = auto` (default) lets the Linux client ask for case-sensitive lookups per request, and acts as `no` for Windows clients ([source](https://www.samba.org/samba/docs/current/man-html/smb.conf.5.html)).
- Samba's `mangled names = illegal` (default) shows names with characters illegal on NTFS under a mangled 8.3 name ([source](https://www.samba.org/samba/docs/current/man-html/smb.conf.5.html)).
- `mapchars` maps six reserved characters (not `\`) to the 0xF000 range; `mapposix` uses the Services for Unix mapping ([source](https://manpages.debian.org/trixie/cifs-utils/mount.cifs.8.en.html)).
- The kernel docs say `mapposix` is the default for SMB3 and is off when SMB 3.1.1 POSIX extensions are negotiated; the man page says `nomapchars` is the default ([source](https://docs.kernel.org/admin-guide/cifs/usage.html), [source](https://manpages.debian.org/trixie/cifs-utils/mount.cifs.8.en.html)).
- A file created with `mapchars` may not open on a mount without it ([source](https://manpages.debian.org/trixie/cifs-utils/mount.cifs.8.en.html)).

## Compared

| | Library in the service | System mount |
|---|---|---|
| Direct install needs | the npm package; `libsmbclient` for `@openinc/smb-client`, `smbclient` for `samba-client`, a compiler for `node-libsmb2` | `cifs-utils`; root mounts it via fstab or a `.mount` unit, or the setuid `mount.cifs` with an fstab `user` line |
| Compose install needs | the npm package in the image; the same native extras | a host mount bind-mounted in, or a `local` volume `type=cifs` the daemon mounts; mounting inside needs CAP_SYS_ADMIN plus seccomp and AppArmor relaxed |
| Root or capabilities | none | CAP_SYS_ADMIN for mount(2), or setuid `mount.cifs` |
| SMB versions | per library: 2.0.2/2.1 only (smb2 family) to 3.1.1 (`smb3-client`, `@winlinux/smb2`, libsmb2, libsmbclient) | 2.1 to 3.1.1 negotiated; 1.0 by `vers=` |
| Encryption | `smb3-client`, `@winlinux/smb2`, `@push.rocks/smartsamba`, libsmbclient, libsmb2 | `seal` |
| Streaming | per library (table above) | `fs.createReadStream` and `fs.createWriteStream` |
| Rename | SMB rename on the same share | rename(2) within the mount; `EXDEV` to local disk; replace may unlink first |
| Locks | none documented except smartsamba's owned share | `flock`/`fcntl` become SMB byte-range locks; `nobrl` |
| Change notifications | CHANGE_NOTIFY in `smb3-client` and the `@stifani/smb2` family | no inotify for remote changes; `CIFS_IOC_NOTIFY` ioctl |
| Credentials | in the service's own settings | `credentials=` file, fstab, Docker volume options, or `cifscreds` keyring |
| Server unreachable | the library's socket errors and timeouts | `soft`: errors after a retry; `hard`: hangs |

## Open facts

- Which `errno` a `soft` mount returns to Node while the server is down, and how long a call waits, on the kernels of Debian 12/13 and Ubuntu 22.04/24.04.
- Whether rename within one share replaces atomically on Samba and on Windows when the target exists and is not open.
- Whether `fs.watch` on a cifs mount reports anything at all, local or remote.
- Which Node libraries interoperate with Windows Server 2025 and Windows 11 24H2 signing, and with Samba shares that require encryption.
- How each library behaves on a dropped connection (reconnect, or a dead client object).
- Whether `docker volume inspect` shows a `type=cifs` volume's `password=`.
- Whether `--cap-add SYS_ADMIN` reaches the effective set of the Compose container's non-root uid 10001.
- Whether a `local` `type=cifs` volume mounts on a host without `cifs-utils` when `addr=` is an IP.
- Real throughput of each library against `mount.cifs` for large files.
