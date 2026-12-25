// Builds the package for Microsoft Store: dist-store/OpenCapture-<version>.appx. Usage: npm run dist:store
// It is not signed: the Store signs it after certification. It can't be installed as is.
const { build, Platform, Arch } = require('electron-builder');
const path = require('path');
const pkg = require('../package.json');

const { nsis, publish, ...config } = pkg.build; // the installer and GitHub updates are not for the Store
build({
  targets: Platform.WINDOWS.createTarget('appx', Arch.x64),
  publish: 'never',
  projectDir: path.join(__dirname, '..'),
  config: {
    ...config,
    publish: null,
    directories: { output: 'dist-store' },
    win: { target: 'appx' },
    appx: {
      // From Partner Center > OpenCapture > Product Identity. They must match exactly.
      identityName: 'SharkyCodeAndMore.OpenCapture',
      publisher: 'CN=BE66561E-5CEB-475E-A62D-7682FA7C8FAC',
      publisherDisplayName: 'SharkyCodeAndMore',
      displayName: 'OpenCapture',
      applicationId: 'OpenCapture',
      backgroundColor: 'transparent',
      languages: ['en-US', 'es', 'fr'],
      minVersion: '10.0.19041.0',
      maxVersionTested: '10.0.26100.0',
      capabilities: ['runFullTrust'],
      artifactName: 'OpenCapture-${version}.${ext}',
    },
  },
}).then((files) => console.log(files.join('\n')), (err) => { console.error(err); process.exit(1); });
