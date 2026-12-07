export const backupMutationChannels = new Set([
  'project:save',
  'project:updateAISettings',
  'project:updateTree',
  'file:create',
  'file:write',
  'file:replace',
  'file:importWord',
  'file:keepWord',
  'note:create',
  'folder:create',
  'item:delete',
  'item:rename',
  'item:move',
  'item:updatePriority',
  'chat:saveSession',
  'chat:deleteSession',
  'chat:saveSnapshot',
  'snapshot:create',
  'snapshot:saveDiff',
  'snapshot:prune',
  'memory:update',
  'memory:forget',
  'memory:extract',
  'memory:outline',
  'memory:style',
  'rules:decide',
  'rules:propose',
  'consistency:finishAnalysis',
  'consistency:wipe',
  'consistency:writeState',
  'consistency:writeExtraction',
  'consistency:writeReport',
  'consistency:writeSummaries'
])

export function backupChangeSucceeded(channel, result) {
  return (
    backupMutationChannels.has(channel) &&
    result != null &&
    result !== false &&
    (result.success !== false || result.committed === true)
  )
}
