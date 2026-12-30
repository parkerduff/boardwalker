import { join } from 'node:path'
import { enabled } from './launchd.mjs'
import { output, root, run } from './runtime.mjs'
import { ready } from './service.mjs'

const branch = 'implementation'
const git = (...args) => output('git', args)

function preflight() {
  if (!['22', '24'].includes(process.versions.node.split('.')[0]))
    throw Error('Use Node.js 22 or 24. This is ' + process.version + '.')
  try {
    output('docker', ['info'], { stdio: ['ignore', 'pipe', 'ignore'] })
  } catch {
    throw Error('Start Docker Desktop, wait until it is running and try again.')
  }
  if (git('status', '--porcelain', '--untracked-files=no'))
    throw Error('This checkout has local changes. Use a clean one to update.')
}

// The Mac builds and runs this code, so accept only a commit that has passed
// the release rehearsal on GitHub.
async function requireRehearsal(sha) {
  const repo = /github\.com[/:]([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(
    git('remote', 'get-url', 'origin')
  )?.[1]
  if (!repo) throw Error('Use a checkout whose origin is on GitHub')
  const response = await fetch(
    `https://api.github.com/repos/${repo}/commits/${sha}/check-runs?check_name=release`,
    { signal: AbortSignal.timeout(15000) }
  )
  if (!response.ok)
    throw Error('Could not read the GitHub checks: HTTP ' + response.status)
  const { check_runs: runs } = await response.json()
  if (
    !runs.some(
      (run) =>
        run.app?.slug === 'github-actions' && run.conclusion === 'success'
    )
  )
    throw Error(
      'The latest version has not passed its release checks yet. Try again later. Your library is unchanged.'
    )
}

export async function update(active) {
  preflight()
  run('git', ['fetch', '--quiet', 'origin', branch])
  const sha = git('rev-parse', 'FETCH_HEAD')
  const script = join(
    git('rev-parse', '--show-toplevel'),
    'scripts/internal/manage.mjs'
  )
  const manage = (...args) => run(process.execPath, [script, ...args])

  if (active?.sha === sha) {
    console.log('Already up to date:', sha)
  } else {
    await requireRehearsal(sha)
    if (active)
      run('git', ['--no-pager', 'log', '--oneline', active.sha + '..' + sha])
    // Run the new version's own installer.
    run('git', ['switch', '--quiet', '--detach', sha])
    manage(active ? 'deploy' : 'install', sha)
  }

  if (process.platform !== 'darwin') return
  if (!enabled()) manage('enable')
  await ready()
  console.log('Boardwalker is running at http://127.0.0.1:3000/dashboard')
  console.log('Library and backups:', root)
}
