import { describe, expect, it, vi } from 'vitest'
import { getMylist } from '../src/checker'
import empty from './fixtures/mylist-empty.json'
import malformed from './fixtures/mylist-malformed.json'
import page1 from './fixtures/mylist-page1.json'
import page2 from './fixtures/mylist-page2.json'
import twoItems from './fixtures/mylist-two-items.json'

const jsonResponse = (body: unknown) => Response.json(body)

const first = {
  watchId: 'sm1',
  status: 'public',
  title: 'First video',
  duration: 120,
  ownerName: 'Owner 1',
  ownerId: 'owner-1',
}
const second = {
  watchId: 'sm2',
  status: 'public',
  title: 'Second video',
  duration: 65,
  ownerName: 'Owner 2',
  ownerId: 'owner-2',
}
const third = {
  watchId: 'sm3',
  status: 'public',
  title: 'Third video',
  duration: 300,
  ownerName: 'Owner 1',
  ownerId: 'owner-1',
}

describe('getMylist', () => {
  it('parses the items of a single page', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(jsonResponse(twoItems)))
    )

    await expect(getMylist(1001)).resolves.toEqual({
      id: 1001,
      name: 'Test list',
      description: 'A list for tests',
      items: [first, second],
    })
  })

  it('returns no items for an empty list', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(jsonResponse(empty)))
    )

    const mylist = await getMylist(1001)

    expect(mylist.items).toEqual([])
  })

  it('follows hasNext and returns the items of all pages in order', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse(page1))
      .mockResolvedValueOnce(jsonResponse(page2))
    vi.stubGlobal('fetch', fetchMock)

    const mylist = await getMylist(1001)

    expect(mylist.items).toEqual([first, second, third])
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      'https://nvapi.nicovideo.jp/v2/mylists/1001?pageSize=100&page=1',
      'https://nvapi.nicovideo.jp/v2/mylists/1001?pageSize=100&page=2',
    ])
    expect(fetchMock.mock.calls[0][1]?.headers).toMatchObject({
      'X-Frontend-Id': '6',
      'X-Frontend-Version': '0',
    })
  })

  it('rejects with the status when the API responds with a non-2xx status', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          new Response('', { status: 503, statusText: 'Service Unavailable' })
        )
      )
    )

    await expect(getMylist(1001)).rejects.toThrow('503 Service Unavailable')
  })

  it('rejects when an item has no video', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(jsonResponse(malformed)))
    )

    await expect(getMylist(1001)).rejects.toBeInstanceOf(TypeError)
  })

  it('reports the list and page when the deadline is exceeded', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string | URL | Request, init?: RequestInit) =>
        Promise.reject(init?.signal?.reason as Error)
      )
    )
    const expired = AbortSignal.abort(new DOMException('x', 'TimeoutError'))

    await expect(getMylist(1001, 1, expired)).rejects.toThrow(
      'Timed out fetching MyList 1001 page 1'
    )
  })
})
