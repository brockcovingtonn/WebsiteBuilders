# Website Builders

Two apps in one repository. Each has its own `package.json` and is deployed separately.

- `website/`: the public site that shows what we make and takes inquiries.
- `platform/`: the private back end for inquiries, outreach, finding local businesses, and building and sharing sample websites.

The website's form sends inquiries to `POST {PLATFORM_URL}/api/inquiries`.
