// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  { ignores: ['dist/*', 'design-system/*'] },
  {
    files: ['**/*.ts', '**/*.tsx'],
    rules: {
      // React Compiler rules. The compiler isn't enabled here, so these are advice, not failures.
      'react-hooks/purity': 'warn',
      'react-hooks/refs': 'warn',
      'react-hooks/set-state-in-effect': 'warn',
      'react-hooks/use-memo': 'warn',
      // Only matters for HTML; React Native text shows apostrophes as written.
      'react/no-unescaped-entities': 'off',
    },
  },
]);
