# Platform

The private back end: inquiries, finding and ranking local businesses, client records, outreach, the sample site builder, and private links for clients.

## Run it on your computer

Needs Node 22 or newer.

```
npm install
npm run dev
```

Open http://localhost:4000 and create the first account. Data is kept in `.data/`. To turn on AI, copy `.env.example` to `.env.local` and add an Anthropic API key.

Checks: `npm test` and `npm run typecheck`.

## Put it online

Any host that runs a Docker container works, with a Postgres database. Set the variables in `.env.example`; `DATABASE_URL`, `APP_URL`, `WEBSITE_ORIGINS` and `SETUP_CODE` are required (Render supplies its own address, so `APP_URL` can be left out there). The database tables are created on first start, in their own `app` schema.

`render.yaml` in the repository root sets it up on Render's free plan with a free Neon database, for testing only: it sleeps after 15 idle minutes and searches are slow. In Render, choose New > Blueprint, pick this repository, then enter the Neon connection string and a setup code you make up. Move to a paid plan before clients get links.

Run it behind HTTPS, on a host that sets `X-Forwarded-For` (used for rate limits). Vercel isn't a good fit: its fair use rules exclude scrapers, and this app reads other businesses' websites.

## Preview without a server

`node preview/build.mjs http://localhost:4000 out.html` turns a running copy on an empty database (started with `SETUP_CODE=preview`) into one HTML page: real screens filled with the sample data, with the builder, contractor search, proposals and the client page working.

## Inquiry form

The public website sends `POST /api/inquiries` as JSON.

- Required: `name`, `email`, `message`
- Optional: `phone`, `businessName`, `website`, `service`, `budget`, `source`, `page`
- `fax` is a hidden field people never see. If it is filled in, the message is dropped.

Answers: `201 {"ok":true}`, `422 {"ok":false,"errors":{"email":"..."}}`, `429 {"ok":false,"error":"..."}`.

## How it works

- **Finding businesses** (`src/lib/discovery`): reads the Overture Maps places data, a free directory whose licenses allow storing it. Google's rules don't allow saving its listings, so Google is only linked to.
- **Licensed contractors** (`src/lib/discovery/licenses.ts`, `contractors.ts`): takes the state license board's free files, chosen on the Find page. County files (Excel, up to 10 trades each) add to the list; the License Master file (CSV, about 80 MB) replaces it. The License Master file can also be fetched automatically, but the state's server hangs up after 150 seconds, so it often arrives incomplete and is then refused. Don't script the county form: the state's firewall blocks it. A search matches license holders to directory listings by phone and name, which is where websites come from. The state's list has no websites or email addresses, so anyone without a listing shows as "look for a website", never as having none. Many license holders work alone from home and use a personal phone: call by hand, and keep the mailing address private.
- **Checking websites** (`src/lib/audit.ts`, `src/lib/scoring.ts`): follows robots.txt, never connects to private addresses, and says "unknown" when a site blocks it instead of guessing.
- **Sample sites** (`src/lib/site`): stored as a structured document, not HTML. The renderer escapes all text, so copied or AI-written text can't add code to a page.
- **Trades** (`src/lib/site/trades.ts`): the section order, look and typical wording for each kind of business. Anything typical instead of found is listed for the team to confirm.
- **Pipeline** (`src/lib/pipeline.ts`): one next step per business, worked out from what happened last. A reminder someone set always comes first.
- **Proposals**: a client can only accept the exact version they opened, once, before its last day. Accepting makes them a client; it takes no payment.
- **Launch and care** (`src/lib/care.ts`, `src/lib/clients.ts`): accepting a proposal, or setting the stage to Client, starts a launch checklist. Its steps are set in Settings. Each client gets a private page (`/c/...`) to tick off their steps, ask for changes and add photos. It works only while they're a client, and its link can be replaced. Nothing is emailed: the team sees requests on Today and Clients, and the client sees replies on their page.
- **Live sites** (`src/app/live`, `src/proxy.ts`): putting a site live saves a copy, so later edits stay private until someone updates it. A visit on a client's own domain shows that copy and nothing else from this app. Search engines are allowed in only there. To connect a domain, save it on the client's record, add it as a custom domain with the host, then add the DNS records the host shows. This needs `APP_URL` to be right (Render supplies its own address), because any other address is treated as a client's. Render's Hobby plan includes two custom domains, and more cost $0.25 a month each (checked December 2026).
- **Sample data** (`src/lib/sample.ts`): made-up businesses, removable in one click.
- **Outreach**: emails go out from your own mailbox, with the address and opt-out link US law requires. Anyone who opts out is blocked from further outreach.

After changing `src/lib/db/schema.ts`, run `npm run db:generate`.
