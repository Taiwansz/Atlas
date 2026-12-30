import fs from 'fs';
import path from 'path';
import { pathsToModuleNameMapper } from 'ts-jest';

const baseTsconfig = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '../../tsconfig.base.json'), 'utf-8')
) as { compilerOptions: { paths: Record<string, string[]> } };

export default {
  displayName: '@matheustwn/atlas-research',
  preset: '../../jest.preset.js',
  testEnvironment: 'node',
  transform: {
    '^.+\\.[tj]s$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.json' }]
  },
  moduleNameMapper: pathsToModuleNameMapper(baseTsconfig.compilerOptions.paths, {
    prefix: '<rootDir>/../../'
  }),
  moduleFileExtensions: ['ts', 'js', 'html'],
  coverageDirectory: '../../coverage/engines/research'
};
