// Prints the CHANGELOG.md section for one version (without its heading),
// for use as GitHub Release notes. Fails if the section is missing or empty.
//
// Usage: node scripts/changelog.mjs <version>

import { readFileSync } from 'fs'

const version = process.argv[2]
if (!version) {
  console.error('Usage: node scripts/changelog.mjs <version>')
  process.exit(1)
}

const lines = readFileSync('CHANGELOG.md', 'utf8').split('\n')
const start = lines.findIndex((line) => line.startsWith(`## [${version}]`))
if (start === -1) {
  console.error(`✗ CHANGELOG.md has no "## [${version}]" section. Add one before releasing.`)
  process.exit(1)
}

const rest = lines.slice(start + 1)
const end = rest.findIndex((line) => line.startsWith('## ['))
const section = (end === -1 ? rest : rest.slice(0, end)).join('\n').trim()

if (!section) {
  console.error(`✗ CHANGELOG.md section for ${version} is empty.`)
  process.exit(1)
}

console.log(section)
