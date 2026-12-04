import fs from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { checkMyLists } from '../src/checker'
import { makeTempDir, stubConfigPath } from './helpers'
import twoItems from './fixtures/mylist-two-items.json'

const { sendMessage } = vi.hoisted(() => ({ sendMessage: vi.fn() }))

vi.mock('@book000/node-utils', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@book000/node-utils')>()),
  Discord: class {
    sendMessage = sendMessage
  },
}))

const validConfig = { discord: { webhookUrl: 'https://example.invalid/hook' } }

interface Arrangement {
  statePath: string
  watchPath: string
}

/**
 * Prepares config, watch list and (optionally) state files in a temp dir and
 * points the environment variables at them.
 * @param options.watch Watched list IDs, or `null` to leave the file missing
 * @param options.state Raw state file content, or `undefined` for no file
 * @param options.config Config file content
 */
function arrange(options: {
  watch: number[] | null
  state?: string
  config?: unknown
}): Arrangement {
  const dir = makeTempDir()
  stubConfigPath(dir, options.config ?? validConfig)
  const watchPath = path.join(dir, 'watch-my-lists.json')
  const statePath = path.join(dir, 'mylist.json')
  if (options.watch) {
    fs.writeFileSync(watchPath, JSON.stringify(options.watch))
  }
  if (options.state !== undefined) {
    fs.writeFileSync(statePath, options.state)
  }
  vi.stubEnv('WATCH_MY_LISTS_PATH', watchPath)
  vi.stubEnv('MY_LIST_PATH', statePath)
  return { statePath, watchPath }
}

/**
 * Stubs `fetch` so that each MyList ID answers with the given handler.
 * @param routes Response factory per MyList ID
 * @returns The fetch mock
 */
function stubApi(routes: Record<number, () => Response>) {
  const fetchMock = vi.fn((url: string) => {
    const listId = Number(new URL(url).pathname.split('/').pop())
    return Promise.resolve(routes[listId]())
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

/**
 * Builds the two-item fixture response for another MyList ID.
 * The state file is keyed by the ID inside the response, not by the URL.
 */
function twoItemsAs(listId: number): Response {
  const body = structuredClone(twoItems)
  body.data.mylist.id = listId
  return Response.json(body)
}

const readState = (file: string): unknown =>
  JSON.parse(fs.readFileSync(file, 'utf8'))

beforeEach(() => {
  sendMessage.mockReset()
  sendMessage.mockResolvedValue(undefined)
})

afterEach(() => {
  process.exitCode = undefined
})

describe('checkMyLists', () => {
  it('records the items of an unseen list without sending notifications', async () => {
    const { statePath } = arrange({ watch: [1001] })
    stubApi({ 1001: () => twoItemsAs(1001) })

    await checkMyLists()

    expect(sendMessage).not.toHaveBeenCalled()
    expect(readState(statePath)).toEqual({ '1001': ['sm1', 'sm2'] })
  })

  it('treats a newly watched list as unseen even when a state file exists', async () => {
    const { statePath } = arrange({
      watch: [3001],
      state: JSON.stringify({ '3002': ['sm9'] }),
    })
    stubApi({ 3001: () => twoItemsAs(3001) })

    await checkMyLists()

    expect(sendMessage).not.toHaveBeenCalled()
    expect(readState(statePath)).toEqual({
      '3001': ['sm1', 'sm2'],
      '3002': ['sm9'],
    })
  })

  it('sends one embed for a new item of a known list and records it', async () => {
    const { statePath } = arrange({
      watch: [1001],
      state: JSON.stringify({ '1001': ['sm1'] }),
    })
    stubApi({ 1001: () => twoItemsAs(1001) })

    await checkMyLists()

    expect(sendMessage).toHaveBeenCalledExactlyOnceWith({
      embeds: [
        {
          title: 'Second video (65秒)',
          url: 'https://www.nicovideo.jp/watch/sm2',
          color: 0x00_ff_00,
          fields: [
            { name: 'タイトル', value: 'Second video', inline: true },
            { name: '動画長', value: '65秒', inline: true },
            { name: '投稿者', value: 'Owner 2', inline: true },
          ],
        },
      ],
    })
    expect(readState(statePath)).toEqual({ '1001': ['sm1', 'sm2'] })
    expect(process.exitCode).toBeUndefined()
  })

  it('does not notify again on a second run with the same response', async () => {
    const { statePath } = arrange({
      watch: [1001],
      state: JSON.stringify({ '1001': ['sm1'] }),
    })
    stubApi({ 1001: () => twoItemsAs(1001) })

    await checkMyLists()
    const stateAfterFirstRun = fs.readFileSync(statePath, 'utf8')
    await checkMyLists()

    expect(sendMessage).toHaveBeenCalledTimes(1)
    expect(fs.readFileSync(statePath, 'utf8')).toBe(stateAfterFirstRun)
  })

  it('keeps the state of a list that failed to fetch and still processes the others', async () => {
    const { statePath } = arrange({
      watch: [2001, 2002],
      state: JSON.stringify({ '2001': ['sm9'], '2002': ['sm1'] }),
    })
    stubApi({
      2001: () =>
        new Response('', { status: 503, statusText: 'Service Unavailable' }),
      2002: () => twoItemsAs(2002),
    })

    await checkMyLists()

    expect(sendMessage).toHaveBeenCalledTimes(1)
    expect(readState(statePath)).toEqual({
      '2001': ['sm9'],
      '2002': ['sm1', 'sm2'],
    })
    expect(process.exitCode).toBe(1)
  })

  it('saves the items notified before a Discord failure and rethrows it', async () => {
    const { statePath } = arrange({
      watch: [1001],
      state: JSON.stringify({ '1001': [] }),
    })
    stubApi({ 1001: () => twoItemsAs(1001) })
    const failure = new Error('Discord is down')
    sendMessage.mockResolvedValueOnce(undefined).mockRejectedValueOnce(failure)

    await expect(checkMyLists()).rejects.toBe(failure)

    expect(readState(statePath)).toEqual({ '1001': ['sm1'] })
  })

  it('throws a recovery hint when the state file is corrupt', async () => {
    const { statePath } = arrange({ watch: [1001], state: '{' })

    const error = (await checkMyLists().catch(
      (error_: unknown) => error_
    )) as Error

    expect(error.message).toContain(
      `Failed to read notification state ${statePath}: `
    )
    expect(error.message).toContain(
      'Fix or remove the file to recover; removing it re-runs initialization and sends no notifications for current items.'
    )
    expect(error.cause).toBeInstanceOf(SyntaxError)
  })

  it('exits with code 1 when the watch list file is missing', async () => {
    const { statePath } = arrange({ watch: null })
    const fetchMock = stubApi({})

    await checkMyLists()

    expect(process.exitCode).toBe(1)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(fs.existsSync(statePath)).toBe(false)
  })

  it('exits with code 1 without fetching when the config is invalid', async () => {
    arrange({ watch: [1001], config: { discord: {} } })
    const fetchMock = stubApi({})

    await checkMyLists()

    expect(process.exitCode).toBe(1)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
