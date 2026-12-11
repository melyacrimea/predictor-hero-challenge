import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// (no @types/node in this project: read the env through globalThis)
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};

// BASE_PATH is set by the GitHub Pages workflow ("/<repo>/"); locally the site lives at "/".
export default defineConfig({
  base: env.BASE_PATH || '/',
  plugins: [react()],
  server: { port: 5173, host: true },
});
