// A small GitHub API client.
//
// Brief rule 1: GitHub's official API only, no page scraping; stay inside the
// published rate limits and back off when a limit response comes back.
//
// Backoff policy, in the order GitHub documents:
//   1. Honour Retry-After when present.
//   2. Otherwise, if x-ratelimit-remaining is 0, sleep until x-ratelimit-reset.
//   3. Otherwise, for a secondary-limit 403/429, exponential backoff.
//   4. Never run concurrent requests; one at a time, with a courtesy gap.

import { scrub } from './env.js';

const API = 'https://api.github.com';
const USER_AGENT = 'handover-check-study';

export class RateLimitExhausted extends Error {}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class GitHub {
  /**
   * @param {string} token
   * @param {object} [opts]
   * @param {number} [opts.coreGapMs]   gap between ordinary REST calls
   * @param {number} [opts.searchGapMs] gap between search calls (10/minute)
   * @param {(msg: string) => void} [opts.log]
   */
  constructor(token, opts = {}) {
    this.#token = token;
    // Separate budgets: code search allows 10 requests a minute, while the rest
    // of the REST API allows 5,000 an hour. One gap for both would either break
    // the search limit or waste hours on the file listings.
    this.coreGapMs = opts.coreGapMs ?? 150;
    this.searchGapMs = opts.searchGapMs ?? 6300;
    this.log = opts.log ?? (() => {});
    this.stats = { requests: 0, retries: 0, waitedMs: 0 };
    this.#lastRequestAt = 0;
  }

  #token;
  #lastRequestAt;

  async #throttle(gapMs) {
    const since = Date.now() - this.#lastRequestAt;
    if (since < gapMs) await sleep(gapMs - since);
    this.#lastRequestAt = Date.now();
  }

  #gapFor(path) {
    return /\/search\//.test(path) ? this.searchGapMs : this.coreGapMs;
  }

  /**
   * One request, with the backoff policy above.
   * @returns {Promise<{status:number, headers:Headers, body:any}>}
   */
  async request(path, { accept = 'application/vnd.github+json', maxAttempts = 6 } = {}) {
    const url = path.startsWith('http') ? path : API + path;
    let attempt = 0;

    for (;;) {
      attempt += 1;
      await this.#throttle(this.#gapFor(url));
      this.stats.requests += 1;

      let res;
      try {
        res = await fetch(url, {
          headers: {
            accept,
            authorization: `Bearer ${this.#token}`,
            'user-agent': USER_AGENT,
            'x-github-api-version': '2022-11-28',
          },
        });
      } catch (err) {
        // Network blip. Retry with backoff, up to maxAttempts.
        if (attempt >= maxAttempts) throw new Error(scrub(`network error for ${url}: ${err.message}`));
        const waitMs = Math.min(60_000, 1000 * 2 ** (attempt - 1));
        this.stats.retries += 1;
        this.stats.waitedMs += waitMs;
        this.log(`network error, retrying in ${Math.round(waitMs / 1000)}s`);
        await sleep(waitMs);
        continue;
      }

      // 404 and 451 are normal answers for this study (gone, or blocked).
      if (res.status === 404 || res.status === 451) {
        return { status: res.status, headers: res.headers, body: null };
      }

      if (res.ok) {
        const body = res.status === 204 ? null : await res.json();
        return { status: res.status, headers: res.headers, body };
      }

      const isLimit =
        res.status === 429 ||
        (res.status === 403 && (res.headers.get('x-ratelimit-remaining') === '0' ||
          /rate limit|abuse|secondary/i.test(await res.clone().text().catch(() => ''))));

      if (!isLimit || attempt >= maxAttempts) {
        const text = await res.text().catch(() => '');
        throw new Error(scrub(`GitHub ${res.status} for ${url}: ${text.slice(0, 300)}`));
      }

      const waitMs = this.#waitFor(res, attempt);
      this.stats.retries += 1;
      this.stats.waitedMs += waitMs;
      this.log(`rate limited (${res.status}); waiting ${Math.round(waitMs / 1000)}s`);
      await sleep(waitMs);
    }
  }

  #waitFor(res, attempt) {
    const retryAfter = Number(res.headers.get('retry-after'));
    if (Number.isFinite(retryAfter) && retryAfter > 0) return Math.min(retryAfter * 1000 + 500, 3_700_000);

    const remaining = res.headers.get('x-ratelimit-remaining');
    const reset = Number(res.headers.get('x-ratelimit-reset'));
    if (remaining === '0' && Number.isFinite(reset) && reset > 0) {
      const waitMs = reset * 1000 - Date.now() + 1000;
      if (waitMs > 0) return Math.min(waitMs, 3_700_000);
    }

    return Math.min(60_000, 1000 * 2 ** (attempt - 1));
  }

  /** GraphQL, used to batch repository metadata into few requests. */
  async graphql(query, variables = {}, { maxAttempts = 6 } = {}) {
    let attempt = 0;
    for (;;) {
      attempt += 1;
      await this.#throttle(this.coreGapMs);
      this.stats.requests += 1;

      const res = await fetch(`${API}/graphql`, {
        method: 'POST',
        headers: {
          accept: 'application/vnd.github+json',
          authorization: `Bearer ${this.#token}`,
          'content-type': 'application/json',
          'user-agent': USER_AGENT,
        },
        body: JSON.stringify({ query, variables }),
      });

      if (res.status === 429 || res.status === 403 || res.status === 502) {
        if (attempt >= maxAttempts) throw new Error(`GitHub GraphQL ${res.status}`);
        const waitMs = this.#waitFor(res, attempt);
        this.stats.retries += 1;
        this.stats.waitedMs += waitMs;
        this.log(`GraphQL limited (${res.status}); waiting ${Math.round(waitMs / 1000)}s`);
        await sleep(waitMs);
        continue;
      }

      const body = await res.json();
      // Partial errors are expected: a repo may vanish between search and read.
      if (body.errors?.some((e) => /rate limit/i.test(e.message ?? ''))) {
        if (attempt >= maxAttempts) throw new RateLimitExhausted('GraphQL rate limit');
        const waitMs = Math.min(120_000, 5000 * 2 ** (attempt - 1));
        this.stats.retries += 1;
        this.stats.waitedMs += waitMs;
        this.log(`GraphQL rate limit; waiting ${Math.round(waitMs / 1000)}s`);
        await sleep(waitMs);
        continue;
      }
      return body;
    }
  }

  /** Current rate-limit budget, for logging and for deciding when to pause. */
  async rateLimit() {
    const { body } = await this.request('/rate_limit');
    return body.resources;
  }

  /**
   * Code search, paged. GitHub caps any one query at 1,000 results, so callers
   * partition their queries (see study/markers.js) and merge the pages.
   */
  async *searchCode(q, { perPage = 100, maxPages = 10 } = {}) {
    for (let page = 1; page <= maxPages; page += 1) {
      const path = `/search/code?q=${encodeURIComponent(q)}&per_page=${perPage}&page=${page}`;
      const { body } = await this.request(path);
      if (!body?.items?.length) return;
      yield { page, total: body.total_count, items: body.items, incomplete: body.incomplete_results };
      if (body.items.length < perPage) return;
    }
  }

  /** Repository search, paged. Same 1,000-result cap. */
  async *searchRepos(q, { perPage = 100, maxPages = 10, sort } = {}) {
    for (let page = 1; page <= maxPages; page += 1) {
      const sortParam = sort ? `&sort=${sort}` : '';
      const path = `/search/repositories?q=${encodeURIComponent(q)}&per_page=${perPage}&page=${page}${sortParam}`;
      const { body } = await this.request(path);
      if (!body?.items?.length) return;
      yield { page, total: body.total_count, items: body.items };
      if (body.items.length < perPage) return;
    }
  }

  /** Full file list for a repository in one call. Paths only, never contents. */
  async tree(owner, repo, ref) {
    const { body, status } = await this.request(
      `/repos/${owner}/${repo}/git/trees/${encodeURIComponent(ref)}?recursive=1`
    );
    if (status === 404 || !body) return null;
    return { paths: (body.tree ?? []).map((e) => ({ path: e.path, type: e.type, size: e.size })), truncated: !!body.truncated };
  }
}
