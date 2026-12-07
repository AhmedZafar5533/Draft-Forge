import { randomUUID } from 'node:crypto'

export function createProjectAITasks() {
  const active = new Map()
  const cancel = (project) => {
    for (const task of active.values())
      if (task.project === project) task.controller.abort(new Error('Project AI stopped'))
  }
  return {
    cancel,
    begin(project, manifest, id = randomUUID(), label = 'Rule evaluation') {
      if (manifest.aiSettings?.paused)
        throw new Error('Project AI is paused. Resume it in AI controls.')
      if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/i.test(id) || active.has(id))
        throw new Error('Invalid or duplicate AI request identity')
      if ([...active.values()].some((task) => task.project === project))
        throw new Error(
          'A project AI request is already running. Cancel it or wait for completion.'
        )
      const task = { project, id, label, startedAt: Date.now(), controller: new AbortController() }
      active.set(id, task)
      return { id, signal: task.controller.signal, finish: () => active.delete(id) }
    },
    cancelRequest(project, id) {
      const task = active.get(id)
      if (task?.project === project) task.controller.abort(new Error('Rule evaluation cancelled'))
    },
    list: (project) =>
      [...active.values()]
        .filter((task) => task.project === project)
        .map(({ id, label, startedAt, controller }) => ({
          id,
          startedAt,
          task: label,
          cancelling: controller.signal.aborted
        }))
  }
}
