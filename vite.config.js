import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// `vite build --mode native` makes the bundle the Android app wraps (Capacitor):
// relative paths, no service worker, its own output folder.
export default defineConfig(({ mode }) => {
  const native = mode === 'native';
  return {
  // GitHub Pages serves from /Brackroot-Academy/; Vercel serves from the root
  // domain. Vercel sets VERCEL=1 in its build env, so resolve the base per host.
  base: native ? './' : process.env.VERCEL ? '/' : '/Brackroot-Academy/',
  build: native ? { outDir: 'dist-native' } : {},
  plugins: [
    react(),
    !native && VitePWA({
      registerType: 'autoUpdate',
      // Custom service worker (src/sw.js): same precaching as the generated one
      // used to do, plus push-notification handling for nudges.
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.js',
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}']
      },
      includeAssets: ['favicon.svg', 'icons/*.svg', 'icons/*.png'],
      manifest: {
        name: 'Brackroot Academy — Life Tracker',
        short_name: 'Brackroot',
        description: 'A cozy pixel-art life tracker',
        theme_color: '#FBF4E6',
        background_color: '#FBF4E6',
        display: 'standalone',
        orientation: 'portrait',
        start_url: './',
        icons: [
          // PNGs first: Android uses these for the launcher + notifications.
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          {
            src: 'icons/icon-192.svg',
            sizes: '192x192',
            type: 'image/svg+xml'
          },
          {
            src: 'icons/icon-512.svg',
            sizes: '512x512',
            type: 'image/svg+xml'
          },
          {
            src: 'icons/icon-512.svg',
            sizes: '512x512',
            type: 'image/svg+xml',
            purpose: 'maskable'
          }
        ],
        shortcuts: [
          {
            name: '\u{1F4FF} Habits',
            short_name: 'Habits',
            url: './?tab=habits',
            description: "Today's habits",
            icons: [{ src: 'icons/shortcut-habits.svg', sizes: '192x192', type: 'image/svg+xml' }]
          },
          {
            name: '\u{1F56F}️ Time',
            short_name: 'Time',
            url: './?tab=time',
            description: 'Log time',
            icons: [{ src: 'icons/shortcut-time.svg', sizes: '192x192', type: 'image/svg+xml' }]
          },
          {
            name: 'Quick Log',
            short_name: 'Log',
            url: './?tab=spend',
            description: 'Log an expense',
            icons: [{ src: 'icons/icon-192.svg', sizes: '192x192', type: 'image/svg+xml' }]
          }
        ]
      },
      // Fonts are self-hosted (woff2), so they're precached via the
      // injectManifest globPatterns above rather than runtime-cached.
    })
  ].filter(Boolean)
  };
});
