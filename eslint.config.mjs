import base from '@book000/eslint-config'

export default [
  ...base,
  {
    files: ['test/**/*.ts', 'vitest.config.mts'],
    languageOptions: {
      parserOptions: {
        project: ['test/tsconfig.json'],
      },
    },
  },
]
