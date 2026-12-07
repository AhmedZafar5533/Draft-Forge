export function requireResponseCompletion(receivedDone, status) {
  if (!receivedDone || status !== 'complete')
    throw Object.assign(new Error('The response connection ended before completion'), {
      responseStatus: status === 'truncated' ? 'truncated' : 'interrupted'
    })
}
