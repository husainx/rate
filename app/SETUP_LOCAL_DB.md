# Setting Up Localhost PostgreSQL Database

## Option 1: Using Homebrew (macOS)

1. **Install PostgreSQL:**
   ```bash
   brew install postgresql@16
   ```

2. **Start PostgreSQL service:**
   ```bash
   brew services start postgresql@16
   ```

3. **Create a database:**
   ```bash
   createdb customer_ratings
   ```

4. **Or connect and create manually:**
   ```bash
   psql postgres
   ```
   Then in the PostgreSQL prompt:
   ```sql
   CREATE DATABASE customer_ratings;
   \q
   ```

## Option 2: Using Docker

1. **Run PostgreSQL container:**
   ```bash
   docker run --name postgres-ratings \
     -e POSTGRES_PASSWORD=postgres \
     -e POSTGRES_DB=customer_ratings \
     -p 5432:5432 \
     -d postgres:16
   ```

2. **Connection string:**
   ```
   DATABASE_URL=postgresql://postgres:postgres@localhost:5432/customer_ratings
   ```

## Option 3: Using Postgres.app (macOS GUI)

1. Download from: https://postgresapp.com/
2. Install and start the app
3. Click "Initialize" to create a new server
4. Create database via the GUI or command line

## Configure Your .env.local

Create a `.env.local` file in the project root:

```env
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/customer_ratings
AUTH_SECRET=your-generated-secret-here
AUTH_TRUST_HOST=true
NEXTAUTH_URL=http://localhost:3000
```

**Note:** Replace `postgres:postgres` with your actual PostgreSQL username and password if different.

## Common Connection String Formats

- **Default local setup:**
  ```
  postgresql://postgres:postgres@localhost:5432/customer_ratings
  ```

- **Custom user:**
  ```
  postgresql://your_username:your_password@localhost:5432/customer_ratings
  ```

- **Different port:**
  ```
  postgresql://postgres:postgres@localhost:5433/customer_ratings
  ```

## Verify Connection

Test your connection:
```bash
psql postgresql://postgres:postgres@localhost:5432/customer_ratings
```

## Initialize Database

Once connected, run migrations to create the database schema:

```bash
npm run db:migrate
```

This will create all the tables (locations, devices, ratings, users, etc.) in your database.

## Seed Development Data

To populate your database with test data for development:

```bash
npm run db:seed
```

This creates sample locations, devices, ratings, and an admin user for testing.

### Alternative: Quick Prototyping

For rapid development without generating migration files, you can use:

```bash
npm run db:push
```

⚠️ **Note:** This bypasses migration history and should only be used for local prototyping.

For more details on the database workflow, see [DATABASE_WORKFLOW.md](./DATABASE_WORKFLOW.md).

## Troubleshooting

**Connection refused:**
- Make sure PostgreSQL is running: `brew services list` (macOS) or check Docker container
- Verify port 5432 is not blocked

**Authentication failed:**
- Check username/password in DATABASE_URL
- For Homebrew installs, default user is usually your macOS username

**Database doesn't exist:**
- Create it: `createdb customer_ratings`
- Or connect to postgres and run: `CREATE DATABASE customer_ratings;`
