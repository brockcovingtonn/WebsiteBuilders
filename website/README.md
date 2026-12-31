# Public website

Static HTML, CSS and JavaScript with no build step.

- Run it: `npm run dev`, then open http://localhost:3000
- Settings: `config.js`. Set `platformUrl` to the platform's address so the inquiry form posts to `{platformUrl}/api/inquiries`. Until it is set, the form tells visitors that nothing was sent.
- Samples: `samples/*.html`, one self-contained file each. `samples/before.html` is the "before" page in the home page slider. The slider and cards use screenshots in `img/`, so retake them when a sample changes.
- Name: "Cornerlot" is a placeholder. To change it, run `sed -i 's/Cornerlot/New name/g' index.html README.md` in this folder.

All sample businesses are fictional and say so on the page.
