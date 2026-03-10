# Jitterbit Order API

API REST para gerenciamento de pedidos desenvolvida em Node.js, Express e SQLite.

## Funcionalidades
- Criar pedido
- Buscar pedido por ID
- Listar pedidos
- Atualizar pedido
- Deletar pedido

## Instalação

```bash
npm install
npm start

URL base
http://localhost:3000

Endpoints

Criar pedido -> POST /order

Buscar pedido -> GET /order/:orderId

Listar pedidos -> GET /order/list

Atualizar pedido -> PUT /order/:orderId

Deletar pedido -> DELETE /order/:orderId

---

Rodar o projeto

No terminal:

```bash
npm start