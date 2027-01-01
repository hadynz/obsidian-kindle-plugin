module.exports = {
  setupFiles: ['<rootDir>/scripts/jest-setup.cjs'],
  transform: {
    '^.+\\.tsx?$': 'ts-jest',
    '^.+\\.njk?$': 'jest-text-transformer',
  },
  moduleNameMapper: {
    '^obsidian$': '<rootDir>/tests/obsidian.cjs',
    '^~/(.*)': '<rootDir>/src/$1',
  },
  moduleFileExtensions: ['ts', 'tsx', 'js', 'jsx', 'json', 'node'],
  testRegex: '(/(tests|src)/.*.(test|spec))\\.(ts|js)x?$',
  coverageDirectory: 'coverage',
  coverageThreshold: {
    './src/sync/': { lines: 90, branches: 85 },
    './src/fileManager/': { lines: 90, branches: 85 },
    './src/rendering/': { lines: 95, branches: 90 },
  },
  collectCoverageFrom: ['src/**/*.ts', '!src/**/*.{test,spec}.ts', '!src/**/*.d.ts'],
  coverageReporters: ['text-summary', 'json-summary', 'html'],
};
