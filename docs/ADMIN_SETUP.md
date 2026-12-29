# Nexora Admin — configuração segura

A área administrativa fica em `/admin` e usa a mesma aplicação Node/Express e o banco Nexora. O login administrativo tem cookie separado do login dos clientes e não possui cadastro público.

## Variáveis obrigatórias no Render

Configure duas contas administrativas com e-mails distintos:
- `ADMIN_EMAIL_1`
- `ADMIN_PASSWORD_HASH_1`
- `ADMIN_EMAIL_2`
- `ADMIN_PASSWORD_HASH_2`

Gere cada hash localmente no terminal, sem enviar a senha ao GitHub ou ao ChatGPT:

```bash
node -e "require('bcryptjs').hash('SUA_SENHA_FORTE',12).then(console.log)"
```

Cole o resultado no campo de hash correspondente. Use senhas diferentes e fortes. Não publique os hashes em arquivos versionados.

## Banco de dados

Antes de executar a migração `database/migrations/20261229_nexora_admin_reports.sql`, gere e confirme um backup recuperável do banco de produção. A migração cria a tabela `financial_reports` e não altera as tabelas existentes. Não execute pelo painel SQL sem revisar o backup.

## Recursos incluídos

- Login administrativo separado, restrito aos dois e-mails configurados.
- Listagem e pesquisa de comércios.
- Consulta de lançamentos financeiros por comércio.
- Criação e correção de lançamentos.
- Criação, edição e publicação de relatórios individuais.
- Exibição dos relatórios publicados na área do respectivo cliente.
- Registro de criação, alteração e publicação no histórico `audit_logs`.
- Sincronização ao vivo entre sócios via PostgreSQL LISTEN/NOTIFY e Server-Sent Events, com fallback de consulta periódica.

## Publicação

Não faça merge ou deploy antes de:
1. Configurar as quatro variáveis de ambiente.
2. Aplicar a migração após backup.
3. Rodar `npm test`.
4. Testar isolamento entre dois clientes e entre conta cliente e administrador.
5. Testar os dois acessos administrativos em navegadores diferentes.
