import { defineConfig } from 'vite';
import { defaultPackPlugin } from './scripts/default-pack-plugin';
import { sandboxDocumentPlugin } from './scripts/sandbox-plugin';

// https://vitejs.dev/config
// The main build also writes the sandbox document (sandbox.html and its
// CSP) next to main.cjs (Story 3.5); main serves it as
// pack://_stage/sandbox.html. And the character pack the app ships with
// (default-pack.awpet, Story 3.10), which main installs at the first start.
export default defineConfig({
  plugins: [sandboxDocumentPlugin(), defaultPackPlugin()],
});
