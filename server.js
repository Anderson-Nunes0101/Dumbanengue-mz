import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { handleAssistantChat } from './server/assistant.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

app.disable('x-powered-by');
app.use('/api/assistant', express.json({ limit: '32kb' }));
app.post('/api/assistant/chat', handleAssistantChat);

app.use((req, res, next) => {
  const p = (req.path || '').toLowerCase();
  if (p.startsWith('/server/') || p === '/server' || p.startsWith('/api/') || p === '/api' || /\/\./.test(p)) {
    return res.status(404).end();
  }
  return next();
});

app.use(express.static(__dirname, {
  extensions: ['html'],
  dotfiles: 'ignore'
}));

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, HOST, () => {
  console.log(`Dumbanengue-mz server running at http://${HOST}:${PORT}`);
});
