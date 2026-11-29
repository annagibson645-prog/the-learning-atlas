import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://annagibson645-prog.github.io',
  base: process.env.GITHUB_ACTIONS ? '/the-learning-atlas/' : '/',
  output: 'static',
});
