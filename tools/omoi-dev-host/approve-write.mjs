#!/usr/bin/env node
import { createInterface } from 'node:readline/promises'
import { stdin as input, stdout as output } from 'node:process'
import {
  approveProposalLocal,
  projectWriteStatus,
  rejectProposalLocal
} from './write-policy.mjs'

function usage() {
  console.log([
    '',
    'Dev Host PROJECT_WRITE local approval',
    '',
    'Usage:',
    '  node approve-write.mjs <proposalId>',
    '  node approve-write.mjs --reject <proposalId>',
    '  node approve-write.mjs --status [proposalId]',
    '',
    'Approval is local-only and is never accepted from chat/tool arguments.',
    ''
  ].join('\n'))
}

const [, , first, second] = process.argv

if (!first || first === '--help' || first === '-h') {
  usage()
  process.exit(first ? 0 : 1)
}

if (first === '--status') {
  const status = await projectWriteStatus({
    proposalId: second || undefined
  })
  console.log(JSON.stringify(status, null, 2))
  process.exit(0)
}

if (first === '--reject') {
  if (!second) {
    usage()
    process.exit(1)
  }

  const rejected = await rejectProposalLocal(second)
  console.log(JSON.stringify({
    ok: true,
    action: 'rejected',
    proposalId: rejected.id,
    path: rejected.path,
    status: rejected.status
  }, null, 2))
  process.exit(0)
}

const proposalId = first
const status = await projectWriteStatus({ proposalId })
const proposal = status.proposal
const shortId = proposal.id.slice(0, 8)

console.log('')
console.log('Dev Host PROJECT_WRITE proposal')
console.log('---------------------------')
console.log('id:        ' + proposal.id)
console.log('path:      ' + proposal.path)
console.log('operation: ' + proposal.operation)
console.log('base:      ' + (proposal.baseSha256 || '<new file>'))
console.log('proposed:  ' + proposal.proposedSha256)
console.log(
  'diff:      +' +
    proposal.diffStats.additions +
    ' / -' +
    proposal.diffStats.deletions
)
console.log('expires:   ' + proposal.expiresAt)
console.log('')
console.log(status.diff)
console.log('')

const rl = createInterface({ input, output })

try {
  const expected = 'APPROVE ' + shortId
  const answer = await rl.question(
    'Type "' + expected + '" to approve this exact proposal: '
  )

  if (answer.trim() !== expected) {
    console.error('Approval cancelled. No project file was changed.')
    process.exitCode = 2
  } else {
    const approved = await approveProposalLocal(proposalId)
    console.log(JSON.stringify({
      ok: true,
      action: 'approved',
      proposalId: approved.id,
      path: approved.path,
      status: approved.status,
      approvedAt: approved.approvedAt
    }, null, 2))
  }
} finally {
  rl.close()
}
