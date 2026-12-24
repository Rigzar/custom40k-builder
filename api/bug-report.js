/**
 * Vercel serverless function — creates a GitHub Issue from the in-app bug report form
 * (replaces Formspree, which caps free submissions at 50/month). GITHUB_TOKEN must be a
 * fine-grained PAT scoped to "Issues: write" on this repo only, set as a Vercel env var
 * (server-side only — never exposed to the client).
 */
export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const token = process.env.GITHUB_TOKEN;
  const repo = process.env.GITHUB_REPO; // e.g. "Rigzar/custom40k-builder"
  if (!token || !repo) {
    res.status(500).json({ error: 'Server not configured' });
    return;
  }

  try {
    const { what, expected, faction, contact, crash } = req.body ?? {};
    if (!what || typeof what !== 'string' || !what.trim()) {
      res.status(400).json({ error: 'Missing "what" field' });
      return;
    }

    // Optional Discord name for follow-up. One short line, and unable to ping anyone or open a
    // Markdown block: control characters, @ and backticks are dropped.
    const contactLine = typeof contact === 'string'
      ? contact.replace(/[\u0000-\u001f\u007f@`]/g, '').trim().slice(0, 64)
      : '';

    const title = `${crash === true ? '[Crash]' : '[Bug]'} ${what.trim().split('\n')[0].slice(0, 80)}`;
    const body = [
      '**What happened?**',
      what.trim(),
      '',
      '**What did you expect to happen?**',
      expected?.trim() || '(not provided)',
      '',
      '**Which faction or unit?**',
      faction?.trim() || '(not provided)',
      '',
      ...(contactLine ? ['**Discord (for follow-up):**', contactLine, ''] : []),
      '_Reported via the in-app bug form._',
    ].join('\n');

    const headers = {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'custom40k-builder-bug-form',
    };

    // The crash screen sends the same first line for everybody who hits the same crash: one issue, and the next lists as comments
    // on it (five at most, that is enough to find the cause).
    if (crash === true) {
      const open = await fetch(`https://api.github.com/repos/${repo}/issues?state=open&labels=crash&per_page=100`, { headers });
      const same = open.ok ? (await open.json()).find(i => i.title === title) : null;
      if (same) {
        if (same.comments < 5) await fetch(same.comments_url, { method: 'POST', headers, body: JSON.stringify({ body }) });
        res.status(200).json({ ok: true, url: same.html_url });
        return;
      }
    }

    const ghRes = await fetch(`https://api.github.com/repos/${repo}/issues`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ title, body, labels: crash === true ? ['bug-report', 'crash'] : ['bug-report'] }),
    });

    if (!ghRes.ok) {
      const errText = await ghRes.text();
      res.status(502).json({ error: 'GitHub API error', detail: errText });
      return;
    }

    const issue = await ghRes.json();
    res.status(200).json({ ok: true, url: issue.html_url });
  } catch (err) {
    res.status(err.statusCode ?? 500).json({ error: err.statusCode ? err.message : 'Request failed', detail: String(err) });
  }
}
