module.exports = {
    testEnvironment: 'node',
    roots: ['<rootDir>/unit'],
    testMatch: ['**/*.test.js'],
    coverageDirectory: '<rootDir>/coverage',
    collectCoverageFrom: [
        '../backend/controllers/**/*.js',
        '../backend/middleware/**/*.js',
        '../backend/routes/**/*.js',
        '!../backend/node_modules/**',
    ],
    coverageThreshold: {
        global: {
            branches: 70,
            functions: 80,
            lines: 80,
            statements: 80,
        },
    },
    setupFilesAfterSetup: ['<rootDir>/helpers/setup.js'],
    verbose: true,
    testTimeout: 15000,
};
