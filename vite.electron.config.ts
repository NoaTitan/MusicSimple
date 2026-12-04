import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import electron from 'vite-plugin-electron'

/** Builds the interface into dist/ and the desktop shell into dist-electron/. */
export default defineConfig({
  plugins: [
    vue(),
    electron({
      entry: 'electron/main.ts',
      vite: {
        build: {
          rolldownOptions: { external: ['@neteasecloudmusicapienhanced/api'] },
        },
      },
    }),
  ],
})
