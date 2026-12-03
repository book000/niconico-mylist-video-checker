import fs from 'node:fs'
import { Discord, Logger, writeFileAtomicSync } from '@book000/node-utils'
import { NicoNicoMyList } from './models/niconico-mylist'
import { NicoNicoMyListItem } from './models/niconico-mylistitem'
import { NMVCConfiguration } from './config'
import { NicoNicoMyListResponse } from './models/response'

const REQUEST_TIMEOUT_MS = 30_000
const LIST_TIMEOUT_MS = 120_000

/**
 * Fetches a MyList from the NicoNico API, following `hasNext` recursively so that
 * lists with more than 100 items (the page size) are returned in full.
 *
 * Each request, including its body read, must finish within 30 seconds, and all
 * pages of one MyList together within 120 seconds.
 *
 * @param listId MyList ID
 * @param page Page number, starting at 1
 * @param listSignal Deadline shared by all pages of the list; created by the first call, so callers should not pass it
 * @returns The MyList with the items of all pages
 * @throws Error when the API responds with a non-2xx status or a deadline is exceeded (`Timed out fetching MyList <id> page <n>`); network and JSON parse errors also reject
 */
async function getMylist(
  listId: number,
  page = 1,
  listSignal = AbortSignal.timeout(LIST_TIMEOUT_MS)
): Promise<NicoNicoMyList> {
  let data: NicoNicoMyListResponse
  try {
    const response = await fetch(
      `https://nvapi.nicovideo.jp/v2/mylists/${listId}?pageSize=100&page=${page}`,
      {
        headers: {
          'X-Frontend-Id': '6',
          'X-Frontend-Version': '0',
          'X-Niconico-Language': 'ja-jp',
        },
        signal: AbortSignal.any([
          listSignal,
          AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        ]),
      }
    )
    if (!response.ok) {
      throw new Error(`${response.status} ${response.statusText}`)
    }
    data = (await response.json()) as NicoNicoMyListResponse
  } catch (error) {
    if (error instanceof Error && error.name === 'TimeoutError') {
      throw new Error(`Timed out fetching MyList ${listId} page ${page}`, {
        cause: error,
      })
    }
    throw error
  }
  const result = data.data.mylist
  const mylist = new NicoNicoMyList(
    result.id,
    result.name,
    result.description,
    result.items.map(
      (item: {
        watchId: string
        status: string
        video: {
          title: string
          duration: number
          owner: { name: string; id: string }
        }
      }) => {
        return new NicoNicoMyListItem(
          item.watchId,
          item.status,
          item.video.title,
          item.video.duration,
          item.video.owner.name,
          item.video.owner.id
        )
      }
    )
  )
  if (result.hasNext) {
    const nextPage = await getMylist(listId, page + 1, listSignal)
    mylist.items = [...mylist.items, ...nextPage.items]
  }
  return mylist
}

async function main() {
  const logger = Logger.configure('main')

  const watchMyListsPath =
    process.env.WATCH_MY_LISTS_PATH ?? 'watch-my-lists.json'
  const mylistPath = process.env.MY_LIST_PATH ?? 'mylist.json'
  logger.debug(`watchMyListsPath: ${watchMyListsPath}`)
  logger.debug(`mylistPath: ${mylistPath}`)

  const config = new NMVCConfiguration('./data/config.json')
  config.load()
  if (!config.validate()) {
    logger.error('❌ Config is invalid')
    for (const failure of config.getValidateFailures()) {
      logger.error('- ' + failure)
    }
    process.exitCode = 1
    return
  }

  if (!fs.existsSync(watchMyListsPath)) {
    logger.error(`❌ watchMyListsPath (${watchMyListsPath}) file not found`)
    process.exitCode = 1
    return
  }

  const discord = new Discord(config.get('discord'))

  const watchMyLists = JSON.parse(fs.readFileSync(watchMyListsPath, 'utf8'))
  let notified: Record<number, string[] | undefined> = {}
  if (fs.existsSync(mylistPath)) {
    try {
      notified = JSON.parse(fs.readFileSync(mylistPath, 'utf8'))
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      throw new Error(
        `Failed to read notification state ${mylistPath}: ${message}. Fix or remove the file to recover; removing it re-runs initialization and sends no notifications for current items.`,
        { cause: error }
      )
    }
  }

  const failedListIds: number[] = []
  try {
    for (const listId of watchMyLists) {
      let mylist: NicoNicoMyList
      try {
        mylist = await getMylist(listId)
      } catch (error) {
        logger.error(`❌ Failed to fetch MyList ${listId}`, error as Error)
        failedListIds.push(listId)
        continue
      }
      const isNewList = !Object.hasOwn(notified, mylist.id)
      notified[mylist.id] ??= []
      const newItems = mylist.items.filter(
        (item: NicoNicoMyListItem) =>
          !notified[mylist.id]?.includes(item.watchId)
      )
      if (newItems.length === 0) continue
      logger.info(
        `🆕 ${mylist.name} に ${newItems.length} 件の新しい動画が追加されました`
      )

      for (const item of newItems) {
        logger.info(`🎥 ${item.title} (${item.duration}秒)`)
        if (isNewList) {
          notified[mylist.id]?.push(item.watchId)
          continue
        }
        await discord.sendMessage({
          embeds: [
            {
              title: `${item.title} (${item.duration}秒)`,
              url: `https://www.nicovideo.jp/watch/${item.watchId}`,
              color: 0x00_ff_00,
              fields: [
                {
                  name: 'タイトル',
                  value: item.title,
                  inline: true,
                },
                {
                  name: '動画長',
                  value: `${item.duration}秒`,
                  inline: true,
                },
                {
                  name: '投稿者',
                  value: item.ownerName,
                  inline: true,
                },
              ],
            },
          ],
        })
        notified[mylist.id]?.push(item.watchId)
      }
    }
  } catch (error) {
    // Keep videos already notified in this run so a failed send does not re-announce them next run.
    try {
      writeFileAtomicSync(mylistPath, JSON.stringify(notified), { fsync: true })
    } catch (writeError) {
      logger.error(
        `❌ Failed to write notification state ${mylistPath}`,
        writeError as Error
      )
    }
    throw error
  }
  writeFileAtomicSync(mylistPath, JSON.stringify(notified), { fsync: true })
  if (failedListIds.length === 0) return

  logger.error(
    `❌ Failed to fetch ${failedListIds.length} MyList(s): ${failedListIds.join(', ')}`
  )
  process.exitCode = 1
}

;(async () => {
  const logger = Logger.configure('main')
  await main().catch((error: unknown) => {
    logger.error('Error', error as Error)
    // eslint-disable-next-line unicorn/no-process-exit
    process.exit(1)
  })
})()
