const { VERCEL_TOKEN, VERCEL_ORG_ID, VERCEL_PROJECT_ID, DEPLOYMENT_URL, GITHUB_SHA } = process.env;

if (!VERCEL_TOKEN || !VERCEL_ORG_ID || !VERCEL_PROJECT_ID || !DEPLOYMENT_URL || !GITHUB_SHA) {
  console.error('Missing deployment verification input.');
  process.exit(1);
}

const deploymentHost = new URL(DEPLOYMENT_URL).hostname;
const headers = { Authorization: `Bearer ${VERCEL_TOKEN}` };

async function getJson(url, label) {
  const response = await fetch(url, { headers, redirect: 'error' });
  if (!response.ok) throw new Error(`${label} lookup returned HTTP ${response.status}.`);
  return response.json();
}

const deployment = await getJson(
  `https://api.vercel.com/v13/deployments/${encodeURIComponent(deploymentHost)}?teamId=${encodeURIComponent(VERCEL_ORG_ID)}`,
  'Deployment',
);
if (deployment.readyState !== 'READY' || deployment.target !== 'production') {
  throw new Error('The deployment is not ready in Production.');
}
if (deployment.meta?.githubCommitSha !== GITHUB_SHA) {
  throw new Error('The deployment commit does not match the workflow commit.');
}

let alias;
for (let attempt = 0; attempt < 5; attempt++) {
  alias = await getJson(
    `https://api.vercel.com/v4/aliases/otkr.vercel.app?teamId=${encodeURIComponent(VERCEL_ORG_ID)}`,
    'Production alias',
  );
  if (alias.deploymentId === deployment.id) break;
  if (attempt < 4) await new Promise(resolve => setTimeout(resolve, 2000));
}
if (alias?.projectId !== VERCEL_PROJECT_ID || alias.deploymentId !== deployment.id) {
  throw new Error('otkr.vercel.app does not point to the expected deployment.');
}

console.log(`Verified Production deployment ${deployment.id} at otkr.vercel.app for commit ${GITHUB_SHA}.`);
