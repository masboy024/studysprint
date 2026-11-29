import { defineConfig } from 'vite'

export default defineConfig({
  // Relative base so the built app also works when served from any static host
  // (GitHub Pages, Netlify, a school server) without path rewrites.
  base: './',
})
