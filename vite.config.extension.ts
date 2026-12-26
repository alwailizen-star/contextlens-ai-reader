import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { defineConfig } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default defineConfig(() => {
  return {
    base: './',
    define: {
      'import.meta.env.VITE_APP_TARGET': JSON.stringify('extension'),
    },
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'copy-extension-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) return;
          const distDir = path.resolve(__dirname, 'dist-extension');
          if (!fs.existsSync(distDir)) return;

          // Copy manifest, background service worker, and icons
          const extDir = path.resolve(__dirname, 'extension');
          for (const file of ['manifest.json', 'background.js']) {
            const from = path.join(extDir, file);
            if (fs.existsSync(from)) {
              fs.copyFileSync(from, path.join(distDir, file));
            }
          }
          const iconsSrc = path.join(extDir, 'icons');
          if (fs.existsSync(iconsSrc)) {
            fs.cpSync(iconsSrc, path.join(distDir, 'icons'), {
              recursive: true,
              force: true,
            });
          }

          // Copy unbundled src/assets if present
          const srcAssets = path.resolve(__dirname, 'src/assets');
          if (fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, path.join(distDir, 'src/assets'), {
              recursive: true,
              force: true,
            });
          }

          // Copy PDF.js runtime assets locally for offline MV3 PDF rendering
          const pdfjsSrc = path.resolve(__dirname, 'node_modules/pdfjs-dist');
          const pdfjsDist = path.join(distDir, 'pdfjs');
          if (fs.existsSync(pdfjsSrc)) {
            for (const sub of ['cmaps', 'standard_fonts', 'iccs', 'wasm']) {
              const from = path.join(pdfjsSrc, sub);
              if (fs.existsSync(from)) {
                fs.cpSync(from, path.join(pdfjsDist, sub), {
                  recursive: true,
                  force: true,
                });
              }
            }
          }
        },
      },
    ],
    build: {
      outDir: 'dist-extension',
      emptyOutDir: true,
    },
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
  };
});
