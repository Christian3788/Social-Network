import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';
import express from 'express';
import http from 'http';
import path from 'path';
import { csrfProtect } from './backend/pkg/auth.ts';
import { runMigrations, seedInitialCommunity } from './backend/pkg/db/sqlite/sqlite.ts';
import { apiRouter } from './backend/pkg/routes.ts';
import { serveUpload } from './backend/pkg/uploads.ts';
import { attachWebSocketServer } from './backend/pkg/ws.ts';

dotenv.config();

async function startServer() {
  // 1. Run SQLite schema migrations & initial community seed
  const migrationStatus = runMigrations();
  seedInitialCommunity();
  console.log(
    `SQLite ready (${migrationStatus.total} migrations verified, ${migrationStatus.applied.length} newly applied)`
  );

  const app = express();
  app.set('trust proxy', 1);

  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());

  // Safe uploaded image serving (JPEG, PNG, GIF)
  app.get('/uploads/:filename', serveUpload);

  // API routes with CSRF defense
  app.use('/api', csrfProtect, apiRouter);

  // Multer & Express JSON error handler
  app.use(
    (
      err: Error,
      _req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (err) {
        res.status(400).json({ error: err.message || 'Request failed' });
        return;
      }
      next();
    }
  );

  const httpServer = http.createServer(app);
  attachWebSocketServer(httpServer);

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT || 3000);
  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Commons social network running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
