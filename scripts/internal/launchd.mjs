import { existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { base, current, root, run } from './runtime.mjs'

const escape = (value) =>
  value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
export function plist(command, label) {
  const script = join(current, 'app/scripts/internal/manage.mjs')
  const log = escape(join(root, command + '.log'))
  const schedule =
    command === 'serve'
      ? '<key>KeepAlive</key><true/><key>ThrottleInterval</key><integer>10</integer>'
      : '<key>StartCalendarInterval</key><dict><key>Hour</key><integer>3</integer><key>Minute</key><integer>15</integer></dict>'
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>${label}</string>
<key>ProgramArguments</key><array>
<string>${escape(process.execPath)}</string><string>${escape(script)}</string><string>${command}</string>
</array>
<key>EnvironmentVariables</key><dict><key>PATH</key><string>${escape(base.PATH)}</string></dict>
<key>StandardOutPath</key><string>${log}</string>
<key>StandardErrorPath</key><string>${log}</string>
${schedule}
</dict></plist>
`
}

const agents = join(homedir(), 'Library/LaunchAgents')
const agent = (command) => 'local.boardwalker.internal.' + command
export const enabled = () =>
  ['serve', 'backup'].every((command) =>
    existsSync(join(agents, agent(command) + '.plist'))
  )

export function enable() {
  if (process.platform !== 'darwin') throw Error('Requires macOS launchd')
  mkdirSync(agents, { recursive: true })
  const domain = 'gui/' + process.getuid()
  for (const command of ['serve', 'backup']) {
    const label = agent(command)
    const path = join(agents, label + '.plist')
    writeFileSync(path + '.new', plist(command, label))
    run('plutil', ['-lint', path + '.new'])
    renameSync(path + '.new', path)
    try {
      run('launchctl', ['bootout', domain + '/' + label], { stdio: 'ignore' })
    } catch {
      /* First installation has no loaded job. */
    }
    run('launchctl', ['bootstrap', domain, path])
  }
}
