import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import Components from 'unplugin-vue-components/vite'
import { AntDesignVueResolver } from 'unplugin-vue-components/resolvers'
import { fileURLToPath, URL } from 'node:url'
import { playgroundSessionPlugin } from './vite.playground-session.ts'

export default defineConfig(({ command, mode }) => ({
  base: command === 'serve' ? '/' : '/scoreboard-sport/',
  plugins: [
    vue(),
    ...(mode === 'test' ? [] : [playgroundSessionPlugin()]),
    Components({
      resolvers: [AntDesignVueResolver({ importStyle: false })],
    }),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    environment: 'happy-dom',
    include: ['src/**/*.spec.ts'],
  },
}))
