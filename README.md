# ShopEasy Backend

Backend Node.js para o ShopEasy — gerencia o OAuth 2.0 com o Mercado Livre de forma segura. Suas credenciais ficam **apenas** no servidor; os usuários nunca as veem.

## Como funciona

```
Usuário clica               Frontend pede          Backend redireciona
"Conectar ML"    ──────►   auth-url ao backend  ──►  para mercadolivre.com.br
                                                            │
                                                            ▼
Frontend recebe             Backend troca           Usuário faz login no ML
?code=XXXX       ◄──────   code por token     ◄──   e autoriza o app
e salva token               (usando seu secret)
```

## Setup local

```bash
# 1. Instalar dependências
npm install

# 2. Configurar variáveis
cp .env.example .env
# Edite .env com seu App ID e Secret do ML

# 3. Rodar
npm run dev
```

## Deploy no Railway (recomendado — grátis)

1. Crie conta em [railway.app](https://railway.app)
2. Clique **"New Project" → "Deploy from GitHub"**
3. Suba este repositório no seu GitHub
4. No Railway, vá em **Variables** e adicione:
   - `ML_APP_ID` → seu App ID do ML Developer Center
   - `ML_SECRET` → sua Secret Key
   - `FRONTEND_URL` → URL do seu ShopEasy no Netlify
   - `ALLOWED_ORIGINS` → mesma URL (pode adicionar mais separadas por vírgula)
5. O Railway vai gerar uma URL tipo `https://shopeasy-backend.up.railway.app`
6. Cole essa URL no campo **VITE_BACKEND_URL** do seu frontend

## Deploy no Render (alternativa grátis)

1. Crie conta em [render.com](https://render.com)
2. **New Web Service** → conecte seu GitHub
3. Build Command: `npm install`
4. Start Command: `npm start`
5. Adicione as variáveis de ambiente (mesmas do Railway)

## Configurar no ML Developer Center

1. Acesse [developers.mercadolivre.com.br/devcenter](https://developers.mercadolivre.com.br/devcenter)
2. **Criar nova aplicação**
3. Preencha:
   - **Nome**: ShopEasy (ou o nome da sua ferramenta)
   - **URI de redirect**: `https://seu-site.netlify.app` (URL do frontend)
     > ⚠️ Deve ser exatamente a URL onde o ShopEasy está — sem barra no final
   - **Scopes**: marque `read` e `write` e `offline_access`
4. Copie o **App ID** e **Secret Key** para o `.env`

## Endpoints

| Método | Rota | Descrição |
|--------|------|-----------|
| GET | `/` | Health check |
| GET | `/ml/auth-url` | Retorna URL de autorização ML |
| POST | `/ml/token` | Troca code por access_token |
| POST | `/ml/refresh` | Renova access_token com refresh_token |
| GET | `/ml/me` | Dados do usuário ML autenticado |
| POST | `/ml/items` | Publica produto no ML |
| GET | `/ml/categories/predict` | Prediz categoria pelo título |

## Segurança

- ✅ Suas credenciais ML ficam **apenas** no servidor (variáveis de ambiente)
- ✅ CORS configurado para aceitar apenas seu frontend
- ✅ Cada usuário usa o próprio access_token para publicar
- ✅ O servidor nunca armazena tokens dos usuários (stateless)
- ✅ Nunca suba o `.env` para o GitHub (está no `.gitignore`)
