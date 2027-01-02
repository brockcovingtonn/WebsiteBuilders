# Public website

Static HTML, CSS and JavaScript with no build step.

- Run it: `npm run dev`, then open http://localhost:3000
- Settings: `config.js`. `platformUrl` is the platform's address, and the inquiry form posts to `{platformUrl}/api/inquiries`. This site's own address must also be listed in `WEBSITE_ORIGINS` on the platform, or browsers refuse to send. If `platformUrl` is empty, the form tells visitors that nothing was sent.
- Pages: `index.html`, `trades.html` (what each kind of business needs) and `questions.html` (owner's guide). They share `style.css` and `site.js`. The header and footer are repeated in each page, so change all three together.
- Samples: `samples/*.html`, one self-contained file each. `samples/before.html` is the "before" page in the home page slider. The slider and cards use screenshots in `img/`, so retake them when a sample changes.
- Name: "Cornerlot" is a placeholder. To change it, run `sed -i 's/Cornerlot/New name/g' index.html trades.html questions.html README.md` in this folder.

All sample businesses are fictional and say so on the page.
