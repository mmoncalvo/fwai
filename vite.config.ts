import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const root = path.dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': path.resolve(root, 'src'), '@shared': path.resolve(root, 'shared') },
    dedupe: ['react', 'react-dom'],
  },
  // Las páginas internas se cargan a demanda (lazy en App.tsx).
  build: { outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 600 },
})
