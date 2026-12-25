# Nexora

Sistema de gestão financeira para pequenos e médios comércios.

## Tecnologias

- HTML
- CSS
- JavaScript
- Node.js
- Express
- PostgreSQL

## Requisitos

- Node.js 18 ou superior
- PostgreSQL
- npm

## Instalação

1. Instale as dependências:

   npm install

2. Crie um banco de dados chamado nexora no PostgreSQL.

3. Execute o conteúdo de database/schema.sql no banco.

4. Copie .env.example para .env.

5. Configure DATABASE_URL e SESSION_SECRET no arquivo .env.

6. Inicie o sistema:

   npm start

7. Acesse:

   http://localhost:3000

## Funcionalidades iniciais

- Cadastro de comércio e usuário.
- Login e logout.
- Sessão de usuário.
- Dashboard mensal.
- Cadastro de receitas e despesas.
- Listagem e exclusão de transações.

## Observações

Esta é uma versão inicial. Antes de utilizar com dados comerciais reais,
é necessário configurar HTTPS, armazenamento persistente e seguro
de sessões, proteção contra tentativas automatizadas de login,
validação adicional e backups do banco de dados.

As transações registradas nesta versão representam movimentações
financeiras. Elas não calculam lucro contábil, CMV ou impostos.
