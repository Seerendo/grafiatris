# Grafiatris

A hospital information system: _grafo_ (graph) and _iatría_ (medicine). Patients, appointments, nursing and medical care, with the
people who look after somebody as the only ones who see their record.

> **Not for real patients yet.** What is missing is in [docs/DESIGN.md](docs/DESIGN.md#before-the-first-real-patient).

It began as the Salud module of Grafito, a manager of documents and projects, and left it because a clinical record is not a
document: there, whoever ran the installation could read all of it. Here **nobody sees everything** ([docs/ACCESS.md](docs/ACCESS.md)).

## Run it

Docker is enough. Copy `.env.example` to `.env`, give the two passwords a value, and:

```sh
docker compose up -d --build --wait
docker compose exec app cat /app/.data/secrets/first-admin-password
```

Open <http://127.0.0.1:8090> and come in as `admin` with that password, which is good for once. Then, in **Administración**, make an
account for whoever directs (**Cuentas**), create the centre and give them its direction (**Centros**). They make the team in **Equipo**. `admin` sees no patient.

The key that opens the records is in the volume `grafiatris_secrets`. **Keep a copy of it apart from the database**: without it
nobody can read them, and there is no other way in.

### Copies

The service `backup` leaves a copy of the database in `./backups` every day, and keeps them for fourteen. When there is none of the
last day, `docker compose ps` says it is unhealthy.

```sh
docker compose exec backup sh /grafiatris-backup now      # one more
docker compose exec backup sh /grafiatris-backup check    # the last one restores, in a database that is thrown away
docker compose exec backup sh /grafiatris-backup list
```

To go back to one of them, which first makes a copy of what there is:

```sh
docker compose stop app
docker compose exec backup sh /grafiatris-backup restore grafiatris-20270101-170000.dump
docker compose start app
```

They are on the same disk: take them to another machine too. On a new one, the key has to be there before the application starts.

A server can follow `main` by itself, with a copy before each change and the way back: [docs/DEPLOY.md](docs/DEPLOY.md).

## Work on it

Node 24 or later. Without `DATABASE_URL` it keeps its data in `.data/`, with a PostgreSQL inside the process.

```sh
npm ci
npm run dev        # http://127.0.0.1:8090
npm run typecheck
npm run lint
npm test
```

The browser tests go against a stack of their own, with its data and ports, and need Playwright:

```sh
docker compose -f docker-compose.test.yml up -d --build --wait
node --test --test-concurrency=1 "tests/e2e/*.e2e.mjs"
```

| Folder                  | Holds                                                            |
| ----------------------- | ---------------------------------------------------------------- |
| `migrations/`           | The database, applied when the server starts to be used          |
| `src/domain/`           | Rules with no server and no screen: ages, catalogues, codes      |
| `src/server/clinic/`    | What is done with patients. Everything goes through `door.ts`    |
| `src/server/`           | Accounts, sessions, keys, the log, and the graph                 |
| `src/components/clinic` | The screens of care                                              |
| `src/components/admin`  | The team of a centre, and the installation                       |
| `src/components/brand`  | The mark, drawn with `--color-mark` of the theme in `styles.css` |

[Grafeno](docker/grafeno/Dockerfile) holds who is whose, only with ids. Without it everything else works.

## Licence

[AGPL-3.0](LICENSE), that of Grafito, from which part of this code comes.
