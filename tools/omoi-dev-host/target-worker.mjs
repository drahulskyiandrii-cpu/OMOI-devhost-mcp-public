import { handleRequest } from './core.mjs'

process.on('message', async envelope => {
  const { id, request } = envelope || {}
  if (typeof id !== 'string' || !request) return
  try {
    const response = await handleRequest(request)
    if (process.connected) process.send({ id, response })
  } catch (error) {
    if (process.connected) process.send({
      id,
      response: {
        id: request?.id ?? null,
        ok: false,
        version: 1,
        tool: String(request?.tool || ''),
        error: {
          code: typeof error?.code === 'string' ? error.code : 'WORKER_FAILED',
          message: String(error?.message || error).slice(0, 4000)
        }
      }
    })
  }
})

process.on('disconnect', () => process.exit(0))
