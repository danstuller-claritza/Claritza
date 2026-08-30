module.exports = async function handler(req, res) {
  const token = process.env.DISCOGS_TOKEN;
  if (!token) {
    res.status(503).json({ error: 'DISCOGS_TOKEN is not configured in Vercel.' });
    return;
  }

  const headers = {
    'Authorization': `Discogs token=${token}`,
    'User-Agent': 'Claritza/0.3 +https://vercel.com'
  };

  async function getJson(url) {
    const response = await fetch(url, { headers });
    if (!response.ok) {
      const body = await response.text().catch(() => '');
      throw new Error(`Discogs ${response.status}: ${body.slice(0,180)}`);
    }
    return response.json();
  }

  try {
    const identity = await getJson('https://api.discogs.com/oauth/identity');
    const username = identity.username;
    if (!username) throw new Error('Discogs identity did not include a username.');

    const covers = {};
    let page = 1;
    let pages = 1;
    do {
      const url = `https://api.discogs.com/users/${encodeURIComponent(username)}/collection/folders/0/releases?per_page=100&page=${page}`;
      const data = await getJson(url);
      pages = Number(data?.pagination?.pages || 1);
      for (const item of (data.releases || [])) {
        const basic = item.basic_information || {};
        const id = String(item.id || basic.id || '');
        if (!id) continue;
        covers[id] = {
          cover_url: basic.cover_image || basic.thumb || '',
          thumb: basic.thumb || basic.cover_image || '',
          genres: Array.isArray(basic.genres) ? basic.genres : [],
          styles: Array.isArray(basic.styles) ? basic.styles : []
        };
      }
      page += 1;
    } while (page <= pages && page <= 20);

    res.setHeader('Cache-Control', 's-maxage=86400, stale-while-revalidate=604800');
    res.status(200).json({ username, count: Object.keys(covers).length, covers });
  } catch (error) {
    res.status(502).json({ error: error.message || 'Could not load Discogs cover data.' });
  }
};
