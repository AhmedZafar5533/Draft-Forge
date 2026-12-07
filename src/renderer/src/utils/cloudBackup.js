export async function backupSavedWorkspace({ flush, sync }) {
  // Do not ask the main process to upload an earlier disk revision if any
  // manuscript or chat save fails. Keep that failure visible to the caller.
  await flush()
  return sync()
}
