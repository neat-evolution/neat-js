import { defineConfig } from 'vite-plus'

export default defineConfig({
  fmt: {
    // Written by hand (Markdown, YAML), by a tool (Yarn, Beachball) or recorded (fixtures).
    ignorePatterns: [
      '.yarn/**',
      '**/*.md',
      '**/*.{yml,yaml}',
      '**/CHANGELOG.json',
      'change/**',
      '**/fixtures/**/*.json',
    ],
    printWidth: 80,
    semi: false,
    singleQuote: true,
    trailingComma: 'es5',
    sortPackageJson: false,
    // As Biome did: sort within each block of imports, and leave the blocks alone.
    sortImports: { newlinesBetween: false, partitionByNewline: true },
  },
  lint: {
    // The Astro example has its own dependencies. `yarn test:browser` installs them, and checks it.
    ignorePatterns: ['.yarn/**', 'examples/astro/**/*.tsx'],
    plugins: ['typescript', 'unicorn', 'oxc', 'import'],
    options: { typeAware: true, typeCheck: true },
    rules: {
      // Biome's recommended rules that are not on by default here.
      'array-callback-return': 'error',
      eqeqeq: ['error', 'always', { null: 'ignore' }],
      'no-fallthrough': 'error',
      'no-prototype-builtins': 'error',
      'no-redeclare': 'error',
      'no-useless-constructor': 'error',
      'no-var': 'error',
      'prefer-template': 'error',
      'typescript/no-non-null-assertion': 'error',
      'typescript/no-this-alias': 'error',
      'unicorn/prefer-node-protocol': 'error',
      // The ones biome.json set to a warning.
      'no-unused-vars': [
        'warn',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
        },
      ],
      'prefer-const': 'warn',
      'typescript/consistent-type-imports': [
        'warn',
        { disallowTypeAnnotations: false },
      ],
      'typescript/no-explicit-any': 'warn',
      'typescript/no-empty-object-type': 'warn',
      // On by default here, and against how this code is written: hot paths preallocate arrays.
      'unicorn/no-new-array': 'off',
      // Its automatic fix can change what the code does, and `yarn format` applies it.
      'typescript/prefer-optional-chain': 'off',
    },
    overrides: [
      {
        files: ['**/*.test.ts'],
        plugins: ['vitest'],
        rules: {
          'typescript/unbound-method': 'off',
          'vitest/require-mock-type-parameters': 'off',
        },
      },
    ],
  },
  staged: {
    '*.{js,cjs,mjs,ts,json,jsonc}':
      'vp check --fix --no-error-on-unmatched-pattern',
  },
  test: { projects: ['packages/*/vite.config.ts'] },
})
