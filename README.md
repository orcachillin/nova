# Nova
Open source general purpose/moderation bot

[Get Nova](https://gart.sh/l/get-nova)

## Setup

```sh
cp .env.example .env
npm install
npm run build
npm run db:up      # create the tables
npm start
```

The bot needs a PostgreSQL database (see `DB_*` in `.env`). A missing database is not fatal: the
bot starts anyway and logs that it is running without one.

### Database

Entities are declared with MikroORM's `defineEntity` schemas in `src/modules/*/entities`, so no
decorators or metadata reflection are involved. The schema is read from `dist`, which means
`npm run build` runs first in every `db:*` script.

```
npm run db:create    # generate a migration from the current entities
npm run db:up        # apply pending migrations
npm run db:down      # roll back the last migration
npm run db:list      # list applied and pending migrations
npm run db:check     # check that the schema matches the migrations
npm run db:baseline  # mark pending migrations as applied without running them
```
