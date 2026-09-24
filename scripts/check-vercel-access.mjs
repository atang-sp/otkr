const { VERCEL_TOKEN, VERCEL_ORG_ID, VERCEL_PROJECT_ID } = process.env;

if (!VERCEL_TOKEN || !VERCEL_ORG_ID || !VERCEL_PROJECT_ID) {
  console.error("Missing Vercel token, organization ID, or project ID.");
  process.exit(1);
}

const checks = [
  ["Account", "https://api.vercel.com/v2/user"],
  ["Team", `https://api.vercel.com/teams/${encodeURIComponent(VERCEL_ORG_ID)}`],
  [
    "Project",
    `https://api.vercel.com/v9/projects/${encodeURIComponent(VERCEL_PROJECT_ID)}?teamId=${encodeURIComponent(VERCEL_ORG_ID)}`,
  ],
];

let allAccessible = true;

for (const [name, url] of checks) {
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${VERCEL_TOKEN}` },
    redirect: "error",
  });
  console.log(`${name} access: HTTP ${response.status}`);
  if (!response.ok) allAccessible = false;
}

if (!allAccessible) {
  console.error("The CI token needs team scope to access the account, team, and project through Vercel CLI.");
  process.exit(1);
}
