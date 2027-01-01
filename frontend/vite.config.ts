import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // 화면(5173)이 /api로 요청하면 FastAPI(8000)로 넘겨 준다.
    proxy: { '/api': 'http://127.0.0.1:8000' },
  },
})
