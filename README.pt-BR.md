# Incident Board: uma aplicação em containers com Docker

[English version](README.md)

Uma aplicação web pequena, dividida em três containers, feita para praticar como empacotar, conectar, proteger e testar containers. Ela registra quando um serviço falha, quando volta e o tempo médio de recuperação (MTTR).

É um projeto de laboratório, que roda no próprio computador. Não tem login e não foi feito para ficar exposto na internet.

![Incident Board com dois incidentes de exemplo](docs/screenshot.png)

## Arquitetura

```mermaid
flowchart LR
  user([Navegador]) -->|127.0.0.1:8080| web
  subgraph edge [rede: edge]
    web[frontend<br>nginx]
    api[backend<br>API em Node.js]
  end
  subgraph data [rede: data, interna]
    db[(database<br>PostgreSQL 16)]
  end
  web -->|/api| api
  api --> db
  db --- vol[/volume: db-data/]
```

| Container | Tecnologia | Motivo |
| --- | --- | --- |
| `frontend` | Página estática servida pelo nginx | É leve e repassa `/api` ao backend, então só uma porta é publicada |
| `backend` | Node.js 22, sem framework web | Uma única dependência (`pg`): menos para atualizar |
| `database` | PostgreSQL 16 | É conhecido e permite dar à API um usuário com poucas permissões |

## Como executar

É preciso ter o Docker com Compose e o Bash (no Windows, o Git Bash).

```bash
bash scripts/setup.sh            # cria o .env com senhas aleatórias
docker compose up -d --build --wait
```

Abra http://127.0.0.1:8080. Se a porta estiver ocupada, mude `WEB_PORT` no `.env`.

## Comandos do dia a dia

| Tarefa | Comando |
| --- | --- |
| Ver os containers e a saúde deles | `docker compose ps` |
| Acompanhar os logs | `docker compose logs -f` |
| Chamar a API | `curl http://127.0.0.1:8080/api/incidents` |
| Ver o histórico da verificação de saúde | `docker inspect -f '{{json .State.Health}}' incident-board-backend-1` |
| Ver redes e volumes | `docker network ls` e `docker volume ls` |
| Reconstruir após uma mudança | `docker compose up -d --build` |
| Parar e manter os dados | `docker compose down` |
| Parar e **apagar os dados** | `docker compose down -v` |

## API

| Método e endereço | O que faz |
| --- | --- |
| `GET /api/incidents` | Últimos 100 incidentes |
| `POST /api/incidents` | Abre um: `{"service":"search","title":"Slow results","severity":"low"}` |
| `POST /api/incidents/:id/resolve` | Marca como recuperado |
| `GET /api/stats` | Total, abertos e MTTR em segundos |

## Testes

```bash
bash scripts/smoke-test.sh
```

O script sobe uma cópia separada, com volume e porta próprios, faz 21 verificações e remove a cópia. Seus dados não são tocados. Ele confere que:

- a aplicação funciona e recusa dados inválidos;
- nenhum container roda como root, e o frontend não alcança o banco;
- o usuário da API não consegue apagar registros, e não há senha nas imagens;
- a página continua no ar quando o banco para, e a API reconecta sozinha;
- os dados continuam depois de recriar todos os containers.

Os testes unitários da API rodam durante a construção da imagem: se um falhar, a imagem não é criada.

## Como funciona

**Camadas da imagem.** Os arquivos de pacotes são copiados antes do código, então mudar o código não reinstala as dependências. Ferramentas de construção e testes ficam nas etapas anteriores. A imagem final do backend é o Alpine com o programa do Node.js, sem npm.

**Redes.** A `edge` liga o frontend ao backend. A `data` é interna, sem acesso à internet, e liga o backend ao banco. O frontend não tem caminho até o banco.

**Volume.** O `db-data` guarda o banco. Os containers podem ser apagados e recriados sem perder os dados.

**Verificações de saúde.** `/healthz` diz que o processo está vivo; `/readyz` diz que ele alcança o banco, e é o que o Docker consulta. Cada container espera o anterior ficar saudável: banco, backend, frontend. O Docker reinicia um container que encerra (`unless-stopped`), mas não um que está apenas `unhealthy`.

**Proteção.** Sem usuário root, sistema de arquivos somente leitura, sem capacidades especiais do Linux, limites de memória e uma única porta publicada, só neste computador.

**Configuração.** Tudo vem do `.env`, que não vai para o Git. As senhas são passadas por variáveis de ambiente, então quem pode usar o Docker no computador consegue lê-las. Em produção, eu usaria um gerenciador de segredos.

**Logs.** Uma linha em JSON por requisição na saída padrão, recolhida pelo Docker, até 30 MB por container.

## Resultados medidos

Medidos em 31/12/2026, com Docker 29.10 no Windows.

| | Imagem simples (`node:22`, uma etapa) | Este projeto |
| --- | --- | --- |
| Tamanho da imagem do backend | 1,63 GB | 208 MB |
| Falhas altas ou críticas (Trivy) | 683 | 0 |

- A imagem do frontend tem 28 MB e a do banco, 441 MB, também sem falhas altas ou críticas nessa data. Novas falhas surgem com o tempo: reconstrua com `docker compose build --pull --no-cache` e repita a varredura.
- Memória em repouso: entre 47 e 64 MB nos três containers.
- Depois de mudar o código, reconstruir o backend levou 2,6 s, quase o mesmo que a imagem simples. Com uma só dependência, o cache das camadas faz pouca diferença aqui.

**O que a varredura mudou:** a primeira versão usava uma imagem pronta do nginx. O Trivy encontrou 19 falhas altas ou críticas nela, mesmo com os pacotes atualizados. A troca pelo pacote nginx do Alpine levou o número a 0 e deixou a imagem menor.

## Solução de problemas

| Problema | O que fazer |
| --- | --- |
| `run scripts/setup.sh first` | Falta o arquivo `.env`: execute o script |
| `port is already allocated` | Mude `WEB_PORT` no `.env` |
| O backend está `unhealthy` | `docker compose logs backend database`; em geral, o banco não está acessível |
| `password authentication failed` | As senhas só são definidas quando o volume é criado. Se você mudou o `.env` depois, volte ao valor antigo ou execute `docker compose down -v`, que apaga os dados |
| A página abre, mas mostra erro da API | `docker compose ps`: o backend ou o banco parou |
