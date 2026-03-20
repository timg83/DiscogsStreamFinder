export default {
  testEnvironment: 'node',
  setupFiles: ['jest-webextension-mock'],
  setupFilesAfterEnv: ['./tests/.setup.js'],
  transform: {},
  testMatch: ['**/tests/**/*.test.js'],
};
