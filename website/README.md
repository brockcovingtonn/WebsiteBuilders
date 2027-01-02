# Public website

Static HTML, CSS and JavaScript. Nothing is compiled; `npm run build` only copies the public files into `dist/`.

- Run it: `npm run dev`, then open http://localhost:3000
- Settings: `config.js`. `platformUrl` is the platform's address, and the inquiry form posts to `{platformUrl}/api/inquiries`. This site's own address must also be listed in `WEBSITE_ORIGINS` on the platform, or browsers refuse to send. If `platformUrl` is empty, the form tells visitors that nothing was sent.
- Pages: `index.html`, `trades.html` (what each kind of business needs) and `questions.html` (owner's guide). They share `style.css` and `site.js`. The header and footer are repeated in each page, so change all three together.
- Samples: `samples/*.html`, one self-contained file each. `samples/before.html` is the "before" page in the home page slider. The slider and cards use screenshots in `img/`, so retake them when a sample changes.
- Name: "Cornerlot" is a placeholder. To change it, run `sed -i 's/Cornerlot/New name/g' index.html trades.html questions.html README.md` in this folder.

All sample businesses are fictional and say so on the page.

## Put it online

`render.yaml` in this folder sets it up as a free static site on Render, separate from the platform. Merging it to `main` puts nothing online.

1. In Render, choose New > Blueprint, pick this repository and the `main` branch, and set Blueprint Path to `website/render.yaml`.
2. When the site has an address, add it to `WEBSITE_ORIGINS` on the `client-platform` service, with `https://` and no trailing slash.
3. Send one inquiry from the site and check that it arrives in the platform.

Anyone with the address can open the site, but search engines are told not to list it. To launch, change `noindex` to `all` in `render.yaml`. Before launching, settle the business name, contact email, privacy policy and the promises in the text.
