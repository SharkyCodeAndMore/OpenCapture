// Where the private key lives: outside the project, so it can't be committed.
const os = require('os');
const path = require('path');
exports.KEY_FILE = process.env.OC_UPDATE_KEY || path.join(os.homedir(), '.tauri', 'opencapture.key');
