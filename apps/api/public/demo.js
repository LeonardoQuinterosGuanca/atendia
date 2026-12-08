// La página de ejemplo toma la clave de la URL (?key=...) e inserta el
// widget igual que lo haría el <script> en la web de un negocio.
const key = new URLSearchParams(location.search).get('key');
if (key) {
  const script = document.createElement('script');
  script.src = '/widget.js';
  script.dataset.key = key;
  document.body.append(script);
  fetch(`/public/widget/${encodeURIComponent(key)}`)
    .then((res) => (res.ok ? res.json() : null))
    .then((config) => {
      if (config) document.getElementById('name').textContent = config.businessName;
    });
} else {
  document.getElementById('note').textContent =
    'Falta la clave del widget: abrí esta página desde el panel (sección Widget).';
}
