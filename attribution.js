// Preserve the existing AppsFlyer custom OneLink and its routing defaults.
// Only attribution fields are copied; arbitrary URL parameters are not forwarded.
(function () {
  var incoming = new URLSearchParams(window.location.search);
  var mappings = {
    pid: ['pid', 'utm_source'], c: ['c', 'utm_campaign'],
    af_channel: ['af_channel', 'utm_medium'], af_ad: ['af_ad', 'utm_content'],
    af_adset: ['af_adset', 'utm_adset'], af_campaign_id: ['af_campaign_id', 'campaign_id'],
    af_adset_id: ['af_adset_id', 'adset_id'], af_ad_id: ['af_ad_id', 'ad_id'],
    fbclid: ['fbclid'], ttclid: ['ttclid'], gclid: ['gclid'],
    af_sub1: ['af_sub1'], af_sub2: ['af_sub2'], af_sub3: ['af_sub3'],
    af_sub4: ['af_sub4'], af_sub5: ['af_sub5']
  };
  document.querySelectorAll('a[href]').forEach(function (link) {
    try {
      var url = new URL(link.href);
      if (url.hostname !== 'furas.onelink.me') return;
      Object.keys(mappings).forEach(function (outgoing) {
        var keys = mappings[outgoing];
        for (var i = 0; i < keys.length; i++) {
          var value = incoming.get(keys[i]);
          if (value) { url.searchParams.set(outgoing, value); break; }
        }
      });
      link.href = url.toString();
    } catch (_) { /* Keep the working download URL on failure. */ }
  });
})();
