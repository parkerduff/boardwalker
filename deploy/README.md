# Boardwalker on a private VM

This runs the personal library in a Linux VM with Docker. One person reaches it over Tailscale. It has no login of its own and does not use Supabase.

- **Who gets in:** The app answers only at its Tailscale address, and only for the Tailscale account named at setup. That person can view, change and delete everything. Other programs and administrators on the VM are trusted.
- **What runs:** `deploy/vm/compose.yaml` runs the app and its own Postgres. The app's port is open only to the VM itself.
- **Where it lives:** Everything is in `/srv/apps/boardwalker` on the VM, except the database, which is the Docker volume `boardwalker_database`.

CI rehearses the install, access checks, backup, restore, update and rollback on each pull request. It does not cover Tailscale, macOS, iCloud or the iPhone.

## Install

### 1. On the Mac that is signed in to iCloud

Install [age](https://github.com/FiloSottile/age) with `brew install age`. In a checkout of this repository:

```sh
umask 077
age-keygen -o ~/boardwalker-age.key
sh deploy/mac/setup.sh key
```

The first command prints the **public** key, which starts with `age1`. The last prints an SSH public key. Both go to the VM.

Save the contents of `~/boardwalker-age.key` in your password manager, and keep another copy somewhere else. **Without it, no backup can be opened.** Never copy it to the VM or iCloud Drive. Delete the file once you have checked both copies.

### 2. In Tailscale

- Turn on MagicDNS and HTTPS certificates. HTTPS publishes the VM's full Tailscale name in public certificate logs.
- Check that your access rules let only you reach port 443 on the VM, and that your Mac can reach port 22.

### 3. On the VM

Take the two image values from the summary of the latest **Private VM rehearsal** run on `implementation`. The first time, the package must be made public in its GitHub settings, or the VM needs a login to download it. It contains only the code in this public repository.

```sh
APP='ghcr.io/parkerduff/boardwalker@sha256:...'
PG='postgres@sha256:...'
id=$(sudo docker create "$APP")
sudo docker cp "$id:/app/deploy/vm" ./boardwalker-setup
sudo docker rm "$id"
sudo ./boardwalker-setup/setup.sh 'https://VM-NAME.TAILNET.ts.net' 'YOU@example.com' \
  "$APP" "$PG" 'age1...' 'ssh-ed25519 ... boardwalker-backup'
```

Use the login shown for you in the Tailscale admin console. The script installs `age` if needed, starts the app, makes a first backup and turns on a nightly one at 03:15. It prints the VM's host key for step 4.

Then open it to your own devices:

```sh
sudo tailscale serve --bg --https=443 http://127.0.0.1:3000
```

Do not use `tailscale funnel`, which is public. Open the address on the Mac and on a phone using mobile data. Then check that another Tailscale account, or a device with Tailscale off, cannot open it.

### 4. Back on the Mac

```sh
sh deploy/mac/setup.sh enable VM-TAILSCALE-IP 'ssh-ed25519 VM-HOST-KEY'
```

This copies the first backup to **iCloud Drive > Boardwalker Backups**, then repeats every day at 9:00 or when the Mac next wakes. macOS may ask to allow access to iCloud Drive. If later runs fail in the log, allow it under **Privacy & Security**.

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
  db/daily/NAME.tar.age /path/to/age.key ./restored 'https://VM-NAME.TAILNET.ts.net' 'YOU@example.com'
```

It checks that every photo is present and that the database matches the backup, then starts the app on port 3100. Download the folder in Finder first if macOS has moved it to the cloud.

## Update and roll back

```sh
sudo /srv/apps/boardwalker/bin/deploy.sh 'ghcr.io/parkerduff/boardwalker@sha256:...'
sudo /srv/apps/boardwalker/bin/deploy.sh --rollback
```

An update makes a backup, stops the app, applies database changes and starts the new version. A rollback changes only the app, so use it only when the database changes in between just added things. Otherwise restore the backup made before the update. Each image takes over 1 GB, so remove old ones when space is short. Never run `docker compose down -v`, which deletes the library.

## Save from an iPhone

With Tailscale on, a Shortcut can use **Get Contents of URL** with `https://VM-NAME.TAILNET.ts.net/api/tiles`, as in the hosted section of [CAPTURE.md](../CAPTURE.md). No API key is needed. The SSH shortcut there is for the macOS install, not this one.
