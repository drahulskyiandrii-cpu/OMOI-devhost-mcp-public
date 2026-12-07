import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

test('core loads when startup cleanup cannot read the state directory', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'devhost-core-startup-'))
  const stateFile = path.join(root, 'state-file')
  const previousStateDir = process.env.OMOI_DEV_HOST_STATE_DIR
  const previousProjectRoot = process.env.OMOI_PROJECT_ROOT

  try {
    await writeFile(stateFile, 'not a directory')
    process.env.OMOI_DEV_HOST_STATE_DIR = stateFile
    process.env.OMOI_PROJECT_ROOT = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      '../..'
    )

    await assert.doesNotReject(() => import(`./core.mjs?startup=${Date.now()}`))
  } finally {
    if (previousStateDir === undefined) delete process.env.OMOI_DEV_HOST_STATE_DIR
    else process.env.OMOI_DEV_HOST_STATE_DIR = previousStateDir
    if (previousProjectRoot === undefined) delete process.env.OMOI_PROJECT_ROOT
    else process.env.OMOI_PROJECT_ROOT = previousProjectRoot
    await rm(root, { recursive: true, force: true })
  }
})
