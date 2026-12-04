import { Logger } from '@book000/node-utils'
import { checkMyLists } from './checker'

;(async () => {
  const logger = Logger.configure('main')
  await checkMyLists().catch((error: unknown) => {
    logger.error('Error', error as Error)
    // eslint-disable-next-line unicorn/no-process-exit
    process.exit(1)
  })
})()
