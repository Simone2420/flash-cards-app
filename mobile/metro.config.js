const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, '..');

const config = getDefaultConfig(projectRoot);

// Watch the shared folder outside the mobile project directory
config.watchFolders = [
  path.resolve(workspaceRoot, 'shared')
];

module.exports = config;
