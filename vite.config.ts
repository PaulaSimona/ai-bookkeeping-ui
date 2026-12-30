import { build, defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'path';

// CON-6P (AM-537 A, AM-542 B 11): the foreman's page, field.html, is a build of
// its own, run after the client build. Not a second entry of this build: that
// would split the app's one script. It reads no config file (so not this one):
// no Tailwind, no '@' alias, nothing of the app. Its three files are
// dist/field.html and dist/assets/field-<hash>.{js,css}.
function fieldPage(): Plugin {
  let clientBuild = false;
  return {
    name: 'con6p-field-page',
    apply: 'build',
    configResolved(config) {
      clientBuild = !config.build.ssr;
    },
    async closeBundle() {
      if (!clientBuild) return;
      await build({
        configFile: false,
        root: __dirname,
        publicDir: false,
        logLevel: 'warn',
        plugins: [react()],
        build: {
          outDir: 'dist',
          emptyOutDir: false,
          copyPublicDir: false,
          modulePreload: false,
          rollupOptions: {
            input: path.resolve(__dirname, 'field.html'),
            output: {
              entryFileNames: 'assets/field-[hash].js',
              chunkFileNames: 'assets/field-[hash].js',
              assetFileNames: 'assets/field-[hash][extname]',
            },
          },
        },
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), fieldPage()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
});
