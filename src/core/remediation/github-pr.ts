export async function createGitHubPatchPr(opts: {
  token: string;
  owner: string;
  repo: string;
  baseBranch?: string;
  title: string;
  body: string;
}): Promise<{ prUrl: string }> {
  const base = opts.baseBranch || "main";
  const headers = {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${opts.token}`,
    "Content-Type": "application/json",
  };
  const refRes = await fetch(
    `https://api.github.com/repos/${opts.owner}/${opts.repo}/git/ref/heads/${base}`,
    { headers }
  );
  if (!refRes.ok) throw new Error(`Failed to read base branch ${base}`);
  const refData = (await refRes.json()) as { object: { sha: string } };
  const branch = `fix/seo-studio-patch-${new Date().toISOString().slice(0, 10)}`;

  await fetch(`https://api.github.com/repos/${opts.owner}/${opts.repo}/git/refs`, {
    method: "POST",
    headers,
    body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: refData.object.sha }),
  });

  const prRes = await fetch(`https://api.github.com/repos/${opts.owner}/${opts.repo}/pulls`, {
    method: "POST",
    headers,
    body: JSON.stringify({ title: opts.title, head: branch, base, body: opts.body }),
  });
  if (!prRes.ok) throw new Error(`Failed to open PR: HTTP ${prRes.status}`);
  const prData = (await prRes.json()) as { html_url: string };
  return { prUrl: prData.html_url };
}
