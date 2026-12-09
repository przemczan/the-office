# The local disk from Node on Linux

Question: what do Node 22 and Linux give a service that keeps files on the local disk, and where are their limits?

Facts only, checked 2026-12-09 against Node v22.23 docs and man-pages. `fs` below is `node:fs`; `fsp` is `node:fs/promises`.

## List

- `fsp.readdir(path, { withFileTypes: true })` returns `Dirent` objects, so the entry type needs no extra stat. ([source](https://nodejs.org/docs/latest-v22.x/api/fs.html#fspromisesreaddirpath-options))
- `fsp.readdir` reads the whole folder into one array. ([source](https://nodejs.org/docs/latest-v22.x/api/fs.html#fspromisesreaddirpath-options))
- `fsp.opendir(path)` returns an `fs.Dir` that is an async iterator, so a large folder is read entry by entry. ([source](https://nodejs.org/docs/latest-v22.x/api/fs.html#fspromisesopendirpath-options), [Dir](https://nodejs.org/docs/latest-v22.x/api/fs.html#class-fsdir))
- `opendir` takes a `bufferSize` option (default 32), the entries buffered internally on each read. ([source](https://nodejs.org/docs/latest-v22.x/api/fs.html#fspromisesopendirpath-options))
- `readdir` and `opendir` accept `recursive: true`; the order of a recursive listing is not documented. ([source](https://nodejs.org/docs/latest-v22.x/api/fs.html#fspromisesreaddirpath-options))
- The order of entries is unspecified: POSIX readdir returns them in no particular order. ([source](https://man7.org/linux/man-pages/man3/readdir.3.html))
- The same holds for the `getdents` system call under it. ([source](https://man7.org/linux/man-pages/man2/getdents.2.html))
- `.` and `..` are not returned by Node's `readdir`. ([source](https://nodejs.org/docs/latest-v22.x/api/fs.html#fspromisesreaddirpath-options))

## Stat

- `fsp.stat` follows symlinks; `fsp.lstat` describes the link itself. ([source](https://nodejs.org/docs/latest-v22.x/api/fs.html#fspromiseslstatpath-options))
- `Stats` has `size`, `mtime`, `atime`, `ctime`, `birthtime`, `ino`, `mode`, `uid`, `gid`, `dev`, `nlink`, each also as `...Ms` (and `...Ns` with bigint). ([source](https://nodejs.org/docs/latest-v22.x/api/fs.html#class-fsstats))
- `{ bigint: true }` returns `BigInt` fields, adding nanosecond fields such as `mtimeNs`. ([source](https://nodejs.org/docs/latest-v22.x/api/fs.html#class-fsbigintstats))
- `birthtime` is documented as "not reliable" on some systems and may be the change time or epoch 0 where the filesystem does not record it. ([source](https://nodejs.org/docs/latest-v22.x/api/fs.html#statsbirthtime))
- On Linux the creation time comes from the `statx` system call (`btime`); `stat(2)` itself has no creation time. ([source](https://man7.org/linux/man-pages/man2/statx.2.html))
- `ctime` is the last inode change (a rename or chmod moves it), not a creation time. ([source](https://man7.org/linux/man-pages/man7/inode.7.html))
- `ino` is unique only within one filesystem (`dev`). ([source](https://man7.org/linux/man-pages/man7/inode.7.html))
- `fsp.statfs(path)` returns `bsize`, `blocks`, `bfree`, `bavail`; added in v19.6.0 and v18.15.0. `bavail` is the space for non-privileged users. ([source](https://nodejs.org/docs/latest-v22.x/api/fs.html#fspromisesstatfspath-options))
- A symlink is followed by `open`, `stat` and `readdir` of the path unless the call is an `lstat`-style one; `fsp.realpath` resolves the whole chain. ([source](https://nodejs.org/docs/latest-v22.x/api/fs.html#fspromisesrealpathpath-options), [symlink(7)](https://man7.org/linux/man-pages/man7/symlink.7.html))

## Stream

- `fs.createReadStream(path, { start, end })` reads an inclusive byte range; `start` and `end` are both inclusive. ([source](https://nodejs.org/docs/latest-v22.x/api/fs.html#fscreatereadstreampath-options))
- Its `highWaterMark` defaults to 64 KiB for file streams. ([source](https://nodejs.org/docs/latest-v22.x/api/fs.html#fscreatereadstreampath-options))
- `fs.createWriteStream(path, { flags, start })` defaults to flag `'w'`; `start` allows writing past the beginning, which needs flag `'r+'`. ([source](https://nodejs.org/docs/latest-v22.x/api/fs.html#fscreatewritestreampath-options))
- `pipeline` from `node:stream/promises` joins streams, passes errors and destroys all streams on failure. ([source](https://nodejs.org/docs/latest-v22.x/api/stream.html#streampipelinesource-transforms-destination-options))
- `fsp.open` returns a `FileHandle`; it has `read`, `write`, `sync`, `datasync`, `stat`, `truncate`, `createReadStream`, `createWriteStream`, `readableWebStream`. ([source](https://nodejs.org/docs/latest-v22.x/api/fs.html#class-filehandle))
- A `FileHandle` that is not closed is closed on garbage collection with a warning; the docs say to close it explicitly. ([source](https://nodejs.org/docs/latest-v22.x/api/fs.html#class-filehandle))

## Write safely

- `fs.rename` is `rename(2)`; where `newpath` exists it is replaced atomically, so no reader sees a missing target. ([source](https://man7.org/linux/man-pages/man2/rename.2.html))
- That atomicity is within one filesystem; a temp file in the same folder as the target is on the same filesystem. ([source](https://man7.org/linux/man-pages/man2/rename.2.html))
- `filehandle.sync()` is `fsync(2)`: it flushes the file's data and metadata to the device. ([source](https://nodejs.org/docs/latest-v22.x/api/fs.html#filehandlesync), [fsync(2)](https://man7.org/linux/man-pages/man2/fsync.2.html))
- fsync of a file does not guarantee its directory entry is durable; fsync of the directory is also needed. ([source](https://man7.org/linux/man-pages/man2/fsync.2.html))
- A directory can be opened read-only with `fsp.open(dir, 'r')` and then `sync()`ed on Linux. ([source](https://nodejs.org/docs/latest-v22.x/api/fs.html#fspromisesopenpath-flags-mode), [fsync(2)](https://man7.org/linux/man-pages/man2/fsync.2.html))
- Flag `'wx'` is `O_CREAT|O_EXCL`: open fails with `EEXIST` if the path exists, as one atomic step. ([source](https://nodejs.org/docs/latest-v22.x/api/fs.html#file-system-flags), [open(2)](https://man7.org/linux/man-pages/man2/open.2.html))
- `O_EXCL` on NFS is reliable only since NFSv3 and Linux 2.6; local filesystems are not affected. ([source](https://man7.org/linux/man-pages/man2/open.2.html))
- `fs.copyFile(src, dest, mode)` with `COPYFILE_EXCL` fails if `dest` exists. ([source](https://nodejs.org/docs/latest-v22.x/api/fs.html#fscopyfilesrc-dest-mode-callback))
- `COPYFILE_FICLONE` tries a copy-on-write reflink and falls back to a normal copy; `COPYFILE_FICLONE_FORCE` fails instead of falling back. ([source](https://nodejs.org/docs/latest-v22.x/api/fs.html#fscopyfilesrc-dest-mode-callback))
- Reflink needs a filesystem that supports it (btrfs, XFS with reflink); ext4 does not. ([source](https://man7.org/linux/man-pages/man2/ioctl_ficlone.2.html))
- `copyFile` makes no atomicity promise: a failure can leave a partial `dest`. ([source](https://nodejs.org/docs/latest-v22.x/api/fs.html#fscopyfilesrc-dest-mode-callback))

## Move and rename

- `rename(2)` fails with `EXDEV` when old and new paths are not on the same mounted filesystem. ([source](https://man7.org/linux/man-pages/man2/rename.2.html))
- The man page: Linux lets one filesystem be mounted at several points, but `rename()` does not work across different mount points, even if the same filesystem is mounted on both. ([source](https://man7.org/linux/man-pages/man2/rename.2.html))
- A directory can be renamed over an existing directory only if that one is empty (`ENOTEMPTY` or `EEXIST` otherwise). ([source](https://man7.org/linux/man-pages/man2/rename.2.html))
- A directory cannot replace a non-directory (`ENOTDIR`) and a non-directory cannot replace a directory (`EISDIR`). ([source](https://man7.org/linux/man-pages/man2/rename.2.html))
- Renaming a directory into its own subtree fails with `EINVAL`. ([source](https://man7.org/linux/man-pages/man2/rename.2.html))
- `renameat2(2)` has `RENAME_NOREPLACE` (fail with `EEXIST` if the target exists) and `RENAME_EXCHANGE`. ([source](https://man7.org/linux/man-pages/man2/rename.2.html))
- The `fs` docs list no `renameat2` flags; `fs.rename` takes only two paths. ([source](https://nodejs.org/docs/latest-v22.x/api/fs.html#fsrenameoldpath-newpath-callback))
- `fs.link(existing, new)` fails with `EEXIST` if `new` exists, which gives a no-replace create for a second name of a file; it cannot link across filesystems (`EXDEV`). ([source](https://nodejs.org/docs/latest-v22.x/api/fs.html#fslinkexistingpath-newpath-callback), [link(2)](https://man7.org/linux/man-pages/man2/link.2.html))
- `fs.cp` (recursive copy) is stable since v22.3.0; before that it was experimental. ([source](https://nodejs.org/docs/latest-v22.x/api/fs.html#fscpsrc-dest-options-callback))
- `fs.cp` has `recursive`, `force`, `errorOnExist`, `preserveTimestamps`, `dereference`, `filter` and `mode` options. ([source](https://nodejs.org/docs/latest-v22.x/api/fs.html#fscpsrc-dest-options-callback))
- A move across filesystems has no system call: it is a copy followed by a delete. ([source](https://man7.org/linux/man-pages/man2/rename.2.html))

## Delete

- `fsp.unlink` removes a name of a file or symlink; it does not remove a directory. ([source](https://nodejs.org/docs/latest-v22.x/api/fs.html#fspromisesunlinkpath), [unlink(2)](https://man7.org/linux/man-pages/man2/unlink.2.html))
- `fsp.rmdir` removes only an empty directory; `recursive` on `rmdir` is deprecated. ([source](https://nodejs.org/docs/latest-v22.x/api/fs.html#fspromisesrmdirpath-options))
- `fsp.rm(path, { recursive, force })` removes files and, with `recursive`, folders; `force` ignores a missing path. ([source](https://nodejs.org/docs/latest-v22.x/api/fs.html#fspromisesrmpath-options))
- `rm` has `maxRetries` and `retryDelay` options, used for `EBUSY`, `EMFILE`, `ENFILE`, `ENOTEMPTY`, `EPERM`. ([source](https://nodejs.org/docs/latest-v22.x/api/fs.html#fspromisesrmpath-options))
- If a name is removed while a process holds the file open, the file is kept until the last descriptor closes, then freed. ([source](https://man7.org/linux/man-pages/man2/unlink.2.html))
- Deleting needs write permission on the containing folder, not on the file. ([source](https://man7.org/linux/man-pages/man2/unlink.2.html))

## Large uploads

- Node sets no file size limit; the limit is the filesystem's. ([source](https://nodejs.org/docs/latest-v22.x/api/fs.html#fscreatewritestreampath-options))
- ext4 with 4 KiB blocks: maximum file size 16 TiB. ([source](https://docs.kernel.org/filesystems/ext4/blocks.html))
- A stream reads the source in `highWaterMark` chunks, so memory use does not grow with file size when `pipeline` applies backpressure. ([source](https://nodejs.org/docs/latest-v22.x/api/stream.html#streampipelinesource-transforms-destination-options))
- A write can fail with `ENOSPC` (disk full) or `EDQUOT` (user quota) part-way. ([source](https://man7.org/linux/man-pages/man2/write.2.html))
- `statfs` `bavail * bsize` is the free space for the service user at the time of the call. ([source](https://nodejs.org/docs/latest-v22.x/api/fs.html#fspromisesstatfspath-options))

## Locks

- Node has no file-lock API; the request to add `flock` to `fs` is nodejs/node issue 122, closed without it being added. ([source](https://github.com/nodejs/node/issues/122))
- `flock(2)` places an advisory lock on a whole open file; it binds to the open file description and is released when all duplicates close. ([source](https://man7.org/linux/man-pages/man2/flock.2.html))
- `fcntl(2)` POSIX record locks (`F_SETLK`) lock byte ranges, belong to the process, and are dropped when the process closes any descriptor for the file. ([source](https://man7.org/linux/man-pages/man2/F_SETLK.2const.html))
- `fcntl` open file description locks (`F_OFD_SETLK`) lock byte ranges and belong to the open file description, not the process. ([source](https://man7.org/linux/man-pages/man2/F_OFD_SETLK.2const.html))
- Advisory locks bind only processes that also ask for the lock; a process that ignores them can read and write. ([source](https://man7.org/linux/man-pages/man2/flock.2.html))
- Mandatory locking is not supported at all from Linux 5.15; from 4.5 it was a build option. ([source](https://man7.org/linux/man-pages/man2/F_SETLK.2const.html), [commit](https://git.kernel.org/linus/f7e33bdbd6d1))
- `flock` and `fcntl` locks are released by the kernel when the process dies. ([source](https://man7.org/linux/man-pages/man2/flock.2.html))
- `proper-lockfile` 4.1.2: lock is a `mkdir` of `<file>.lock`, with stale detection by touching its mtime; it covers other processes. Latest release 2021-01-25; npm entry last modified 2022-06-24; GitHub repo last pushed 2023-10-25, not archived. ([source](https://www.npmjs.com/package/proper-lockfile), [repo](https://github.com/moxystudio/node-proper-lockfile))
- `proper-lockfile` docs state that its `mkdir` lock is atomic, also on network filesystems. ([source](https://github.com/moxystudio/node-proper-lockfile#readme))
- `fs-ext` 2.1.1 (2024-11-04): native addon exposing `flock`, `fcntl`, `seek`, `utimes` for `fs` descriptors; needs a build (node-gyp); covers other processes. GitHub repo last pushed 2026-12-01, not archived. ([source](https://www.npmjs.com/package/fs-ext), [repo](https://github.com/baudehlo/node-fs-ext))
- `os-lock` 2.0.0 (2021-11-23): "Cross-platform file locking/unlocking"; lists `flock` and `LockFileEx`; covers other processes. ([source](https://www.npmjs.com/package/os-lock), [repo](https://github.com/mohd-akram/os-lock))
- Advisory locks taken through `flock` or `fcntl` are seen by every process on the machine; a lock kept in a process's own memory (such as a map of promises per path) is seen by that process alone. ([source](https://man7.org/linux/man-pages/man2/flock.2.html))
- `O_EXCL` create (`'wx'`) and `mkdir` are atomic across processes on a local filesystem. ([source](https://man7.org/linux/man-pages/man2/open.2.html), [mkdir(2)](https://man7.org/linux/man-pages/man2/mkdir.2.html))

## Change notifications

- `fs.watch` uses inotify on Linux. ([source](https://nodejs.org/docs/latest-v22.x/api/fs.html#fswatchfilename-options-listener))
- The `recursive` option on Linux was added in v19.1.0 (earlier it was macOS and Windows only). ([source](https://nodejs.org/docs/latest-v22.x/api/fs.html#fswatchfilename-options-listener))
- `fs.watch` events are `rename` and `change`; the `filename` argument is not always provided. ([source](https://nodejs.org/docs/latest-v22.x/api/fs.html#caveats))
- inotify is not recursive itself; a watch is set per directory. ([source](https://man7.org/linux/man-pages/man7/inotify.7.html))
- inotify limits: `/proc/sys/fs/inotify/max_user_watches`, `max_user_instances`, `max_queued_events`; hitting the watch limit gives `ENOSPC`. ([source](https://man7.org/linux/man-pages/man7/inotify.7.html))
- If the event queue overflows, an `IN_Q_OVERFLOW` event is generated and events are lost. ([source](https://man7.org/linux/man-pages/man7/inotify.7.html))
- inotify reports only changes made through the local kernel; it does not see changes on network filesystems made elsewhere. ([source](https://man7.org/linux/man-pages/man7/inotify.7.html))
- Node's docs list the same limits as caveats: availability depends on the platform and filesystem. ([source](https://nodejs.org/docs/latest-v22.x/api/fs.html#availability))

## Name rules on Linux

- A file name is a byte string; every byte is allowed except `/` and NUL. ([source](https://man7.org/linux/man-pages/man7/path_resolution.7.html))
- `.` and `..` are reserved names for the folder and its parent. ([source](https://man7.org/linux/man-pages/man7/path_resolution.7.html))
- `NAME_MAX` is 255 bytes per component on ext4 and XFS; it counts bytes, so a 4-byte UTF-8 character uses 4. ([source](https://man7.org/linux/man-pages/man3/pathconf.3.html), [ext4](https://docs.kernel.org/filesystems/ext4/directory.html))
- `PATH_MAX` is 4096 bytes for a path passed to a system call, including the terminating NUL. ([source](https://man7.org/linux/man-pages/man7/path_resolution.7.html), [limits.h](https://man7.org/linux/man-pages/man0/limits.h.0p.html))
- Linux filesystems are case-sensitive by default: `a.txt` and `A.TXT` are two files. ([source](https://docs.kernel.org/admin-guide/ext4.html))
- ext4 has an optional per-directory case-insensitive mode (`casefold`) since Linux 5.2. ([source](https://docs.kernel.org/admin-guide/ext4.html), [Linux 5.2](https://kernelnewbies.org/Linux_5.2))
- The kernel stores names as given and applies no Unicode normalization: NFC and NFD forms of one name are two names, unless casefold is on. ([source](https://man7.org/linux/man-pages/man7/path_resolution.7.html), [casefold](https://docs.kernel.org/admin-guide/ext4.html))
- Node encodes a string path as UTF-8; a path of bytes that are not valid UTF-8 must be passed as a `Buffer`. ([source](https://nodejs.org/docs/latest-v22.x/api/fs.html#file-paths))
- `readdir` with `encoding: 'buffer'` returns names as `Buffer`; the default `'utf8'` turns invalid bytes into U+FFFD, losing the original name. ([source](https://nodejs.org/docs/latest-v22.x/api/fs.html#fspromisesreaddirpath-options))

## Permissions and ownership

- A new file is owned by the effective user and group of the process that creates it (the group may come from a setgid folder). ([source](https://man7.org/linux/man-pages/man2/open.2.html))
- The requested mode is masked by the process umask: `mode & ~umask`. `fs` `mode` options default to `0o666` for files and `0o777` for folders before the umask. ([source](https://man7.org/linux/man-pages/man2/umask.2.html), [Node](https://nodejs.org/docs/latest-v22.x/api/fs.html#fspromisesopenpath-flags-mode))
- Creating, deleting or renaming an entry needs write and execute permission on the containing folder. ([source](https://man7.org/linux/man-pages/man7/path_resolution.7.html), [rename(2)](https://man7.org/linux/man-pages/man2/rename.2.html))
- A folder the service is given must be writable by the user the service runs as; the path check is by the process's uid and gids. ([source](https://man7.org/linux/man-pages/man7/credentials.7.html))
- `fsp.access(path, W_OK)` checks the real uid, and is documented as open to race conditions; opening and handling `EACCES` is the documented alternative. ([source](https://nodejs.org/docs/latest-v22.x/api/fs.html#fspromisesaccesspath-mode))

## Summary

| Operation | Node API | Atomic? | Notes |
| --- | --- | --- | --- |
| List | `readdir`, `opendir` | no | order unspecified; `opendir` streams |
| Stat | `stat`, `lstat` | n/a | `birthtime` can be missing |
| Read a range | `createReadStream({start,end})` | no | both ends inclusive |
| Write a file | `createWriteStream`, `FileHandle.write` | no | a failure leaves a partial file |
| Replace a file | write temp, `sync`, `rename` | yes (rename) | same filesystem only |
| Make durable | `FileHandle.sync` on file and folder | n/a | fsync of the file, then of the folder |
| Create if absent | `open` with `'wx'` | yes | `EEXIST` |
| Copy | `copyFile`, `COPYFILE_EXCL` | no | `FICLONE` is a reflink on btrfs/XFS |
| Move | `rename` | yes | `EXDEV` across mount points |
| Move, no replace | none in Node; `link` + `unlink` | no | `renameat2` flag not exposed |
| Delete | `unlink`, `rm`, `rmdir` | per entry | open file survives until closed |
| Lock | none in Node; `flock` via addon, lockfile via `mkdir` | yes | advisory only |
| Watch | `fs.watch` | n/a | inotify, limits apply |

## Open facts

- Whether `fs.rename` through Node's libuv uses `renameat2` or plain `rename`: not in Node's docs; needs a read of libuv or a strace.
- That Node's `Stats.birthtime` on Linux comes from `statx` (libuv): not in the Node docs; needs a read of libuv or a test on ext4, XFS and btrfs.
- That `fs.watch` with `recursive` on v22.23 handles folders created after the watch starts: needs a test.
- The exact `filename` behaviour of `fs.watch` for non-UTF-8 names: needs a test.
- Whether a directory `fsp.open(dir, 'r')` plus `sync()` works on every target filesystem (overlayfs in containers): needs a test.
- `NAME_MAX` and `PATH_MAX` on the filesystems under a user-named folder (NFS, FUSE, ntfs-3g, exFAT mounts): differ per filesystem; needs `pathconf` on the real mount.
- Behaviour of `rename` and `flock` on a user-named folder that is a network or FUSE mount: needs a test.
