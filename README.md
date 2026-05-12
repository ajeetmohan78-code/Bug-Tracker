# Bug Tracker for Development Teams

A small full-stack bug tracking app with persistent Supabase/PostgreSQL storage, built for development teams.

## Features

- Log bugs with title, severity, progress, reporter name, estimated fix hours, and date reported.
- View a bug list with multi-select filters for progress and severity.
- Filter by date reported: this week, last two weeks, this month, or all time.
- Filter by reporter using a dropdown populated from unique reporter names.
- Update progress directly from the bug list.
- View analytics:
  - Pie chart for bug progress distribution.
  - Stacked weekly bar chart colored by severity.
  - Average time from `In Development` to `Live`.
  - Funnel chart for bug count at each progress stage.

## Run Locally

1. Install dependencies:

```bash
npm install
```

2. Create a Supabase project and copy the PostgreSQL connection string. For Render or a local Node server, use Supabase's session pooler connection string.

3. Create a `.env` file:

```bash
cp .env.example .env
```

4. Replace `DATABASE_URL` in `.env` with your Supabase PostgreSQL connection string.

5. Start the app:

```bash
npm start
```

Then open:

```text
http://localhost:3000
```

The app automatically creates the required PostgreSQL tables on startup. The same SQL is also available in `schema.sql` if you want to run it manually in the Supabase SQL Editor.

## Deployment

One simple deployment path is Render:

1. Push this project to GitHub.
2. Create a new Render Web Service from the GitHub repo.
3. Set the build command to `npm install`.
4. Set the start command to `npm start`.
5. Add environment variables:
   - `DATABASE_URL`: your Supabase PostgreSQL connection string
   - `PGSSLMODE`: `require`
   - `HOST`: `0.0.0.0`
6. Deploy and share the Render URL with the interviewer.
