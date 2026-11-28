// node --import ./tools/brick-register.mjs brick/main.js
// Runs the Brick's app under Node against tools/brick-host.mjs.
import { register } from 'node:module';
register('./brick-loader.mjs', import.meta.url);
