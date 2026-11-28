# New Time Bank — demonstracao academica

Projeto didatico de interface bancaria com cadastro, login e transferencias locais em MySQL. **Nao e um banco real e nao deve receber dados pessoais, senhas ou dinheiro reais.** O fluxo de pagamento de boletos continua sendo apenas uma demonstracao visual.

## Requisitos

- Node.js 20.6 ou superior
- MySQL 8 ou superior

## Configuracao local

1. Crie um banco local executando `schema.sql` no MySQL.
2. Copie `.env.example` para `.env` e informe as credenciais do seu banco local. Gere um valor longo e aleatorio para `SESSION_SECRET`.
3. Instale as dependencias com `npm install`.
4. Inicie com `npm start` e abra `http://localhost:8000`.

As senhas novas sao armazenadas com salt e scrypt. O servidor usa uma sessao assinada em cookie HttpOnly e SameSite; as paginas de conta e as rotas de transferencia exigem sessao. O remetente da transferencia e obtido da sessao, e o saldo e atualizado dentro de uma transacao.

Este exemplo ainda nao tem controles suficientes para operar como servico financeiro: faltam revisao independente de seguranca, rate limiting, auditoria, verificacao de identidade, protecao operacional e fluxo real de pagamentos. Use apenas dados ficticios em ambiente local.
