// Chrome Web Store API v2 client for releases. No dependencies.
//
// Usage:
//   node scripts/cws.mjs status
//   node scripts/cws.mjs preflight <version>   check the store can take <version>
//   node scripts/cws.mjs upload <zip>          upload and wait until processed
//   node scripts/cws.mjs publish               submit for review (published after approval)
//
// Environment:
//   CWS_ACCESS_TOKEN   OAuth access token with the chromewebstore scope
//   CWS_PUBLISHER_ID   Developer Dashboard → Settings → Publisher ID
//   CWS_EXTENSION_ID   32-character item ID

import { readFileSync, appendFileSync } from 'fs'

const API = 'https://chromewebstore.googleapis.com'
const UPLOAD_POLL_MS = 5000
const UPLOAD_TIMEOUT_MS = 5 * 60 * 1000

const { CWS_ACCESS_TOKEN, CWS_PUBLISHER_ID, CWS_EXTENSION_ID } = process.env

const fail = (msg) => {
  console.error(`✗ ${msg}`)
  process.exit(1)
}

// Adds a line to the GitHub Actions job summary when running in Actions
const summary = (line) => {
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${line}\n`)
}

for (const [name, value] of Object.entries({ CWS_ACCESS_TOKEN, CWS_PUBLISHER_ID, CWS_EXTENSION_ID })) {
  if (!value) fail(`${name} is not set`)
}

const item = `publishers/${CWS_PUBLISHER_ID}/items/${CWS_EXTENSION_ID}`

const request = async (method, url, body, label) => {
  const res = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${CWS_ACCESS_TOKEN}`,
      ...(body && !(body instanceof Uint8Array) ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body instanceof Uint8Array ? body : body ? JSON.stringify(body) : undefined,
  })
  const text = await res.text()
  let data
  try {
    data = text ? JSON.parse(text) : {}
  } catch {
    data = { raw: text }
  }
  if (!res.ok) {
    // Report Google's reason without echoing IDs from the URL or error metadata
    const error = data.error ?? {}
    const reasons = (error.details ?? []).map((d) => d.reason).filter(Boolean)
    fail(`${label} failed: HTTP ${res.status} ${error.status ?? ''}\n${error.message ?? data.raw ?? ''}${reasons.length ? `\nReason: ${reasons.join(', ')}` : ''}`)
  }
  return data
}

const fetchStatus = () => request('GET', `${API}/v2/${item}:fetchStatus`, undefined, 'Reading store status')

// Compares x.y.z(.w) version strings: returns >0 if a > b
const compareVersions = (a, b) => {
  const pa = a.split('.').map(Number)
  const pb = b.split('.').map(Number)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (diff !== 0) return diff
  }
  return 0
}

const describe = (revision) => {
  if (!revision) return 'none'
  const versions = (revision.distributionChannels ?? [])
    .map((c) => `${c.crxVersion} @ ${c.deployPercentage}%`)
    .join(', ')
  return `${revision.state}${versions ? ` (${versions})` : ''}`
}

const commands = {
  status: async () => {
    const status = await fetchStatus()
    console.log(`Published: ${describe(status.publishedItemRevisionStatus)}`)
    console.log(`Submitted: ${describe(status.submittedItemRevisionStatus)}`)
    console.log(`Last upload: ${status.lastAsyncUploadState ?? 'none'}`)
  },

  preflight: async (version) => {
    if (!version) fail('Usage: preflight <version>')
    const status = await fetchStatus()
    const published = status.publishedItemRevisionStatus
    const submitted = status.submittedItemRevisionStatus

    console.log(`Published: ${describe(published)}`)
    console.log(`Submitted: ${describe(submitted)}`)
    summary(`**Store before release:** published ${describe(published)}, submitted ${describe(submitted)}`)

    if (status.takenDown) fail('The item is taken down in the Chrome Web Store. Resolve that in the Developer Dashboard first.')

    if (submitted?.state === 'PENDING_REVIEW') {
      fail('A previous version is still in review. Wait for it to finish, or cancel that submission in the Developer Dashboard, then re-run this job.')
    }

    const known = [published, submitted]
      .flatMap((r) => r?.distributionChannels ?? [])
      .map((c) => c.crxVersion)
      .filter(Boolean)
    const highest = known.sort(compareVersions).at(-1)
    if (highest && compareVersions(version, highest) <= 0) {
      fail(`Version ${version} is not higher than ${highest}, which the store already has. Bump the version with "pnpm bump" and tag again.`)
    }

    console.log(`✓ store can take version ${version}${highest ? ` (current highest: ${highest})` : ''}`)
  },

  upload: async (zipPath) => {
    if (!zipPath) fail('Usage: upload <zip>')
    const zip = new Uint8Array(readFileSync(zipPath))
    console.log(`Uploading ${zipPath} (${(zip.length / 1024).toFixed(1)} KiB)…`)

    const result = await request('POST', `${API}/upload/v2/${item}:upload`, zip, 'Upload')
    let state = result.uploadState
    console.log(`Upload state: ${state}`)

    const deadline = Date.now() + UPLOAD_TIMEOUT_MS
    while (state === 'IN_PROGRESS') {
      if (Date.now() > deadline) fail('Upload is still processing after 5 minutes. Check the Developer Dashboard.')
      await new Promise((resolve) => setTimeout(resolve, UPLOAD_POLL_MS))
      state = (await fetchStatus()).lastAsyncUploadState
      console.log(`Upload state: ${state}`)
    }

    if (state !== 'SUCCEEDED') fail(`Upload did not succeed (state: ${state}).`)
    console.log('✓ upload processed')
    summary('**Upload:** succeeded')
  },

  publish: async () => {
    const result = await request('POST', `${API}/v2/${item}:publish`, { publishType: 'DEFAULT_PUBLISH' }, 'Submit for review')
    for (const warning of result.warningInfo?.warnings ?? []) {
      console.log(`::warning title=Chrome Web Store::${warning.reason}: ${warning.description}`)
    }

    if (!['PENDING_REVIEW', 'PUBLISHED', 'STAGED'].includes(result.state)) {
      fail(`Unexpected state after publish: ${result.state}`)
    }

    console.log(`✓ submitted (state: ${result.state})`)
    summary(`**Submitted:** state ${result.state}. It goes live automatically once Google approves it.`)
  },
}

const [command, arg] = process.argv.slice(2)
if (!commands[command]) fail(`Unknown command "${command ?? ''}". Use: status, preflight <version>, upload <zip>, publish`)
await commands[command](arg)
