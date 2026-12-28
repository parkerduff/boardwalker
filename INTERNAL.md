# Run Boardwalker on your Mac Mini

Use this for **Internal**, a single-user library on the Mac. It runs on loopback without login. Anyone using the Mac can open it. Keep port 3000 private. Use a dedicated macOS account, enable FileVault and keep development agents out of that account. A process with your account or Docker privileges can alter local releases and backups.

This installs a new library. The manual launcher uses a separate database and directory. If you already saved photos there, keep using the [manual instructions](README.md#manual-personal-launcher) until you have migrated them. Stop other servers on port 3000.

## First install

Install Git, Node.js 24 with npm and Docker Desktop. Start Docker Desktop and enable its login startup. Use a trusted commit from the implementation branch that passed the Personal release rehearsal and your Supabase Testing checks. The command below prints the commit for comparison.

```sh
git clone --branch implementation https://github.com/parkerduff/boardwalker.git ~/boardwalker-internal
cd ~/boardwalker-internal
git log -1 --oneline
```

If this is the tested commit, run the following. To select a different tested release, replace the first line with its full SHA, e.g. `release=...`.

```sh
release=$(git rev-parse HEAD)
git switch --detach "$release"
npm run internal -- install "$release"
npm run internal -- enable
npm run internal -- status
```

Open [your library](http://127.0.0.1:3000/dashboard) on the Mac. Save one photo to a board and run `npm run internal -- backup`. Reopen the board after the service restarts. The backup command verifies the dump in a throwaway Postgres instance and checks image variants. Set up the protected copy below before relying on this library.

The Mac loads two LaunchAgents at login. One starts the app and restarts it after a crash or maintenance. The other backs up at 03:15 local time. Leave the user logged in and Docker running. A logged-out Mac can miss a backup. After moving Node or installing Restic in a new PATH, rerun `npm run internal -- enable`. For foreground use, skip enable and run `npm run internal -- serve` again after each maintenance window.

## Release a change

1. Let agents develop in disposable checkouts with Testing credentials only. GitHub Actions rehearses Personal installation, upload, backup, corruption detection and upgrade on a temporary Ubuntu runner. Run the same commit on the separate Testing Supabase project to check authentication, sharing and Storage.
2. Review the migration diff and test results. Use the exact tested SHA. The Mac builds and runs the selected code with your account privileges. Only use trusted commits.
3. Run these commands from the clean deployment checkout, replacing the value in angle brackets.

```sh
cd ~/boardwalker-internal
git fetch origin implementation
release='<tested full commit SHA>'
git diff HEAD "$release" -- prisma/migrations
git switch --detach "$release"
npm run internal -- deploy "$release"
npm run internal -- status
```

The running app uses its own copy of the source. Deployment installs locked dependencies, checks types and lint, runs unit and integration tests against a disposable database, and builds Personal while the old app remains available. It then pauses writes, snapshots PostgreSQL and images, restores into an independent volume and image directory, verifies migration history, and applies pending migrations there. It compares board, tile, placement, asset and media counts, checks variant sizes and probes the dashboard, boards API and a thumbnail when available. Deliberate count changes require a reviewed change to these checks.

A successful probe switches the current symlink atomically. Launchd restarts the service. Check a recent photo and its caption after activation. A failure before activation leaves the previous release selected. A failure after activation requires operator review because new writes may have arrived. Keep Hosted Production on its own Supabase project. Promote the same commit and migration history separately to that project. No Mac command publishes code to Supabase or copies library data between environments.

## Protect the backups

The managed directory is `~/.boardwalker-internal`. Each dated directory under `backups` contains a database dump, images and a checksum manifest. Ignore incomplete `.partial` directories. Application credentials are regenerated during recovery. Store snapshots privately. Local snapshots alone can be deleted by your Mac account.

For encrypted offsite copies, install Restic and initialize a dedicated repository on a separate machine or account. For example, use a [Restic REST server in append-only mode](https://github.com/restic/rest-server#append-only-mode) over HTTPS. Keep deletion, retention and administrator access off the Mac. Save the repository password and recovery credentials in a separate password manager. Test that the Mac account cannot delete existing snapshots. See [Restic repository setup](https://restic.readthedocs.io/en/stable/030_preparing_a_new_repo.html).

Create `~/.boardwalker-internal/offsite.env` with permissions 600 and absolute paths. Supply the real repository and credentials privately. Use a password file readable only by the Mac account.

```dotenv
RESTIC_REPOSITORY=rest:https://backup.example.com/boardwalker/
RESTIC_PASSWORD_FILE=/Users/yourname/.config/boardwalker/restic-password
RESTIC_REST_USERNAME=boardwalker
RESTIC_REST_PASSWORD=replace-locally
```

Run `npm run internal -- backup` and check `npm run internal -- status`. Once configured, a failed Restic upload blocks activation. The app never prunes backups. Budget space for the old and new releases, two database volumes, the snapshot and future daily copies. APFS can share unchanged blocks. Check free space and Docker Desktop disk usage regularly. Use a separate administrator for offsite retention. Test a restore before manually archiving older local copies.

## Restore or roll back

For a code regression with compatible migrations, deploy the previous tested SHA with the current deployment tool. This keeps newer saves. The tool rejects missing or modified applied migrations.

For data recovery, select a dated local snapshot, or restore one with Restic from a trusted repository into an empty directory. Use an authorized recovery shell with the Restic environment configured.

```sh
restic snapshots --tag boardwalker-internal
restic restore "SNAPSHOT_ID" --target ~/boardwalker-restore
```

Use the directory containing manifest.json as the snapshot. Read the commit from the manifest and fetch that revision. Verify the copy first. Recovery intentionally returns the live library to the snapshot date. Later changes remain in the previous release and its pre-recovery backup.

```sh
snapshot="$HOME/boardwalker-restore"
release=$(node -p 'require(process.argv[1]).commit' "$snapshot/manifest.json")
npm run internal -- verify "$snapshot"
npm run internal -- recover "$release" "$snapshot"
```

If the current Postgres container is unavailable, verify the saved snapshot and run `npm run internal -- recover "$release" "$snapshot" --offline`. This emergency path skips the pre-recovery backup and leaves the old release and its Docker resources in place.

On a replacement Mac with an empty managed directory, use `npm run internal -- install "$release" "$snapshot"` followed by `npm run internal -- enable`. This also works from a clean macOS account if the old database cannot start. Verify recent photos, boards, captions and originals before retiring the damaged copy.

## Troubleshooting

Check `npm run internal -- status` for the active SHA, container name and latest backup. Inspect `serve.log` and `backup.log` under the managed directory. If Docker is unavailable, start it and retry. An interrupted operation can leave lock files named `operation`, `maintenance` or `serving`. Each records a PID. Confirm the corresponding process and any child app or backup process have stopped before removing a stale lock. Preserve the current symlink, release directories and Docker volumes. Avoid Docker volume pruning.
