# Incident Board: a containerized application with Docker

[Versão em português](README.pt-BR.md)

A small web application split into three containers, built to practice how containers are packaged, connected, protected and tested. It records when a service fails, when it recovers, and the mean time to recovery (MTTR).

This is a lab project that runs on your own computer. It has no login and is not meant to be exposed to the internet.

![Incident Board with two example incidents](docs/screenshot.png)

## Architecture

```mermaid
flowchart LR
  user([Browser]) -->|127.0.0.1:8080| web
  subgraph edge [network: edge]
    web[frontend<br>nginx]
    api[backend<br>Node.js API]
  end
  subgraph data [network: data, internal]
    db[(database<br>PostgreSQL 16)]
  end
  web -->|/api| api
  api --> db
  db --- vol[/volume: db-data/]
```

| Container | Technology | Why |
| --- | --- | --- |
| `frontend` | Static page served by nginx | Light, and hands `/api` over to the backend, so only one port is published |
| `backend` | Node.js 22, without a web framework | One dependency (`pg`), so there is less to update |
| `database` | PostgreSQL 16 | Well known, and lets the API use a user with few permissions |

## Run it

You need Docker with Compose, and Bash (on Windows, Git Bash).

```bash
bash scripts/setup.sh            # creates .env with random passwords
docker compose up -d --build --wait
```

Open http://127.0.0.1:8080. If the port is taken, change `WEB_PORT` in `.env`.

## Everyday commands

| Task | Command |
| --- | --- |
| See the containers and their health | `docker compose ps` |
| Follow the logs | `docker compose logs -f` |
| Call the API | `curl http://127.0.0.1:8080/api/incidents` |
| See the health check history | `docker inspect -f '{{json .State.Health}}' incident-board-backend-1` |
| See networks and volumes | `docker network ls` and `docker volume ls` |
| Rebuild after a change | `docker compose up -d --build` |
| Stop and keep the data | `docker compose down` |
| Stop and **erase the data** | `docker compose down -v` |

## API

| Method and path | What it does |
| --- | --- |
| `GET /api/incidents` | Last 100 incidents |
| `POST /api/incidents` | Opens one: `{"service":"search","title":"Slow results","severity":"low"}` |
| `POST /api/incidents/:id/resolve` | Marks it as recovered |
| `GET /api/stats` | Total, open and MTTR in seconds |

## Tests

```bash
bash scripts/smoke-test.sh
```

It starts a separate copy with its own volume and port, runs 21 checks and removes the copy. Your data is not touched. It checks that:

- the application works, and refuses invalid data;
- no container runs as root, and the frontend cannot reach the database;
- the API user cannot delete rows, and no password is inside the images;
- the page stays up when the database stops, and the API reconnects by itself;
- the data survives when every container is recreated.

The API unit tests run inside the image build: if one fails, there is no image.

## How it works

**Image layers.** The package files are copied before the code, so changing the code does not reinstall the dependencies. Build tools and tests stay in earlier stages. The final backend image is Alpine plus the Node.js program, without npm.

**Networks.** `edge` connects the frontend and the backend. `data` is internal, without internet access, and connects the backend and the database. The frontend has no path to the database.

**Volume.** `db-data` keeps the database. The containers can be deleted and recreated without losing it.

**Health checks.** `/healthz` says the process is alive; `/readyz` says it can reach the database, and is what Docker checks. Each container waits for the previous one to be healthy: database, backend, frontend. Docker restarts a container that exits (`unless-stopped`), but not one that is only unhealthy.

**Protection.** No root user, read-only file systems, no Linux capabilities, memory limits, and one published port, only on this computer.

**Configuration.** Everything comes from `.env`, which is not in Git. The passwords are passed as environment variables, so anyone who can use Docker on the computer can read them. In production I would use a secret manager.

**Logs.** One JSON line per request on the standard output, collected by Docker, up to 30 MB per container.

## Measured results

Measured on December 31, 2026, with Docker 29.10 on Windows.

| | Simple image (`node:22`, one stage) | This project |
| --- | --- | --- |
| Backend image size | 1.63 GB | 208 MB |
| High or critical flaws (Trivy) | 683 | 0 |

- The frontend image has 28 MB and the database image 441 MB, also without high or critical flaws on that date. New flaws appear over time: rebuild with `docker compose build --pull --no-cache` and scan again.
- Idle memory: between 47 and 64 MB for the three containers.
- After a code change, the backend rebuild took 2.6 s, about the same as the simple image. With only one dependency, the layer cache makes little difference here.

**What the scan changed:** the first version used a ready-made nginx image. Trivy found 19 high or critical flaws in it, even after updating its packages. Changing to the Alpine nginx package brought it to 0 and made the image smaller.

## Troubleshooting

| Problem | What to do |
| --- | --- |
| `run scripts/setup.sh first` | The `.env` file is missing: run the script |
| `port is already allocated` | Change `WEB_PORT` in `.env` |
| The backend is `unhealthy` | `docker compose logs backend database`; usually the database is not reachable |
| `password authentication failed` | The passwords are only set when the volume is created. If you changed `.env` later, restore the old value, or run `docker compose down -v`, which erases the data |
| The page opens but shows an API error | `docker compose ps`: the backend or the database has stopped |
