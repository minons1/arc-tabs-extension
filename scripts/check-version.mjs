// Checks that package.json and public/manifest.json have the same version.
// With a tag argument (e.g. v0.2.4), also checks the tag matches it.
//
// Usage: node scripts/check-version.mjs [tag]

import { readFileSync } from 'fs'

const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
const manifest = JSON.parse(readFileSync('public/manifest.json', 'utf8'))
const tag = process.argv[2]

const fail = (msg) => {
  console.error(`✗ ${msg}`)
  process.exit(1)
}

if (pkg.version !== manifest.version) {
  fail(`package.json (${pkg.version}) and manifest.json (${manifest.version}) versions differ. Run "pnpm bump" instead of editing one by hand.`)
}

if (tag !== undefined && tag !== `v${pkg.version}`) {
  fail(`Tag ${tag} does not match the version in package.json and manifest.json (${pkg.version}). Expected tag v${pkg.version}.`)
}

console.log(`✓ version ${pkg.version}${tag ? ` matches tag ${tag}` : ''}`)
