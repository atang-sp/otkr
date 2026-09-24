const { VERCEL_TOKEN, VERCEL_ORG_ID, VERCEL_PROJECT_ID } = process.env;

if (!VERCEL_TOKEN || !VERCEL_ORG_ID || !VERCEL_PROJECT_ID) {
  console.error("Missing Vercel token, organization ID, or project ID.");
  process.exit(1);
}

const checks = [
  ["Account", "https://api.vercel.com/v2/user"],
  ["Team", `https://api.vercel.com/v2/teams/${encodeURIComponent(VERCEL_ORG_ID)}`],
  [
    "Project",
    `https://api.vercel.com/v9/projects/${encodeURIComponent(VERCEL_PROJECT_ID)}?teamId=${encodeURIComponent(VERCEL_ORG_ID)}`,
  ],
];

let projectAccessible = false;

for (const [name, url] of checks) {
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${VERCEL_TOKEN}` },
    redirect: "error",
  });
  console.log(`${name} access: HTTP ${response.status}`);
  if (name === "Project") projectAccessible = response.ok;
}

if (!projectAccessible) {
  console.error("The CI token cannot read the configured Vercel project in its team scope.");
  process.exit(1);
}
