import {exec} from 'node:child_process';
import {start} from './server.mjs';

const url = 'http://127.0.0.1:4173/';
const server = start(4173);
server.once('listening', () => {
  console.log(`Open ${url} (Press Ctrl+C to stop)`);
  exec(`start "" "${url}"`, error => {
    if (error) console.error('Could not open the browser. Open the URL above manually.');
  });
});
server.on('error', error => {
  console.error(error.code === 'EADDRINUSE' ? 'Port 4173 is already in use.' : error.message);
  process.exitCode = 1;
});
