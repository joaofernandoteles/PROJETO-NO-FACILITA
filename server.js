/**
 * ShopEasy Backend — OAuth 2.0 Mercado Livre
 * 
 * Este servidor guarda suas credenciais do ML (App ID + Secret)
 * e faz a troca do authorization_code pelo access_token em nome
 * dos seus usuários — sem expor suas chaves no frontend.
 * 
 * Deploy: Railway, Render, Fly.io, ou qualquer Node.js host.
 */

import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import fetch from 'node-fetch';

const app = express();
const PORT = process.env.PORT || 3001;

// ─────────────────────────────────────────────
// Suas credenciais ML ficam APENAS no servidor
// (nunca expostas ao frontend / usuários)
// ─────────────────────────────────────────────
const ML_APP_ID     = process.env.ML_APP_ID;     // App ID do seu app no ML Developer Center
const ML_SECRET     = process.env.ML_SECRET;     // Secret Key do seu app
const FRONTEND_URL  = process.env.FRONTEND_URL || 'http://localhost:5500'; // URL do seu ShopEasy
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || FRONTEND_URL).split(',').map(s => s.trim());

// ─────────────────────────────────────────────
// Middlewares
// ─────────────────────────────────────────────
app.use(express.json());
app.use(cors({
  origin: (origin, cb) => {
    // Permite requests sem origin (apps locais, Postman)
    if (!origin) return cb(null, true);
    if (ALLOWED_ORIGINS.some(o => origin.startsWith(o))) return cb(null, true);
    cb(new Error(`Origin bloqueada: ${origin}`));
  },
  methods: ['GET', 'POST', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

// ─────────────────────────────────────────────
// Health check
// ─────────────────────────────────────────────
app.get('/', (req, res) => {
  res.json({
    status: 'ok',
    service: 'ShopEasy Backend',
    version: '1.0.0',
    ml_configured: !!(ML_APP_ID && ML_SECRET)
  });
});

// ─────────────────────────────────────────────
// GET /ml/auth-url
// Retorna a URL de autorização do ML para o frontend
// O frontend redireciona o usuário para essa URL
// ─────────────────────────────────────────────
app.get('/ml/auth-url', (req, res) => {
  if (!ML_APP_ID) {
    return res.status(500).json({ error: 'ML_APP_ID não configurado no servidor' });
  }

  // A redirect_uri deve ser a URL do frontend que vai receber o ?code=
  // O frontend passa via query param qual é a sua URL atual
  const redirectUri = req.query.redirect_uri || FRONTEND_URL;

  const authUrl = new URL('https://auth.mercadolivre.com.br/authorization');
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('client_id', ML_APP_ID);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  // state opcional — pode usar para CSRF protection
  authUrl.searchParams.set('state', req.query.state || 'shopeasy');

  res.json({
    auth_url: authUrl.toString(),
    app_id: ML_APP_ID, // ID público, pode ser exposto
    redirect_uri: redirectUri
  });
});

// ─────────────────────────────────────────────
// POST /ml/token
// Troca o authorization_code pelo access_token
// O frontend envia o code, o servidor faz o POST
// ao ML com o client_secret (que o usuário nunca vê)
// ─────────────────────────────────────────────
app.post('/ml/token', async (req, res) => {
  const { code, redirect_uri } = req.body;

  if (!code) return res.status(400).json({ error: 'code é obrigatório' });
  if (!ML_APP_ID || !ML_SECRET) {
    return res.status(500).json({ error: 'Credenciais ML não configuradas no servidor' });
  }

  try {
    const mlRes = await fetch('https://api.mercadolibre.com/oauth/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Accept': 'application/json'
      },
      body: new URLSearchParams({
        grant_type:    'authorization_code',
        client_id:     ML_APP_ID,
        client_secret: ML_SECRET,
        code:          code,
        redirect_uri:  redirect_uri || FRONTEND_URL
      })
    });

    const data = await mlRes.json();

    if (!mlRes.ok) {
      console.error('[ML token error]', data);
      return res.status(mlRes.status).json({
        error: data.error_description || data.error || 'Erro ao trocar token',
        details: data
      });
    }

    // Retorna o token para o frontend
    // O frontend salva no localStorage do usuário
    res.json({
      access_token:  data.access_token,
      refresh_token: data.refresh_token,
      expires_in:    data.expires_in,   // segundos (21600 = 6h)
      user_id:       data.user_id,
      token_type:    data.token_type
    });

  } catch (err) {
    console.error('[ML token fetch error]', err);
    res.status(500).json({ error: 'Erro de rede ao contactar ML', details: err.message });
  }
});

// ─────────────────────────────────────────────
// POST /ml/refresh
// Renova o access_token usando o refresh_token
// ─────────────────────────────────────────────
app.post('/ml/refresh', async (req, res) => {
  const { refresh_token } = req.body;

  if (!refresh_token) return res.status(400).json({ error: 'refresh_token é obrigatório' });
  if (!ML_APP_ID || !ML_SECRET) {
    return res.status(500).json({ error: 'Credenciais ML não configuradas' });
  }

  try {
    const mlRes = await fetch('https://api.mercadolibre.com/oauth/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Accept': 'application/json'
      },
      body: new URLSearchParams({
        grant_type:    'refresh_token',
        client_id:     ML_APP_ID,
        client_secret: ML_SECRET,
        refresh_token: refresh_token
      })
    });

    const data = await mlRes.json();

    if (!mlRes.ok) {
      return res.status(mlRes.status).json({
        error: data.error_description || 'Erro ao renovar token',
        details: data
      });
    }

    res.json({
      access_token:  data.access_token,
      refresh_token: data.refresh_token || refresh_token,
      expires_in:    data.expires_in,
      user_id:       data.user_id
    });

  } catch (err) {
    res.status(500).json({ error: 'Erro de rede', details: err.message });
  }
});

// ─────────────────────────────────────────────
// GET /ml/me?access_token=...
// Busca dados do usuário ML autenticado
// ─────────────────────────────────────────────
app.get('/ml/me', async (req, res) => {
  const { access_token, user_id } = req.query;
  if (!access_token) return res.status(400).json({ error: 'access_token é obrigatório' });

  try {
    const url = user_id
      ? `https://api.mercadolibre.com/users/${user_id}`
      : 'https://api.mercadolibre.com/users/me';

    const mlRes = await fetch(url, {
      headers: { 'Authorization': `Bearer ${access_token}` }
    });
    const data = await mlRes.json();

    if (!mlRes.ok) {
      return res.status(mlRes.status).json({ error: data.message || 'Erro ao buscar usuário' });
    }

    res.json({
      id:       data.id,
      nickname: data.nickname,
      email:    data.email,
      site_id:  data.site_id,
      permalink: data.permalink
    });
  } catch (err) {
    res.status(500).json({ error: 'Erro de rede', details: err.message });
  }
});

// ─────────────────────────────────────────────
// POST /ml/items
// Proxy para publicar produto no ML
// O frontend envia payload + access_token do usuário
// ─────────────────────────────────────────────
app.post('/ml/items', async (req, res) => {
  const { access_token, item } = req.body;

  if (!access_token) return res.status(401).json({ error: 'access_token é obrigatório' });
  if (!item)         return res.status(400).json({ error: 'item (payload) é obrigatório' });

  try {
    const mlRes = await fetch('https://api.mercadolibre.com/items', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${access_token}`,
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      body: JSON.stringify(item)
    });

    const data = await mlRes.json();

    if (!mlRes.ok) {
      console.error('[ML publish error]', JSON.stringify(data, null, 2));
      const errMsg = data.message
        || data.cause?.[0]?.description
        || data.error
        || 'Erro ao publicar';
      return res.status(mlRes.status).json({ error: errMsg, details: data });
    }

    res.json({
      id:        data.id,
      permalink: data.permalink,
      status:    data.status,
      title:     data.title
    });

  } catch (err) {
    res.status(500).json({ error: 'Erro de rede', details: err.message });
  }
});

// ─────────────────────────────────────────────
// GET /ml/categories/predict?title=...
// Proxy para preditor de categorias ML
// ─────────────────────────────────────────────
app.get('/ml/categories/predict', async (req, res) => {
  const { title } = req.query;
  if (!title) return res.status(400).json({ error: 'title é obrigatório' });

  try {
    const mlRes = await fetch(
      `https://api.mercadolibre.com/sites/MLB/domain_discovery/search?limit=8&q=${encodeURIComponent(title)}&lang=pt`
    );
    const data = await mlRes.json();
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: 'Erro ao buscar categorias', details: err.message });
  }
});

// ─────────────────────────────────────────────
// Start
// ─────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`✅ ShopEasy Backend rodando na porta ${PORT}`);
  console.log(`   ML App ID: ${ML_APP_ID ? ML_APP_ID.substring(0,6) + '...' : '❌ NÃO CONFIGURADO'}`);
  console.log(`   ML Secret: ${ML_SECRET ? '✅ Configurado' : '❌ NÃO CONFIGURADO'}`);
  console.log(`   Frontend:  ${FRONTEND_URL}`);
});
