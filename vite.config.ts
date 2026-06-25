import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // pdfmake (vfs_fonts) est pré-bundlé dès le démarrage → évite la ré-optimisation
  // de Vite en cours de session, qui faisait basculer la forme du module et cassait
  // le chargement des polices (« Roboto-Medium.ttf not found »).
  optimizeDeps: {
    include: ['pdfmake/build/pdfmake', 'pdfmake/build/vfs_fonts'],
  },
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:3000',
    },
  },
});
