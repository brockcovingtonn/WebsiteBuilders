// Shared by every page: phone menu, contact email, and handing text to the inquiry form.
{
  const menu = document.getElementById('mb'), nav = document.getElementById('nv');
  const set = open => { nav.classList.toggle('open', open); menu.setAttribute('aria-expanded', open); menu.textContent = open ? 'Close' : 'Menu'; };
  menu.onclick = () => set(!nav.classList.contains('open'));
  nav.addEventListener('click', e => e.target.closest('a') && set(false));
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && nav.classList.contains('open')) { set(false); menu.focus(); } });

  const email = (window.SITE || {}).email;
  if (email) { const a = document.createElement('a'); a.href = 'mailto:' + email; a.textContent = email; document.getElementById('fe').append(a); }

  // The inquiry form on index.html keeps its draft in this tab, as an array in FIELDS order.
  const KEY = 'inquiry-draft', FIELDS = ['name', 'email', 'businessName', 'phone', 'website', 'service', 'message'];
  window.draft = add => {
    let d = [];
    try { d = JSON.parse(sessionStorage.getItem(KEY) || '[]'); } catch {}
    for (const k in add) {
      const i = FIELDS.indexOf(k), old = d[i] || '';
      d[i] = k === 'message' && old && !old.includes(add[k]) ? old + '\n\n' + add[k] : add[k];
      if (k === 'message' && old.includes(add[k])) d[i] = old;
    }
    try { sessionStorage.setItem(KEY, JSON.stringify(FIELDS.map((_, i) => d[i] || ''))); } catch {}
  };
}
