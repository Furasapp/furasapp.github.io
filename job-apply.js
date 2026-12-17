(() => {
  const apply = document.getElementById('apply');
  if (!apply || !document.referrer) return;
  const referrer = new URL(document.referrer);
  if (/^(?:www\.)?google\.(?:com|[a-z]{2}|(?:co|com)\.[a-z]{2})$/i.test(referrer.hostname)) {
    const url = new URL(apply.href);
    url.searchParams.set('job_source','google_search');
    apply.href = url.href;
  }
})();
