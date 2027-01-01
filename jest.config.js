module.exports = {
  setupFiles: ['<rootDir>/scripts/jest-setup.cjs'],
  transform: {
    '^.+\\.tsx?$': 'ts-jest',
    '^.+\\.njk?$': 'jest-text-transformer',
  },
  moduleNameMapper: {
    '^~/(.*)': '<rootDir>/src/$1',
  },
  moduleFileExtensions: ['ts', 'tsx', 'js', 'jsx', 'json', 'node'],
  testRegex: '(/(tests|src)/.*.(test|spec))\\.(ts|js)x?$',
  coverageDirectory: 'coverage',
  collectCoverageFrom: ['src/**/*.ts', '!src/**/*.{test,spec}.ts', '!src/**/*.d.ts'],
  coverageReporters: ['text-summary', 'json-summary', 'html'],
};
