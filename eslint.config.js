import tseslint from 'typescript-eslint';

const noEmbeds = [
  {
    name: 'discord.js',
    importNames: ['EmbedBuilder'],
    message: 'Every message uses Components V2. Build a View instead.',
  },
];

/** A module may use another one only through its module.ts. */
const otherModules = (prefix, allowed = 'module') => ({
  regex: `^${prefix}(?!\\.\\./)[^/]+/(?!(${allowed})\\.js$)`,
  message: 'Import another module only through its module.ts.',
});

export default tseslint.config(
  { ignores: ['**/dist', 'drizzle'] },
  ...tseslint.configs.strict,
  {
    languageOptions: {
      parserOptions: {
        projectService: { allowDefaultProject: ['eslint.config.js'] },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': [
        'error',
        { considerDefaultExhaustiveForUnions: true },
      ],
      'max-lines': ['error', { max: 300, skipBlankLines: true, skipComments: true }],
      'no-restricted-imports': ['error', { paths: noEmbeds }],
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'CallExpression[callee.property.name=/^(reply|send|update|editReply|followUp|edit)$/] > ObjectExpression > Property[key.name=/^(content|embeds)$/]',
          message: 'Every message uses Components V2. Send toMessage(view).',
        },
        {
          selector:
            "CallExpression[callee.property.name='catch'] > ArrowFunctionExpression[body.value=null]",
          message: 'Handle the error or let it reach the router.',
        },
      ],
    },
  },
  {
    files: ['src/modules/*/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { paths: noEmbeds, patterns: [otherModules('\\.\\./')] }],
    },
  },
  {
    // One transaction and one query may need the tables of two modules.
    files: ['src/modules/*/schema.ts', 'src/modules/*/*repository.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        { paths: noEmbeds, patterns: [otherModules('\\.\\./', 'module|schema')] },
      ],
    },
  },
  {
    files: ['src/modules/*/*/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        { paths: noEmbeds, patterns: [otherModules('\\.\\./\\.\\./')] },
      ],
    },
  },
  {
    // Rules and SQL stay free of Discord, so the web dashboard can reuse them.
    files: ['src/core/**/*.ts', 'src/**/service.ts', 'src/**/*repository.ts'],
    ignores: ['**/*.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        { paths: [{ name: 'discord.js', message: 'This layer must not know about Discord.' }] },
      ],
    },
  },
  // The fake server is one piece: splitting it would only spread the Discord payloads around.
  { files: ['test/support/fake-discord.ts'], rules: { 'max-lines': 'off' } },
);
