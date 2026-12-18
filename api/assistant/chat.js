import { handleAssistantChat } from '../../server/assistant.js';

const MAX_BODY_BYTES = 32 * 1024;

function sendJson(res, statusCode, payload) {
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    return res.status(statusCode).json(payload);
  }
  const body = JSON.stringify(payload);
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  return res.end(body);
}

function readRawBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let settled = false;

    req.on('data', chunk => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.length;
      if (total > MAX_BODY_BYTES) {
        settled = true;
        const err = new Error('Payload too large');
        err.statusCode = 413;
        reject(err);
        return;
      }
      chunks.push(buf);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks).toString('utf8'));
    });

    req.on('error', err => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

async function parseJsonBody(req) {
  const contentLength = Number(req.headers?.['content-length']);
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    const err = new Error('Payload too large');
    err.statusCode = 413;
    throw err;
  }

  if (req.body !== undefined && req.body !== null) {
    if (Buffer.isBuffer(req.body)) {
      if (req.body.length > MAX_BODY_BYTES) {
        const err = new Error('Payload too large');
        err.statusCode = 413;
        throw err;
      }
      return JSON.parse(req.body.toString('utf8') || '{}');
    }
    if (typeof req.body === 'string') {
      if (Buffer.byteLength(req.body, 'utf8') > MAX_BODY_BYTES) {
        const err = new Error('Payload too large');
        err.statusCode = 413;
        throw err;
      }
      return JSON.parse(req.body || '{}');
    }
    if (typeof req.body === 'object' && !Array.isArray(req.body)) {
      if (Buffer.byteLength(JSON.stringify(req.body), 'utf8') > MAX_BODY_BYTES) {
        const err = new Error('Payload too large');
        err.statusCode = 413;
        throw err;
      }
      return req.body;
    }
    const err = new Error('Invalid JSON body');
    err.statusCode = 400;
    throw err;
  }

  const raw = await readRawBody(req);
  if (!raw.trim()) return {};
  return JSON.parse(raw);
}

function ensureResponseAdapter(res) {
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    return res;
  }
  const adapter = Object.create(res);
  adapter.status = code => {
    res.statusCode = code;
    return adapter;
  };
  adapter.json = payload => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(payload));
    return adapter;
  };
  return adapter;
}

export default async function handler(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendJson(res, 405, { error: 'Método não permitido.' });
  }

  let body;
  try {
    body = await parseJsonBody(req);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return sendJson(res, 400, { error: 'Corpo JSON inválido.' });
    }
  } catch (err) {
    if (err?.statusCode === 413) {
      return sendJson(res, 413, { error: 'Pedido demasiado grande.' });
    }
    return sendJson(res, 400, { error: 'Corpo JSON inválido.' });
  }

  const reqWithBody = req.body === body ? req : Object.assign(Object.create(req), { body });
  const adaptedRes = ensureResponseAdapter(res);

  try {
    return await handleAssistantChat(reqWithBody, adaptedRes);
  } catch (err) {
    console.error('Vercel assistant handler error:', err?.name || 'Error');
    if (!res.headersSent) {
      return sendJson(res, 500, {
        error: 'Erro ao contactar o assistente virtual. Tente novamente em instantes.'
      });
    }
    return undefined;
  }
}
