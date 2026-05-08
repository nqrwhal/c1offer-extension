(function () {
  'use strict';

  const EXT_ATTR = 'data-c1-trips-helper';
  const ROW_ATTR = 'data-c1-trip-row';
  const BRIDGE_EVENT = 'c1-trips-helper:data';
  const FORCED_ATTR = 'data-c1-forced-show-all-trips';

  const state = {
    recordsByTripId: new Map(),
    scheduled: false,
    pageObserver: null
  };

  log('content script loaded');
  installPageHooks();
  installBridgeListener();
  observePage();
  scheduleRefresh();

  function installPageHooks() {
    if (window.__c1TripsHelperInjected) return;
    window.__c1TripsHelperInjected = true;
    const script = document.createElement('script');
    script.src = chrome.runtime.getURL('inject.js');
    (document.documentElement || document.head).appendChild(script);
    script.remove();
  }

  function installBridgeListener() {
    window.addEventListener(BRIDGE_EVENT, (event) => {
      const detail = event.detail || {};
      if (!detail.text) return;
      try {
        const data = JSON.parse(detail.text);
        const records = Array.isArray(data) ? data : extractArrayValue(data);
        if (records.length) {
          const next = new Map(state.recordsByTripId);
          records
            .filter((record) => record && (record.tripId || record.id || record.clickId))
            .forEach((record) => {
              const key = tripKeyFromRecord(record);
              if (!key) return;
              const existing = next.get(key) || {};
              next.set(key, mergeRecord(existing, record, detail.version));
            });
          state.recordsByTripId = next;
          scheduleRefresh();
        }
      } catch (error) {
        // Ignore malformed responses and keep the page untouched.
      }
    });
  }

  function observePage() {
    if (state.pageObserver) return;
    state.pageObserver = new MutationObserver(() => {
      scheduleRefresh();
    });
    state.pageObserver.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['aria-selected', 'aria-expanded', 'class']
    });
  }

  function scheduleRefresh() {
    if (state.scheduled) return;
    state.scheduled = true;
    queueMicrotask(() => {
      state.scheduled = false;
      decorateTable();
    });
  }

  function decorateTable() {
    const rows = findTripRows();
    log('decorateTable', {
      rows: rows.length,
      records: state.recordsByTripId.size,
      tables: document.querySelectorAll('table').length,
      tbodies: document.querySelectorAll('tbody').length,
      tr: document.querySelectorAll('tr').length,
      roleRows: document.querySelectorAll('[role="row"]').length
    });
    if (!rows.length) return;

    rows.forEach((row) => {
      const tripId = extractTripId(row);
      if (!tripId) {
        log('row missing trip id', row.textContent?.slice(0, 120));
        return;
      }

      const record = state.recordsByTripId.get(tripId);
      if (!record) {
        log('no record for trip', tripId);
        return;
      }

      row.setAttribute(EXT_ATTR, 'true');
      row.setAttribute(ROW_ATTR, tripId);
      row.dataset.c1TripStatus = record.status || '';
      row.dataset.c1TripCreditAmount = formatMoney(record.creditAmount);
      row.dataset.c1TripOrderAmount = formatMoney(record.orderAmount);

      const before = row.textContent;
      updateNativeCells(row, record);
      const after = row.textContent;
      log('row updated', { tripId, changed: before !== after, before: before?.slice(0, 140), after: after?.slice(0, 140) });
    });
  }

  function findTripRows() {
    return [...document.querySelectorAll('tbody tr, [role="row"]')].filter((row) => !row.hasAttribute(EXT_ATTR));
  }

  function extractTripId(row) {
    const cells = [...row.querySelectorAll('td, [role="cell"], th')];
    if (cells[4]) {
      const tripCell = normalize(cells[4].textContent);
      if (/^[a-f0-9]{6,}$/i.test(tripCell)) return tripCell;
    }
    for (const cell of cells) {
      const text = normalize(cell.textContent);
      if (/^[a-f0-9]{6,}$/i.test(text) && text.length <= 8) return text;
    }
    const fallback = normalize(row.textContent).match(/\b[a-f0-9]{6,}\b/i);
    return fallback ? fallback[0] : '';
  }

  function updateNativeCells(row, record) {
    const cells = [...row.querySelectorAll('td')];
    log('native cells', { count: cells.length, trip: extractTripId(row) });
    const statusCell = cells[6];
    const orderCell = cells[7];
    const payoutCell = cells[8];

    if (statusCell) {
      statusCell.textContent = renderTripStatus(record);
      log('status cell after', statusCell.textContent);
    }

    if (orderCell) {
      if (!row.dataset.c1OriginalOrderAmount) {
        const originalValue = extractMoney(orderCell.textContent);
        if (originalValue != null) {
          row.dataset.c1OriginalOrderAmount = String(originalValue);
        }
      }
      if (record.status === 'Adjusted' && record.orderAmount != null) {
        const existingValue = extractMoney(row.dataset.c1OriginalOrderAmount || orderCell.textContent);
        const originalValue = existingValue != null && existingValue !== record.orderAmount ? existingValue : null;
        orderCell.textContent = originalValue != null
          ? `${formatMoney(record.orderAmount)} (${formatMoney(originalValue)})`
          : formatMoney(record.orderAmount);
      } else {
        orderCell.textContent = formatMoney(record.orderAmount);
      }
      log('order cell after', orderCell.textContent);
    }

    if (payoutCell) {
      const payoutText = formatMoney(record.creditAmount);
      const percentText = getCashbackPercentText(record, row);
      const payoutLabel = getPayoutLabel(record);
      const amountPart = record.creditAmount == null ? '—' : payoutText;
      payoutCell.textContent = `${amountPart}${payoutLabel || percentText ? ` (${[payoutLabel, percentText].filter(Boolean).join(', ')})` : ''}`;
      log('payout cell after', payoutCell.textContent);
    }
  }

  function renderTripStatus(record) {
    return record.tripStatus || record.status || 'Unknown';
  }

  function renderAdjusted(record) {
    if (record.creditAmount == null && record.orderAmount == null) return '—';
    if (record.creditAmount != null && record.orderAmount == null) return formatMoney(record.creditAmount);
    if (record.creditAmount == null && record.orderAmount != null) return formatMoney(record.orderAmount);
    if (record.creditAmount === record.orderAmount) return formatMoney(record.orderAmount);
    return `${formatMoney(record.creditAmount)} of ${formatMoney(record.orderAmount)}`;
  }

  function formatMoney(value) {
    if (value == null || Number.isNaN(Number(value))) return '—';
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD'
    }).format(Number(value));
  }

  function extractMoney(text) {
    const match = String(text || '').replace(/,/g, '').match(/\$?\d+(?:\.\d{1,2})?/);
    if (!match) return null;
    const value = Number(match[0].replace('$', ''));
    return Number.isNaN(value) ? null : value;
  }

  function getCashbackPercentText(record, row) {
    const baseAmount = record.status === 'Adjusted'
      ? extractMoney(row?.dataset?.c1TripOrderAmount) || extractMoney(getOrderCellText(row))
      : record.orderAmount;
    if (baseAmount == null || baseAmount === 0 || record.creditAmount == null) return '';
    const pct = (Number(record.creditAmount) / Number(baseAmount)) * 100;
    return `${pct.toFixed(pct >= 10 ? 1 : 2)}% cashback`;
  }

  function getPayoutLabel(record) {
    const payoutStatus = String(record.payoutStatus || '').toLowerCase();
    if (payoutStatus === 'pending') return 'pending';
    if (payoutStatus === 'waiting') {
      if (isOlderThanDays(record.payoutDate || record.date, 3)) return 'not tracked';
      return 'waiting';
    }
    return payoutStatus ? payoutStatus : '';
  }

  function getOrderCellText(row) {
    const cells = [...row.querySelectorAll('td')];
    return cells[7]?.textContent || '';
  }

  function extractArrayValue(value) {
    if (!value || typeof value !== 'object') return [];
    if (Array.isArray(value.data)) return value.data;
    for (const entry of Object.values(value)) {
      if (Array.isArray(entry)) return entry;
      if (entry && typeof entry === 'object') {
        const nested = extractArrayValue(entry);
        if (nested.length) return nested;
      }
    }
    return [];
  }

  function tripKeyFromRecord(record) {
    if (record.tripId) return String(record.tripId);
    if (record.clickId) return String(record.clickId).slice(0, 8);
    if (record.id) return String(record.id).slice(0, 8);
    return '';
  }

  function mergeRecord(existing, incoming, version) {
    const merged = { ...existing, ...incoming };
    if (version === 4) {
      merged.payoutStatus = incoming.status || merged.payoutStatus;
      merged.payoutDate = incoming.date || merged.payoutDate;
      merged.transactionStatus = incoming.transactionStatus || merged.transactionStatus || incoming.status;
    } else if (version === 2) {
      merged.tripStatus = incoming.status || merged.tripStatus;
      if (incoming.creditAmount != null) merged.creditAmount = incoming.creditAmount;
      if (incoming.orderAmount != null) merged.orderAmount = incoming.orderAmount;
    }
    if (!merged.tripId) {
      merged.tripId = tripKeyFromRecord(incoming);
    }
    return merged;
  }

  function isOlderThanDays(value, days) {
    if (!value) return false;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return false;
    const ageMs = Date.now() - date.getTime();
    return ageMs > days * 24 * 60 * 60 * 1000;
  }

  function normalize(value) {
    return String(value || '').replace(/\s+/g, ' ').trim();
  }

  function log(message, payload) {
    if (typeof payload !== 'undefined') console.log('[C1 Trips Helper]', message, payload);
    else console.log('[C1 Trips Helper]', message);
  }
})();
