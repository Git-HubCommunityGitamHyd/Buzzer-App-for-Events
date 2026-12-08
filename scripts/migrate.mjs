// Applies db/schema.sql and seeds the default rounds (from the Tech Trivia rules slide)
// when the rounds table is empty. Runs locally via `npm run db:migrate` and on Vercel builds.
import { readFile } from "node:fs/promises";
import pg from "pg";

const DEFAULT_ROUNDS = [
  { name: "Tech Basics", correct: 5, wrong: -3, steal: 3, stealWrong: 0 },
  { name: "AI, Cloud & Dev", correct: 5, wrong: -3, steal: 3, stealWrong: 0 },
  { name: "Programming", correct: 10, wrong: -5, steal: 5, stealWrong: 0 },
];

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set. Add it to .env.local (see .env.example).");
  process.exit(1);
}

const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  const schema = await readFile(new URL("../db/schema.sql", import.meta.url), "utf8");
  await client.query(schema);

  const { rows } = await client.query("select count(*)::int as n from rounds");
  if (rows[0].n === 0) {
    for (const [i, r] of DEFAULT_ROUNDS.entries()) {
      await client.query(
        `insert into rounds (name, position, correct_points, wrong_points, steal_points, steal_wrong_points)
         values ($1, $2, $3, $4, $5, $6)`,
        [r.name, i, r.correct, r.wrong, r.steal, r.stealWrong],
      );
    }
    console.log(`Seeded ${DEFAULT_ROUNDS.length} default rounds.`);
  }
  console.log("Database is up to date.");
} finally {
  await client.end();
}
