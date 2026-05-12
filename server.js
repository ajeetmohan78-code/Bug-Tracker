const http = require("http");
const fs = require("fs");
const path = require("path");
const { Pool } = require("pg");

loadLocalEnv();

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || (process.env.RENDER ? "0.0.0.0" : "127.0.0.1");
const PUBLIC_DIR = path.join(__dirname, "public");
const DATABASE_URL = process.env.DATABASE_URL;

const SEVERITIES = ["Critical", "High", "Medium", "Low", "Trivial"];
const PROGRESS_STAGES = [
  "Not Started",
  "In Development",
  "In Code Review",
  "In QA",
  "Ready for Release",
  "Live"
];

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon"
};

if (!DATABASE_URL) {
  console.error("Missing DATABASE_URL. Add it to .env locally or your hosting provider's environment variables.");
  process.exit(1);
}

const pool = new Pool({
  connectionString: DATABASE_URL,
  ssl: process.env.PGSSLMODE === "disable" ? false : { rejectUnauthorized: false }
});

function loadLocalEnv() {
  const envPath = path.join(__dirname, ".env");
  if (!fs.existsSync(envPath)) return;

  fs.readFileSync(envPath, "utf8")
    .split(/\r?\n/)
    .forEach((line) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) return;
      const equalsIndex = trimmed.indexOf("=");
      if (equalsIndex === -1) return;
      const key = trimmed.slice(0, equalsIndex).trim();
      const value = trimmed.slice(equalsIndex + 1).trim().replace(/^["']|["']$/g, "");
      if (key && !process.env[key]) process.env[key] = value;
    });
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body)
  });
  res.end(body);
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 1_000_000) {
        req.destroy();
        reject(new Error("Request body is too large."));
      }
    });
    req.on("end", () => {
      if (!body) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(body));
      } catch (error) {
        reject(new Error("Request body must be valid JSON."));
      }
    });
    req.on("error", reject);
  });
}

function validateBugInput(input) {
  const title = String(input.title || "").trim();
  const severity = String(input.severity || "");
  const progress = String(input.progress || "");
  const reporterName = String(input.reporterName || "").trim();
  const estimatedFixHours = Number(input.estimatedFixHours);
  const dateReported = String(input.dateReported || "");

  if (!title) return "Bug Title is required.";
  if (!SEVERITIES.includes(severity)) return "Severity must be one of the supported values.";
  if (!PROGRESS_STAGES.includes(progress)) return "Bug Progress must be one of the supported values.";
  if (!reporterName) return "Reporter Name is required.";
  if (!Number.isFinite(estimatedFixHours) || estimatedFixHours < 0) return "Estimated Fix Time must be a non-negative number.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateReported)) return "Date Reported must use YYYY-MM-DD format.";

  return null;
}

function mapBug(row) {
  return {
    id: row.id,
    title: row.title,
    severity: row.severity,
    progress: row.progress,
    reporterName: row.reporter_name,
    estimatedFixHours: Number(row.estimated_fix_hours),
    dateReported: row.date_reported,
    createdAt: row.created_at
  };
}

function mapProgressEvent(row) {
  return {
    id: row.id,
    bugId: row.bug_id,
    progress: row.progress,
    changedAt: row.changed_at
  };
}

async function ensureDatabase() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS bugs (
      id BIGSERIAL PRIMARY KEY,
      title TEXT NOT NULL,
      severity TEXT NOT NULL CHECK (severity IN ('Critical', 'High', 'Medium', 'Low', 'Trivial')),
      progress TEXT NOT NULL CHECK (progress IN ('Not Started', 'In Development', 'In Code Review', 'In QA', 'Ready for Release', 'Live')),
      reporter_name TEXT NOT NULL,
      estimated_fix_hours NUMERIC(8, 2) NOT NULL CHECK (estimated_fix_hours >= 0),
      date_reported DATE NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS progress_events (
      id BIGSERIAL PRIMARY KEY,
      bug_id BIGINT NOT NULL REFERENCES bugs(id) ON DELETE CASCADE,
      progress TEXT NOT NULL CHECK (progress IN ('Not Started', 'In Development', 'In Code Review', 'In QA', 'Ready for Release', 'Live')),
      changed_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE INDEX IF NOT EXISTS idx_bugs_progress ON bugs(progress);
    CREATE INDEX IF NOT EXISTS idx_bugs_severity ON bugs(severity);
    CREATE INDEX IF NOT EXISTS idx_bugs_reporter ON bugs(reporter_name);
    CREATE INDEX IF NOT EXISTS idx_bugs_date_reported ON bugs(date_reported);
    CREATE INDEX IF NOT EXISTS idx_progress_events_bug ON progress_events(bug_id, progress, changed_at);
  `);
}

async function getBugs() {
  const result = await pool.query(`
    SELECT
      id::int,
      title,
      severity,
      progress,
      reporter_name,
      estimated_fix_hours,
      to_char(date_reported, 'YYYY-MM-DD') AS date_reported,
      to_char(created_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS created_at
    FROM bugs
    ORDER BY date_reported DESC, id DESC;
  `);
  return result.rows.map(mapBug);
}

async function getProgressEvents() {
  const result = await pool.query(`
    SELECT
      id::int,
      bug_id::int,
      progress,
      to_char(changed_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS changed_at
    FROM progress_events
    ORDER BY changed_at ASC, id ASC;
  `);
  return result.rows.map(mapProgressEvent);
}

async function getReporterNames() {
  const result = await pool.query(`
    SELECT DISTINCT reporter_name AS name
    FROM bugs
    ORDER BY reporter_name ASC;
  `);
  return result.rows.map((row) => row.name);
}

async function createBug(input) {
  const error = validateBugInput(input);
  if (error) {
    const validationError = new Error(error);
    validationError.statusCode = 400;
    throw validationError;
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const insertResult = await client.query(
      `
        INSERT INTO bugs (title, severity, progress, reporter_name, estimated_fix_hours, date_reported)
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING
          id::int,
          title,
          severity,
          progress,
          reporter_name,
          estimated_fix_hours,
          to_char(date_reported, 'YYYY-MM-DD') AS date_reported,
          to_char(created_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS created_at;
      `,
      [
        input.title.trim(),
        input.severity,
        input.progress,
        input.reporterName.trim(),
        Number(input.estimatedFixHours),
        input.dateReported
      ]
    );

    await client.query(
      "INSERT INTO progress_events (bug_id, progress) VALUES ($1, $2);",
      [insertResult.rows[0].id, input.progress]
    );
    await client.query("COMMIT");

    return mapBug(insertResult.rows[0]);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function updateBugProgress(id, progress) {
  const bugId = Number(id);
  if (!Number.isInteger(bugId) || bugId <= 0) {
    const error = new Error("Bug id must be a positive integer.");
    error.statusCode = 400;
    throw error;
  }
  if (!PROGRESS_STAGES.includes(progress)) {
    const error = new Error("Bug Progress must be one of the supported values.");
    error.statusCode = 400;
    throw error;
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const existing = await client.query("SELECT id, progress FROM bugs WHERE id = $1;", [bugId]);
    if (!existing.rows[0]) {
      const error = new Error("Bug not found.");
      error.statusCode = 404;
      throw error;
    }

    if (existing.rows[0].progress !== progress) {
      await client.query("UPDATE bugs SET progress = $1 WHERE id = $2;", [progress, bugId]);
      await client.query("INSERT INTO progress_events (bug_id, progress) VALUES ($1, $2);", [bugId, progress]);
    }

    const updated = await client.query(
      `
        SELECT
          id::int,
          title,
          severity,
          progress,
          reporter_name,
          estimated_fix_hours,
          to_char(date_reported, 'YYYY-MM-DD') AS date_reported,
          to_char(created_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS created_at
        FROM bugs
        WHERE id = $1;
      `,
      [bugId]
    );
    await client.query("COMMIT");
    return mapBug(updated.rows[0]);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function handleApi(req, res, pathname) {
  if (req.method === "GET" && pathname === "/api/bugs") {
    const [bugs, progressEvents, reporters] = await Promise.all([
      getBugs(),
      getProgressEvents(),
      getReporterNames()
    ]);
    sendJson(res, 200, { bugs, progressEvents, reporters });
    return;
  }

  if (req.method === "POST" && pathname === "/api/bugs") {
    const bug = await createBug(await parseBody(req));
    sendJson(res, 201, { bug });
    return;
  }

  const progressMatch = pathname.match(/^\/api\/bugs\/(\d+)\/progress$/);
  if (req.method === "PATCH" && progressMatch) {
    const input = await parseBody(req);
    const bug = await updateBugProgress(progressMatch[1], String(input.progress || ""));
    sendJson(res, 200, { bug });
    return;
  }

  sendJson(res, 404, { error: "API endpoint not found." });
}

function serveStatic(req, res, pathname) {
  const requested = pathname === "/" ? "/index.html" : pathname;
  const normalized = path.normalize(requested).replace(/^(\.\.[/\\])+/, "");
  const filePath = path.join(PUBLIC_DIR, normalized);

  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  fs.readFile(filePath, (error, content) => {
    if (error) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not found");
      return;
    }
    const ext = path.extname(filePath);
    res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
    res.end(content);
  });
}

async function start() {
  try {
    await ensureDatabase();
    const server = http.createServer(async (req, res) => {
      try {
        const url = new URL(req.url, `http://${req.headers.host}`);
        if (url.pathname.startsWith("/api/")) {
          await handleApi(req, res, url.pathname);
          return;
        }
        serveStatic(req, res, url.pathname);
      } catch (error) {
        sendJson(res, error.statusCode || 500, { error: error.message || "Unexpected server error." });
      }
    });

    server.listen(PORT, HOST, () => {
      console.log(`Bug tracker running at http://${HOST}:${PORT}`);
    });
  } catch (error) {
    console.error("Could not start the bug tracker:", error.message);
    process.exit(1);
  }
}

start();
