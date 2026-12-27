import js from '@eslint/js';
import globals from 'globals';
import prettier from 'eslint-config-prettier';
import tseslint from 'typescript-eslint';
import { defineConfig, globalIgnores } from 'eslint/config';

/** Code-smell limits shared with the client. Keep the numbers identical on both sides. */
const MAX_NESTING_DEPTH = 4;
const MAX_FUNCTION_PARAMS = 7;
const MAX_FILE_LINES = 500;
const MAX_FUNCTION_LINES = 70;

export default defineConfig([
  globalIgnores(['dist', 'coverage']),
  {
    files: ['**/*.ts'],
    extends: [js.configs.recommended, tseslint.configs.recommended],
    languageOptions: {
      globals: globals.node,
    },
    linterOptions: {
      reportUnusedDisableDirectives: 'error',
    },
    rules: {
      'max-depth': ['error', MAX_NESTING_DEPTH],
      'max-params': ['error', MAX_FUNCTION_PARAMS],
      'max-lines': ['error', { max: MAX_FILE_LINES, skipBlankLines: true, skipComments: true }],
      'max-lines-per-function': [
        'error',
        { max: MAX_FUNCTION_LINES, skipBlankLines: true, skipComments: true },
      ],
      // Use a logger module instead of console output.
      'no-console': 'error',
      '@typescript-eslint/no-unused-vars': 'error',
    },
  },
  {
    // A describe() block wraps many tests and is not a "god function".
    files: ['**/*.test.ts', '**/tests/**/*.ts'],
    rules: {
      'max-lines-per-function': 'off',
    },
  },
  // Must stay last so it switches off any rule that would fight Prettier.
  prettier,
]);
