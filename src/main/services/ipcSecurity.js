import { is } from '@electron-toolkit/utils'
import { fileURLToPath } from 'url'
import { resolve } from 'path'

export function assertTrustedSender(event) {
  if (!event.senderFrame || event.senderFrame !== event.sender.mainFrame)
    throw new Error('Untrusted IPC frame')
  const url = new URL(event.senderFrame.url)
  const trusted =
    is.dev && process.env.ELECTRON_RENDERER_URL
      ? url.origin === new URL(process.env.ELECTRON_RENDERER_URL).origin
      : url.protocol === 'file:' &&
        resolve(fileURLToPath(url)) === resolve(__dirname, '../renderer/index.html')
  if (!trusted) throw new Error('Untrusted IPC origin')
}
