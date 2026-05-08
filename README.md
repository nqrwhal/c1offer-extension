# Capital One Offers Shopping Trips Helper

MIT License

A Chrome extension that enhances the Capital One Offers Shopping Trips page with:

- trip status from the `version=2` payload
- payout tracking status from the `version=4` payload
- adjusted order amount display with the original amount in parentheses
- cashback amount and cashback percentage in the payout column

## Scope

This extension is for `capitaloneoffers.com` only.

It does **not** target `capitaloneshopping.com`, which is a different site and may have different page structure and data flow.

## What it does

On `https://capitaloneoffers.com/c1-offers/shopping-trips`, the extension:

1. Captures the site’s own authenticated `fetch` responses.
2. Reads the `version=2` shopping-trips payload for order and payout amounts.
3. Reads the `version=4` shopping-trips payload for payout tracking state.
4. Merges both payloads by trip id.
5. Updates the existing table in place.

## Display behavior

- `Adjusted` trips show the adjusted order amount first, followed by the original amount in parentheses when it differs.
- Payout amounts show the credit amount, plus tracking status when available.
- Cashback percentage is shown beside the payout amount when it can be calculated.
- `Waiting` payouts older than 3 days are shown as `not tracked`.

## Install locally

1. Open Chrome and go to `chrome://extensions`.
2. Enable `Developer mode`.
3. Click `Load unpacked`.
4. Select this repository folder.

## Release

This repo is intended to be shipped as a zip release artifact.

Use the helper script for a repeatable release flow:

```bash
./scripts/release.sh v0.1.0
```

## Development notes

- The extension only runs on the Capital One Offers shopping trips page.
- It does not modify the page’s dropdown filters.
- It works by observing the site’s own network responses rather than making its own authenticated requests.
