// Implements the browser-side audit log interactions.

(() => {
  const list = document.querySelector('[data-audit-list]');
  const search = document.querySelector('[data-audit-filter]');
  const count = document.querySelector('[data-audit-count]');
  const pageLabel = document.querySelector('[data-audit-page]');
  const previous = document.querySelector('[data-audit-prev]');
  const next = document.querySelector('[data-audit-next]');
  const exportLink = document.querySelector('[data-audit-export]');
  if (!list || !search || !count || !pageLabel || !previous || !next) return;
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
  //this turns the code into readable commands
  const description = entry => {
    const details = entry.details || {};
    const name = details.name ? ` “${details.name}”` : '';
    if (entry.action === 'promote_to_admin') return `Promoted${name || ` ${details.email || 'account'}`} to admin`;
    if (entry.action === 'delete_account') return `Deleted account${name || ` ${details.email || ''}`}`;
    if (entry.action === 'request_field_report') return `Requested field report${name}`;
    if (entry.action === 'change_status') return `Changed inquiry status from ${details.from} to ${details.to}`;
    if (entry.action === 'send_message') return `Sent a reply to ${details.kind || 'submission'}${details.submissionId ? ` #${details.submissionId}` : ''}`;
    if (entry.table === 'university_project') return `${entry.action[0].toUpperCase()}${entry.action.slice(1)} university project${name}`;
    return `${entry.action.replaceAll('_', ' ')} ${entry.table.replaceAll('_', ' ')}${entry.recordId ? ` #${entry.recordId}` : ''}`;
  };
  let page = 1;
  let pages = 1;
  let debounce;
  const load = async () => {
    list.textContent = 'Loading audit entries…';
    const params = new URLSearchParams({ page: String(page) });
    if (search.value.trim()) params.set('q', search.value.trim());
    // The export includes every entry matching the current search, not just this page.
    if (exportLink) exportLink.href = `/api/admin/audit-log.csv${search.value.trim() ? `?${new URLSearchParams({ q: search.value.trim() })}` : ''}`;
    try {
      const response = await fetch(`/api/admin/audit-log?${params}`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not load the audit log.');
      pages = data.pages;
      count.textContent = `${data.total} ${data.total === 1 ? 'change' : 'changes'}`;
      pageLabel.textContent = `Page ${data.page} of ${data.pages}`;
      previous.disabled = data.page <= 1;
      next.disabled = data.page >= data.pages;
      //this renders the list of audit entries
      list.innerHTML = data.entries.map(entry => {
        const when = new Date(entry.timestamp);
        const validTimestamp = !Number.isNaN(when.getTime());
        const timestamp = validTimestamp ? when.toLocaleString() : entry.timestamp;
        return `<article class="card list-card audit-entry">
          <p><strong>${escape(description(entry))}</strong><span class="audit-meta">${escape(entry.adminName)} · <time datetime="${validTimestamp ? escape(when.toISOString()) : ''}">${escape(timestamp)}</time></span></p>
        </article>`;
      }).join('') || '<p>No audit entries match that search.</p>';
    } catch (error) {
      list.innerHTML = `<p role="alert">${escape(error.message)}</p>`;
      count.textContent = '';
      pageLabel.textContent = '';
    }
  };
  search.addEventListener('input', () => {
    clearTimeout(debounce);
    debounce = setTimeout(() => { page = 1; load(); }, 250);
  });
  previous.addEventListener('click', () => { if (page > 1) { page--; load(); } });
  next.addEventListener('click', () => { if (page < pages) { page++; load(); } });
  load();
})();
