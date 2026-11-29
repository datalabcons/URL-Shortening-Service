// Snip frontend: uses the REST API at /shorten.

(() => {
  'use strict';

  const $ = (sel) => document.querySelector(sel);
  const STORAGE_KEY = 'snip:links';
  const ORIGIN = window.location.origin;

  /* ---------------- Storage (wrapped: can fail in private mode) ---------------- */

  const storage = {
    load() {
      try {
        const data = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
        return Array.isArray(data) ? data : [];
      } catch {
        return [];
      }
    },
    save(links) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(links));
      } catch {
        /* storage full or blocked: the app still works for this visit */
      }
    },
  };

  const state = {
    links: storage.load(), // [{ shortCode, url, shortUrl, createdAt, updatedAt, accessCount, missing }]
    editing: null,
    deleting: null,
    statsCode: null,
  };

  const persist = () => storage.save(state.links);

  /* ---------------- API ---------------- */

  async function api(path, options = {}) {
    let res;
    try {
      res = await fetch(path, {
        ...options,
        headers: options.body ? { 'Content-Type': 'application/json' } : undefined,
      });
    } catch {
      throw new Error(navigator.onLine ? 'Could not reach the server. Please try again.' : "You're offline.");
    }
    if (res.status === 204) return null;
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error((body.error && body.error.message) || `Request failed (${res.status}).`);
      err.status = res.status;
      err.code = body.error && body.error.code;
      throw err;
    }
    return body;
  }

  /* ---------------- Helpers ---------------- */

  function el(tag, props = {}, children = []) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = v;
      else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v === true ? '' : v);
    }
    for (const c of [].concat(children)) {
      if (c === null || c === undefined) continue;
      node.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return node;
  }

  const shortUrlFor = (code) => `${ORIGIN}/${code}`;
  const displayUrl = (u) => u.replace(/^https?:\/\//, '');

  function hostOf(url) {
    try {
      return new URL(url).hostname.replace(/^www\./, '');
    } catch {
      return url;
    }
  }

  function relativeTime(iso) {
    if (!iso) return 'Never';
    const secs = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
    if (secs < 45) return 'Just now';
    const mins = Math.round(secs / 60);
    if (mins < 60) return `${mins} min ago`;
    const hrs = Math.round(mins / 60);
    if (hrs < 24) return `${hrs} h ago`;
    const days = Math.round(hrs / 24);
    if (days < 30) return `${days} d ago`;
    return new Date(iso).toLocaleDateString();
  }

  const formatDate = (iso) =>
    iso
      ? new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
      : '–';

  let toastTimer;
  function toast(message) {
    const t = $('#toast');
    t.textContent = message;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2400);
  }

  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      toast('📋 Copied to clipboard');
    } catch {
      toast('Could not copy. Please copy it manually.');
    }
  }

  // Accepts "abc1234", "/abc1234", "https://site/abc1234" or "site/abc1234+"
  function extractCode(input) {
    const value = input.trim();
    const match = value.match(/([A-Za-z0-9_-]{1,32})\+?\/?$/);
    return match ? match[1] : '';
  }

  /* ---------------- Shorten form ---------------- */

  const form = $('#shorten-form');
  const urlInput = $('#url-input');
  const codeInput = $('#code-input');
  const formError = $('#form-error');
  const shortenBtn = $('#shorten-btn');

  $('#origin-prefix').textContent = `${window.location.host}/`;

  $('#custom-toggle').addEventListener('click', (e) => {
    const row = $('#custom-row');
    const open = row.classList.toggle('hidden') === false;
    e.currentTarget.setAttribute('aria-expanded', String(open));
    if (open) codeInput.focus();
  });

  function showFormError(message) {
    formError.textContent = message;
    formError.classList.toggle('hidden', !message);
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    showFormError('');
    const url = urlInput.value.trim();
    const customCode = codeInput.value.trim();

    if (!url) {
      showFormError('Please paste a URL to shorten.');
      urlInput.focus();
      return;
    }
    if (customCode && !/^[A-Za-z0-9_-]{3,32}$/.test(customCode)) {
      showFormError('Custom back-half must be 3–32 letters, numbers, hyphens or underscores.');
      codeInput.focus();
      return;
    }

    shortenBtn.disabled = true;
    shortenBtn.textContent = 'Shortening…';
    try {
      const link = await api('/shorten', {
        method: 'POST',
        body: JSON.stringify(customCode ? { url, customCode } : { url }),
      });
      state.links = [
        { ...link, accessCount: 0 },
        ...state.links.filter((l) => l.shortCode !== link.shortCode),
      ];
      persist();
      renderLinks();
      showResult(link);
      form.reset();
      $('#custom-row').classList.add('hidden');
      $('#custom-toggle').setAttribute('aria-expanded', 'false');
    } catch (err) {
      showFormError(err.message);
    } finally {
      shortenBtn.disabled = false;
      shortenBtn.textContent = 'Shorten';
    }
  });

  /* ---------------- Result card ---------------- */

  let resultLink = null;

  function showResult(link) {
    resultLink = link;
    const shortUrl = link.shortUrl || shortUrlFor(link.shortCode);
    const a = $('#result-link');
    a.href = shortUrl;
    a.textContent = displayUrl(shortUrl);
    $('#result-original').textContent = `→ ${link.url}`;
    $('#result-original').title = link.url;
    $('#result-open').href = shortUrl;
    $('#result-qr').src = `/shorten/${encodeURIComponent(link.shortCode)}/qr`;
    $('#result-qr-download').href = `/shorten/${encodeURIComponent(link.shortCode)}/qr`;
    $('#result-qr-download').setAttribute('download', `snip-${link.shortCode}.svg`);
    $('#result-share').hidden = !navigator.share;
    $('#preview').classList.add('hidden');
    $('#result').classList.remove('hidden');
    $('#result-copy').focus();
  }

  $('#result-copy').addEventListener('click', () => resultLink && copy(resultLink.shortUrl || shortUrlFor(resultLink.shortCode)));
  $('#result-share').addEventListener('click', async () => {
    if (!resultLink) return;
    try {
      await navigator.share({ title: 'Short link', url: resultLink.shortUrl || shortUrlFor(resultLink.shortCode) });
    } catch {
      /* user closed the share sheet */
    }
  });
  $('#result-again').addEventListener('click', () => {
    $('#result').classList.add('hidden');
    urlInput.focus();
  });

  /* ---------------- My links ---------------- */

  const list = $('#link-list');

  function linkItem(link) {
    const shortUrl = link.shortUrl || shortUrlFor(link.shortCode);
    const host = hostOf(link.url);

    const actions = link.missing
      ? [el('button', { class: 'btn sm ghost', type: 'button', text: 'Remove', onclick: () => forget(link.shortCode) })]
      : [
          el('button', { class: 'btn sm', type: 'button', text: 'Copy', onclick: () => copy(shortUrl) }),
          el('button', { class: 'btn sm', type: 'button', text: '📊 Stats', onclick: () => openStats(link.shortCode) }),
          el('button', { class: 'btn sm', type: 'button', text: 'QR', onclick: () => openQr(link.shortCode) }),
          el('button', { class: 'btn sm', type: 'button', text: 'Edit', onclick: () => openEdit(link) }),
          el('button', {
            class: 'btn sm ghost',
            type: 'button',
            text: '🗑',
            title: 'Delete',
            'aria-label': `Delete ${link.shortCode}`,
            onclick: () => openDelete(link),
          }),
        ];

    return el('li', { class: `link-item${link.missing ? ' missing' : ''}` }, [
      el('div', { class: 'avatar', 'aria-hidden': 'true', text: host.charAt(0) || '?' }),
      el('div', { class: 'link-info' }, [
        el('a', { class: 'link-short truncate', href: shortUrl, target: '_blank', rel: 'noopener', text: displayUrl(shortUrl) }),
        el('div', { class: 'link-orig truncate', title: link.url, text: link.url }),
        el('div', { class: 'link-meta' }, [
          link.missing
            ? el('span', { text: '⚠️ This link no longer exists' })
            : el('span', { class: 'badge', text: `${link.accessCount ?? 0} click${link.accessCount === 1 ? '' : 's'}` }),
          el('span', { text: `Created ${relativeTime(link.createdAt)}` }),
          link.lastAccessedAt ? el('span', { text: `Last click ${relativeTime(link.lastAccessedAt)}` }) : null,
        ]),
      ]),
      el('div', { class: 'link-actions' }, actions),
    ]);
  }

  function renderLinks() {
    const query = $('#search').value.trim().toLowerCase();
    const sort = $('#sort').value;

    let items = state.links.filter(
      (l) => !query || l.shortCode.toLowerCase().includes(query) || l.url.toLowerCase().includes(query)
    );
    items = items.sort((a, b) => {
      if (sort === 'clicks') return (b.accessCount || 0) - (a.accessCount || 0);
      const diff = new Date(a.createdAt) - new Date(b.createdAt);
      return sort === 'oldest' ? diff : -diff;
    });

    list.replaceChildren(...items.map(linkItem));
    $('#links-empty').classList.toggle('hidden', state.links.length > 0);
    $('#no-matches').classList.toggle('hidden', !(state.links.length > 0 && items.length === 0));

    // Summary tiles
    const live = state.links.filter((l) => !l.missing);
    const total = live.reduce((sum, l) => sum + (l.accessCount || 0), 0);
    const top = [...live].sort((a, b) => (b.accessCount || 0) - (a.accessCount || 0))[0];
    $('#tile-links').textContent = live.length;
    $('#tile-clicks').textContent = total.toLocaleString();
    $('#tile-top').textContent = top && top.accessCount ? `/${top.shortCode} · ${top.accessCount} clicks` : '–';
    $('#tile-top').title = top ? top.url : '';
  }

  // Fetch fresh stats for every saved link (a few at a time).
  async function refreshStats({ quiet = false } = {}) {
    if (!state.links.length) return;
    const btn = $('#refresh');
    btn.disabled = true;
    const queue = [...state.links];
    const worker = async () => {
      while (queue.length) {
        const link = queue.shift();
        try {
          const stats = await api(`/shorten/${encodeURIComponent(link.shortCode)}/stats`);
          Object.assign(link, {
            url: stats.url,
            updatedAt: stats.updatedAt,
            accessCount: stats.accessCount,
            lastAccessedAt: stats.lastAccessedAt,
            missing: false,
          });
        } catch (err) {
          if (err.status === 404) link.missing = true;
        }
      }
    };
    await Promise.all(Array.from({ length: 4 }, worker));
    btn.disabled = false;
    persist();
    renderLinks();
    if (!quiet) toast('Click counts updated');
  }

  function forget(code) {
    state.links = state.links.filter((l) => l.shortCode !== code);
    persist();
    renderLinks();
  }

  $('#search').addEventListener('input', renderLinks);
  $('#sort').addEventListener('change', renderLinks);
  $('#refresh').addEventListener('click', () => refreshStats());

  $('#export').addEventListener('click', () => {
    if (!state.links.length) return toast('No links to export yet');
    const escape = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [
      ['short_url', 'original_url', 'clicks', 'created_at', 'last_clicked_at'],
      ...state.links.map((l) => [l.shortUrl || shortUrlFor(l.shortCode), l.url, l.accessCount || 0, l.createdAt, l.lastAccessedAt || '']),
    ];
    const blob = new Blob([rows.map((r) => r.map(escape).join(',')).join('\n')], { type: 'text/csv' });
    const a = el('a', { href: URL.createObjectURL(blob), download: 'snip-links.csv' });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });

  /* ---------------- Dialogs ---------------- */

  document.querySelectorAll('dialog').forEach((d) => {
    d.addEventListener('click', (e) => {
      if (e.target === d || e.target.closest('[data-close]')) d.close();
    });
  });

  // Stats
  async function openStats(code) {
    const dialog = $('#stats-dialog');
    state.statsCode = code;
    try {
      const s = await api(`/shorten/${encodeURIComponent(code)}/stats`);
      const shortUrl = s.shortUrl || shortUrlFor(s.shortCode);
      $('#stats-short').href = shortUrl;
      $('#stats-short').textContent = displayUrl(shortUrl);
      $('#stats-url').textContent = `→ ${s.url}`;
      $('#stats-count').textContent = s.accessCount.toLocaleString();
      $('#stats-last').textContent = relativeTime(s.lastAccessedAt);
      $('#stats-created').textContent = formatDate(s.createdAt);
      $('#stats-updated').textContent = s.updatedAt === s.createdAt ? 'Never' : formatDate(s.updatedAt);
      renderChart(s.clicksByDay || []);

      const known = state.links.find((l) => l.shortCode === s.shortCode);
      if (known) {
        Object.assign(known, { url: s.url, accessCount: s.accessCount, lastAccessedAt: s.lastAccessedAt, updatedAt: s.updatedAt, missing: false });
        persist();
        renderLinks();
      }
      const addBtn = $('#stats-add');
      addBtn.hidden = Boolean(known);
      addBtn.onclick = () => {
        state.links.unshift({ ...s, shortUrl });
        persist();
        renderLinks();
        addBtn.hidden = true;
        toast('Added to My links');
      };

      if (!dialog.open) dialog.showModal();
    } catch (err) {
      toast(err.status === 404 ? `No link found for "${code}"` : err.message);
    }
  }

  function renderChart(days) {
    const max = Math.max(1, ...days.map((d) => d.clicks));
    const chart = $('#stats-chart');
    chart.setAttribute(
      'aria-label',
      `Clicks per day: ${days.map((d) => `${d.date}: ${d.clicks}`).join(', ')}`
    );
    chart.replaceChildren(
      ...days.map((d) => {
        const bar = el('div', { class: `bar${d.clicks ? '' : ' zero'}` });
        bar.style.height = `${Math.max(3, (d.clicks / max) * 100)}%`;
        const label = new Date(`${d.date}T12:00:00Z`).toLocaleDateString(undefined, { weekday: 'short', timeZone: 'UTC' });
        return el('div', { class: 'bar-col', title: `${d.date}: ${d.clicks} clicks` }, [
          el('span', { class: 'bar-val', text: d.clicks }),
          bar,
          el('span', { class: 'bar-day', text: label }),
        ]);
      })
    );
  }

  // QR
  function openQr(code) {
    const src = `/shorten/${encodeURIComponent(code)}/qr`;
    $('#qr-img').src = src;
    $('#qr-link').textContent = displayUrl(shortUrlFor(code));
    $('#qr-download').href = src;
    $('#qr-download').setAttribute('download', `snip-${code}.svg`);
    $('#qr-dialog').showModal();
  }

  // Edit
  function openEdit(link) {
    state.editing = link.shortCode;
    $('#edit-code').textContent = `/${link.shortCode}`;
    $('#edit-url').value = link.url;
    $('#edit-error').classList.add('hidden');
    $('#edit-dialog').showModal();
    $('#edit-url').select();
  }

  $('#edit-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = state.editing;
    const errorBox = $('#edit-error');
    try {
      const updated = await api(`/shorten/${encodeURIComponent(code)}`, {
        method: 'PUT',
        body: JSON.stringify({ url: $('#edit-url').value.trim() }),
      });
      const link = state.links.find((l) => l.shortCode === code);
      if (link) Object.assign(link, { url: updated.url, updatedAt: updated.updatedAt });
      persist();
      renderLinks();
      $('#edit-dialog').close();
      toast('✅ Destination updated');
    } catch (err) {
      errorBox.textContent = err.message;
      errorBox.classList.remove('hidden');
    }
  });

  // Delete
  function openDelete(link) {
    state.deleting = link.shortCode;
    $('#delete-code').textContent = displayUrl(link.shortUrl || shortUrlFor(link.shortCode));
    $('#delete-dialog').showModal();
  }

  $('#delete-confirm').addEventListener('click', async () => {
    const code = state.deleting;
    try {
      await api(`/shorten/${encodeURIComponent(code)}`, { method: 'DELETE' });
      toast('🗑 Link deleted');
    } catch (err) {
      if (err.status !== 404) return toast(err.message);
    }
    forget(code);
    if (resultLink && resultLink.shortCode === code) $('#result').classList.add('hidden');
    $('#delete-dialog').close();
  });

  /* ---------------- Track a link ---------------- */

  $('#track-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const code = extractCode($('#track-input').value);
    if (!code) return toast('Enter a short link or code');
    openStats(code);
  });

  /* ---------------- Preview (/code+) ---------------- */

  async function showPreview(code) {
    try {
      // Uses /stats so that previewing doesn't count as a click
      const s = await api(`/shorten/${encodeURIComponent(code)}/stats`);
      $('#preview-url').textContent = s.url;
      $('#preview-meta').textContent = `${displayUrl(shortUrlFor(s.shortCode))} · created ${formatDate(s.createdAt)} · ${s.accessCount} clicks`;
      $('#preview-go').href = shortUrlFor(s.shortCode);
      $('#preview').classList.remove('hidden');
    } catch (err) {
      toast(err.status === 404 ? 'That short link does not exist' : err.message);
    }
    history.replaceState(null, '', '/');
  }

  /* ---------------- Start ---------------- */

  renderLinks();
  refreshStats({ quiet: true });

  const params = new URLSearchParams(window.location.search);
  if (params.get('preview')) showPreview(params.get('preview'));

  // Pre-fill from a "?url=" link, e.g. from a bookmarklet
  if (params.get('url')) {
    urlInput.value = params.get('url');
    history.replaceState(null, '', '/');
  }
})();
