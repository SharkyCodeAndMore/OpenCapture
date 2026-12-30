// Builds the test app: dist-test/OCe-Claude-Test-Setup-<version>-test.exe. Usage: npm run dist:test
// It installs next to OpenCapture with its own name, icon, settings and files. It has no updates and is never published.
const { build, Platform, Arch } = require('electron-builder');
const fs = require('fs');
const path = require('path');
const pkg = require('../package.json');

const NAME = 'OCe Claude Test';
const root = path.join(__dirname, '..');
const icon = fs.existsSync(path.join(root, 'build', 'icon-beta.ico')) ? 'build/icon-beta.ico' : 'build/icon.ico';
const [major, minor] = pkg.version.split('.');
const version = process.argv[2] || `${major}.${Number(minor) + 1}.0-test.1`;
const { publish, ...config } = pkg.build;
build({
  targets: Platform.WINDOWS.createTarget('nsis', Arch.x64),
  publish: 'never',
  projectDir: root,
  config: {
    ...config,
    appId: 'local.ocetest.app',
    productName: NAME,
    publish: null,
    extraMetadata: { name: 'oce-claude-test', productName: NAME, version, testBuild: NAME },
    directories: { output: 'dist-test' },
    compression: 'normal',
    // OpenClips recognizes the console by the name of the .exe, so it has to stay the same.
    win: { target: 'nsis', icon, executableName: 'OpenCapture' },
    nsis: { ...config.nsis, createDesktopShortcut: false, shortcutName: NAME, uninstallDisplayName: NAME, artifactName: 'OCe-Claude-Test-Setup-${version}.${ext}' },
  },
}).then((files) => console.log(files.join('\n')), (err) => { console.error(err); process.exit(1); });
