(function () {
  'use strict';

  const targetPath = '/c1-offers/shopping-trips?limit=300&offset=0&version=2&_data=routes%2Fc1-offers.shopping-trips';
  const targetPathV4 = '/c1-offers/shopping-trips?limit=300&offset=0&version=4&_data=routes%2Fc1-offers.shopping-trips';
  const bridgeEvent = 'c1-trips-helper:data';

  const originalFetch = window.fetch;

  const emit = (payload) => {
    console.log('[C1 Trips Helper] fetch payload', payload.text);
    window.dispatchEvent(new CustomEvent(bridgeEvent, { detail: payload }));
  };

  window.fetch = async function (input, init) {
    const request = typeof input === 'string' ? input : (input && input.url) || '';
    const method =
      (init && init.method) ||
      (input && typeof input === 'object' && input.method) ||
      'GET';
    const response = await originalFetch.apply(this, arguments);
    try {
      const requestText = String(request);
      if ((requestText === targetPath || requestText.endsWith(targetPath) || requestText === targetPathV4 || requestText.endsWith(targetPathV4)) && String(method).toUpperCase() === 'POST') {
          const clone = response.clone();
          const text = await clone.text();
          emit({ source: 'fetch', url: String(request), method: String(method).toUpperCase(), text, version: requestText.includes('version=4') ? 4 : 2 });
      }
    } catch (error) {}
    return response;
  };
})();
