# Boardwalker on a private VM

This runs the personal library in a Linux VM with Docker. You and the people you choose reach it over Tailscale. It has no login of its own and does not use Supabase.

- **Who gets in:** The app answers only at its Tailscale address, and only for the Tailscale accounts on its list. Each person has their own boards, found by their Tailscale login. Boards are private until their owner shares them. Other programs and administrators on the VM are trusted, and can see everything.
- **What runs:** `deploy/vm/compose.yaml` runs the app and its own Postgres. The app's port is open only to the VM itself.
- **Where it lives:** Everything is in `/srv/apps/boardwalker` on the VM, except the database, which is the Docker volume `boardwalker_database`.

CI rehearses the install, access checks, backup, restore, update and rollback on each pull request. It does not cover Tailscale, macOS, iCloud or the iPhone.

## Install

### 1. On the Mac that is signed in to iCloud

Install [age](https://github.com/FiloSottile/age) 1.3 or later with `brew install age`. In a checkout of this repository:

```sh
umask 077
age-keygen -pq -o ~/boardwalker-age.key
sh deploy/mac/setup.sh key
```

The first command prints the **public** key, which starts with `age1pq1` and is about 2,000 characters long. It is a post-quantum hybrid key. The last prints an SSH public key. Both go to the VM.

Save the contents of `~/boardwalker-age.key` in your password manager, and keep another copy somewhere else. **Without it, no backup can be opened.** Never copy it to the VM or iCloud Drive. Delete the file once you have checked both copies.

### 2. In Tailscale

- Use Tailscale 1.106 or later on every device, so that connections between them use post-quantum key exchange.
- Turn on MagicDNS and HTTPS certificates. HTTPS publishes the app's full Tailscale name in public certificate logs.
- On the **Services** page, define a service named `boardwalker` on port 443. Its address is `https://boardwalker.TAILNET.ts.net`, separate from other apps on the VM. The VM must have a tag, such as `tag:home-server`.
- In the access rules, let the people you chose reach `svc:boardwalker` on port 443, and let only your own account reach the VM itself. Your Mac needs port 22 on the VM. Look for an older, broader rule that already allows more than this.
- Everyone must be a member of this tailnet. Services are not documented as shareable with people on other tailnets.

### 3. On the VM

Take the two image values from the summary of the latest **Private VM rehearsal** run on `implementation`. If the package is private, first run `sudo docker login ghcr.io` with a GitHub token that has only `read:packages`.

The scripts find Docker whether it runs system-wide or as an ordinary user (rootless). With rootless Docker, run `export DOCKER_HOST=unix:///run/user/$(id -u)/docker.sock` first, and use `sudo -E docker` in the three commands below.

Lima forwards the VM's local ports to the Mac it runs on. Any account there could then reach the app without Tailscale and claim to be someone on the list. Before installing, turn that off with an `ignore: true` rule for every port in the VM's `portForwards`.

```sh
APP='ghcr.io/parkerduff/boardwalker@sha256:...'
PG='postgres@sha256:...'
id=$(sudo docker create "$APP")
sudo docker cp "$id:/app/deploy/vm" ./boardwalker-setup
sudo docker rm "$id"
sudo ./boardwalker-setup/setup.sh 'https://boardwalker.TAILNET.ts.net' 'YOU@example.com,PARTNER@example.com' \
  "$APP" "$PG" 'age1pq1...' 'ssh-ed25519 ... boardwalker-backup'
```

Use the logins shown in the Tailscale admin console, separated by commas with no spaces. Put yourself first. The script starts the app, makes a first backup and turns on a nightly one at 03:15. It prints the VM's host key for step 4.

Then put it on its Tailscale address, and approve the VM as its host on the **Services** page if asked:

```sh
sudo tailscale serve --service=svc:boardwalker --https=443 127.0.0.1:3000
```

Do not use `tailscale funnel`, which is public. Open the address on the Mac and on a phone using mobile data. Then check that it does **not** open for:

- a device with Tailscale off
- a Tailscale account that is not on the list

If everyone gets an empty 403 page, Tailscale is not passing on who is asking. Stop there. Devices with a tag are refused for the same reason, because a tag is not a person.

### Change who can open it

```sh
sudo /srv/apps/boardwalker/bin/people.sh                         # show the list
sudo /srv/apps/boardwalker/bin/people.sh 'YOU@example.com,NEW@example.com'
```

This replaces the whole list. Change the Tailscale access rule to match.

- **A library from before people had their own accounts goes to the first person on the list**, the first time the updated app starts. Changing the order later does not move it.
- Someone taken off the list cannot open anything. What they shared stays shared, and their boards return if you add them again.
- An account belongs to one Tailscale login. Someone who changes their login starts with an empty library.

### Sharing a board

| | Who can open it |
|---|---|
| **Private** | You and the people you invite |
| **Public** | Everyone on the list |
| **Link only** | Anyone on the list who has the link |

Nothing here is open to people outside the list. In a board's **Share** menu, the owner can also let chosen people add tiles. They can edit and take back only their own tiles. The owner can remove any tile from the board, but cannot edit other people's. Private notes stay private to whoever wrote them.

### 4. Back on the Mac

```sh
sh deploy/mac/setup.sh enable VM-TAILSCALE-IP 'ssh-ed25519 VM-HOST-KEY'
```

This copies the first backup to **iCloud Drive > Boardwalker Backups**, then repeats every day at 9:00 or when the Mac next wakes. The daily copy is made by a small app, **Boardwalker Backup**. Allow it to use iCloud Drive when macOS asks. Then check the log that the command names: the last line should say `copied 0 new files`, with no errors above it. If macOS did not ask, add the app under **Privacy & Security > Full Disk Access**.

## Backups

- Each nightly backup is restored into a scratch database and its photos are checked before it is kept.
- The VM and iCloud each keep 7 daily, 4 weekly and 6 monthly database copies. Each photo is stored once and never removed, even after you delete it in the app.
- The VM holds only the public key, so it cannot open its own backups. The Mac's SSH key can only list and read the encrypted files.
- The Mac shows a notification when its newest copy is over 3 days old. iCloud's own upload is not checked, so look in Finder now and then.
- iCloud Drive syncs deletions. Deleting the folder on one device deletes it everywhere.

### Restore

Do this once before relying on the library. It needs Docker and `age`, and makes a new library beside the current one.

```sh
deploy/restore.sh "$HOME/Library/Mobile Documents/com~apple~CloudDocs/Boardwalker Backups" \
  db/daily/NAME.tar.age /path/to/age.key ./restored 'https://boardwalker.TAILNET.ts.net' 'YOU@example.com'
```

It checks that every photo is present and that the database matches the backup, then starts the app on port 3100. Download the folder in Finder first if macOS has moved it to the cloud.

## Update and roll back

```sh
sudo /srv/apps/boardwalker/bin/deploy.sh 'ghcr.io/parkerduff/boardwalker@sha256:...'
sudo /srv/apps/boardwalker/bin/deploy.sh --rollback
```

An update first runs the new version on a temporary copy of the library. If that works, it makes a backup, stops the app, applies database changes and starts the new version. A rollback changes only the app, so use it only when the database changes in between just added things. Otherwise restore the backup made before the update. **Versions from before accounts show one shared library to everyone on the list**, so before rolling back that far, set the list to yourself. Only the current and previous images are kept. The VM keeps the last 5 backups made before an update, apart from the daily ones. Never run `docker compose down -v`, which deletes the library.

### Automatic updates

```sh
sudo /srv/apps/boardwalker/bin/auto-update.sh on       # or off, or status
```

Every 15 minutes, the VM looks at the newest commit on `implementation`. It installs it only when every GitHub check has passed and the trial has worked. GitHub has no access to the VM.

- **Anything merged goes live.** Protect the branch if other people or agents can merge.
- An update that changes the database waits for you. Install it with `deploy.sh`.
- If the trial fails, nothing changes. If the live version then fails to start, the previous one returns.
- After you roll back, that version is not installed again. The next commit is.
- The Mac's daily backup job shows a notification when an update failed or is waiting.

## Logs

```sh
sudo docker logs --since 1h boardwalker-app-1
```

With rootless Docker, use `sudo -E docker` after setting `DOCKER_HOST` as above. A failed link save is logged with the site and the reason. The last 50 MB is kept.

## Save from an iPhone

With Tailscale on, a Shortcut can use **Get Contents of URL** with `https://boardwalker.TAILNET.ts.net/api/tiles`, as in the hosted section of [CAPTURE.md](../CAPTURE.md). No API key is needed. The SSH shortcut there is for the macOS install, not this one.
