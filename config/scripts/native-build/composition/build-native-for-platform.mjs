#!/usr/bin/env node

import { spawnSync } from 'node:child_process'
import { forwardSynchronousChildFailure } from '../../synchronous-child-process-result.mjs'

if (process.platform === 'win32') {
  runNodeScript('config/scripts/native-build/windows/build-windows-cli-launcher.mjs')
  runNodeScript('config/scripts/native-build/windows/build-windows-agent-hook.mjs')
  process.exit(0)
}

if (process.platform === 'linux') {
  runNodeScript('config/scripts/native-build/linux/build-wayland-clipboard.mjs')
  runNodeScript('config/scripts/native-build/build-worktree-cow-clone.mjs')
  process.exit(0)
}

console.log(`[native-build] this fork builds only on Linux and Windows, not ${process.platform}`)

function runNodeScript(scriptPath) {
  const result = spawnSync(process.execPath, [scriptPath], { stdio: 'inherit' })
  forwardSynchronousChildFailure(result)
}
