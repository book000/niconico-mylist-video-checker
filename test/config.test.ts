import { describe, expect, it } from 'vitest'
import { NMVCConfiguration } from '../src/config'
import { makeTempDir, stubConfigPath } from './helpers'

const ruleKeys = {
  required: 'discord is required',
  object: 'discord is object',
  credentials:
    'discord.token and discord.channelId or discord.webhookUrl is required',
  token: 'discord.token is string',
  channelId: 'discord.channelId is string',
  webhookUrl: 'discord.webhookUrl is string',
}

/**
 * Loads `config` through NMVCConfiguration and returns its validation failures.
 */
function validateFailures(config: unknown): string[] {
  stubConfigPath(makeTempDir(), config)
  const configuration = new NMVCConfiguration('./data/config.json')
  configuration.load()
  configuration.validate()
  return configuration.getValidateFailures()
}

describe('NMVCConfiguration validation', () => {
  it.each([
    ['token and channelId', { discord: { token: 't', channelId: 'c' } }],
    ['webhookUrl', { discord: { webhookUrl: 'https://example.invalid/h' } }],
  ])('accepts %s', (_name, config) => {
    expect(validateFailures(config)).toEqual([])
  })

  it.each([
    ['no credentials', { discord: {} }, [ruleKeys.credentials]],
    [
      'a non-string token',
      { discord: { token: 1, channelId: 'c' } },
      [ruleKeys.token],
    ],
    [
      'a non-string channelId',
      { discord: { token: 't', channelId: 1 } },
      [ruleKeys.channelId],
    ],
    [
      'a non-string webhookUrl',
      { discord: { webhookUrl: 1 } },
      [ruleKeys.webhookUrl],
    ],
    [
      'a missing discord section',
      {},
      [
        ruleKeys.required,
        ruleKeys.object,
        ruleKeys.credentials,
        ruleKeys.token,
        ruleKeys.channelId,
        ruleKeys.webhookUrl,
      ],
    ],
  ])('rejects %s', (_name, config, expected) => {
    expect(validateFailures(config)).toEqual(expected)
  })
})
