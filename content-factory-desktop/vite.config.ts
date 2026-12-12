import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

export default defineConfig({
  plugins: [react()],
  base: './',
  resolve: {
    alias: { '@': path.resolve(__dirname, 'src') }
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api/toutiao': {
        target: 'https://www.toutiao.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/toutiao/, ''),
        headers: { 'Referer': 'https://www.toutiao.com/' },
      },
      '/api/weibo': {
        target: 'https://weibo.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/weibo/, ''),
        headers: { 'Referer': 'https://weibo.com/' },
      },
      '/api/douyin': {
        target: 'https://www.iesdouyin.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/douyin/, ''),
        headers: { 'Referer': 'https://www.douyin.com/' },
      },
      '/api/zhihu': {
        target: 'https://api.zhihu.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/zhihu/, ''),
        headers: { 'Referer': 'https://www.zhihu.com/hot' },
      },
      '/api/bilibili': {
        target: 'https://app.bilibili.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/bilibili/, ''),
        headers: { 'Referer': 'https://www.bilibili.com/' },
      },
      '/api/llm': {
        target: 'http://127.0.0.1:3425',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/llm/, '/v1'),
      },
    },
  },
})