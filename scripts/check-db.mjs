// Checks a database connection string without printing it.
// Usage: node scripts/check-db.mjs   then paste the line when asked (it stays hidden).
import postgres from "postgres";
import readline from "node:readline";

async function askHidden(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  rl._writeToOutput = (s) => {
    if (s.startsWith(question)) process.stdout.write(s);
  };
  const answer = await new Promise((resolve) => rl.question(question, resolve));
  rl.close();
  process.stdout.write("\n");
  return answer;
}

const raw = process.env.DATABASE_URL || (await askHidden("Paste the connection line and press Return (it won't show): "));
if (!raw) {
  console.log("No connection string found. Copy the finished line, then run the command again.");
  process.exit(1);
}

let url;
try {
  url = new URL(raw.trim());
} catch {
  console.log("That doesn't look like a connection string (it should start with postgresql://).");
  process.exit(1);
}

const problems = [];
if (raw !== raw.trim()) problems.push("there are spaces or a line break at the start or end");
if (/\[|\]|%5B|%5D/i.test(raw)) problems.push("square brackets are still in it: remove [ and ] around the password");
if (/YOUR-PASSWORD/i.test(raw)) problems.push("[YOUR-PASSWORD] hasn't been replaced with the real password");
if (!url.hostname.endsWith("pooler.supabase.com")) problems.push(`the server should be aws-1-us-east-1.pooler.supabase.com, not ${url.hostname}`);
else if (!url.hostname.startsWith("aws-1-")) problems.push("the server should start with aws-1- (your project lives on aws-1)");
if (url.port !== "6543") problems.push(`the port should be 6543, not ${url.port || "(missing)"}`);
if (url.username !== "postgres.ehpwjagvpiavgxsluxak") problems.push("the user part should be postgres.ehpwjagvpiavgxsluxak");

if (problems.length) {
  console.log("Fix these first:\n- " + problems.join("\n- "));
  process.exit(1);
}

const sql = postgres(raw.trim(), { max: 1, connect_timeout: 10, prepare: false, onnotice: () => {} });
try {
  await sql`select 1 from waitlist limit 1`;
  console.log("Works. This line connects to mastipop-prod. Paste exactly this into Vercel.");
} catch (e) {
  const msg = String(e?.message ?? "");
  if (e?.code === "28P01" || /password authentication failed/i.test(msg)) console.log("The password is wrong. Check it matches the one you set when you reset it in Supabase.");
  else if (/tenant|user .* not found/i.test(msg)) console.log("The server doesn't know this project: check it starts with aws-1-.");
  else console.log("Couldn't connect: " + (e?.code ?? "unknown error"));
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 1 }).catch(() => {});
}
