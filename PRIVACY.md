# Privacy Policy for ApiClay Plugin for Bubble.io

Maintained by **ApiClay Team** ([https://apiclay.com](https://apiclay.com)).

## Data Processed by This Plugin

1. **Bubble Server-Side Actions (`actions/*.js`)**:
   - Executes on Bubble's backend using your encrypted private `ApiClay API Key` (`apiclay_...`, configured in the Bubble Plugins tab) to call ApiClay (`https://api.apiclay.com/v1/api/...`, `/v1/catalog/*`, `/v1/account/status`, `/v1/pricing/catalog`, `/v1/monitors`, `/v1/websets`, `/v1/import`, `/v1/apis`, and `/v1/mcp`).
   - Route parameters, request bodies, and extraction target URLs are forwarded by ApiClay to the upstream API provider or public web page requested by your workflow.
   - Optional private own-proxy keys (`ApiClay Proxy Host`, `ApiClay Proxy Username`, `ApiClay Proxy Password`) stay encrypted on Bubble's backend, are only forwarded over HTTPS to ApiClay when own-proxy routing is enabled for a matching proxy host, and are never transmitted to visitor browsers.
   - Your private `ApiClay API Key` is never transmitted to visitor browsers.

2. **Browser-Safe Client App Element (`actions/apiclay_client_app.js`)**:
   - Executes in visitor browsers using `@apiclay/web` and a public Web Client App ID (`app_...`).
   - ApiClay issues 7-day anonymous device passes and processes browser `Origin` headers and IP addresses (stored up to 30 days for abuse prevention and rate limiting) while forwarding allowed vendor route inputs to those upstream API providers.

## Credentials and Retention

- This plugin collects no independent telemetry and stores no user data outside your Bubble app and ApiClay.
- Rotate or revoke keys at [https://apiclay.com/dashboard/keys](https://apiclay.com/dashboard/keys) and manage or pause Client Apps at [https://apiclay.com/dashboard/client-apps](https://apiclay.com/dashboard/client-apps).
- Full platform privacy details are available at [https://apiclay.com/privacy](https://apiclay.com/privacy) and [https://apiclay.com/terms](https://apiclay.com/terms).

## Privacy Contact

Contact **ApiClay Team** at [hello@apiclay.com](mailto:hello@apiclay.com) or [https://apiclay.com/contact](https://apiclay.com/contact).
