// Interactive map on the Impact page. It uses only files from this site: no
// API key or map service. If it cannot load, the still picture stays in place.
// Coastlines in /data/map.json are from Natural Earth (public domain).
(async () => {
  const frame = document.querySelector('[data-work-map]');
  if (!frame || !window.L) return;

  let data;
  try {
    const response = await fetch('/data/map.json');
    if (!response.ok) return;
    data = await response.json();
  } catch { return; }

  const homeBounds = [[-12.6, 155.3], [-5, 169]];
  const islandZoom = 5; // island names from here in; country names further out
  // [name, latitude, longitude, side of the point the name sits on]
  const islands = [
    ['Choiseul', -6.8, 157.1, 'right'], ['Santa Isabel', -7.6, 159.2, 'right'],
    ['New Georgia', -9.05, 157.3, 'center'], ['Malaita', -8.8, 161.45, 'right'],
    ['Guadalcanal', -10.15, 159.9, 'center'], ['Makira', -10.4, 162.5, 'right'],
    ['Rennell', -11.75, 160.7, 'right'], ['Santa Cruz Islands', -9.4, 167, 'center'],
    ['Ontong Java', -5.3, 159.75, 'right']
  ];
  // Longitudes past 180 keep the Americas to the right of the Pacific.
  const countries = [['Australia', -25, 134, 'center'], ['United States', 39, 262, 'center']];
  const neighbours = [['Solomon Islands', -7, 163, 'right'], ['Papua New Guinea', -6.5, 144, 'center'], ['Vanuatu', -16, 168.5, 'right'],
    ['Fiji', -18, 179.5, 'right'], ['New Zealand', -41, 175.5, 'right']];

  const picture = [...frame.childNodes];
  let map;
  try {
    frame.replaceChildren();
    frame.classList.add('is-interactive');
    map = L.map(frame, {
      zoomSnap: 0.5, minZoom: frame.clientWidth < 750 ? 1 : 2, maxZoom: 9,
      maxBounds: [[-75, -60], [85, 390]], maxBoundsViscosity: 1,
      scrollWheelZoom: false // until the map is clicked, so the page still scrolls
    });
    map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>').addAttribution('Natural Earth');
    map.fitBounds(homeBounds);

    L.geoJSON(data.world, { interactive: false, style: { color: '#d5e6e8', weight: 0.75, fillColor: '#b9c4a6', fillOpacity: 1 } }).addTo(map);
    const green = { interactive: false, color: '#3b6342', weight: 2, fillColor: '#3b6342', fillOpacity: 1 };
    L.geoJSON(data.solomonIslands, { interactive: false, style: green }).addTo(map);
    // Ontong Java is missing from the coastline data, so its position is marked with a ring.
    L.circle([-5.3, 159.4], { ...green, radius: 22000, weight: 3, dashArray: '5 4', fill: false }).addTo(map);

    const labelGroup = (places, className = '') => L.layerGroup(places.map(([name, lat, lng, side]) => {
      const text = document.createElement('span');
      text.textContent = name;
      return L.marker([lat, lng], {
        interactive: false, keyboard: false,
        icon: L.divIcon({ className: `map-label map-label-${side} ${className}`, html: text, iconSize: [0, 0] })
      });
    }));
    const layers = [
      [labelGroup(islands), zoom => zoom >= islandZoom],
      [labelGroup(countries, 'map-label-country'), zoom => zoom < islandZoom],
      [labelGroup(neighbours, 'map-label-country'), zoom => zoom < islandZoom && zoom >= 4],
      // A ring so the country is easy to find once it is too small to see
      [L.circleMarker([-9, 160.5], { interactive: false, radius: 24, color: '#b5402c', weight: 3, fill: false }), zoom => zoom < 4],
      [labelGroup([['Solomon Islands', -9, 160.5, 'beside-ring']], 'map-label-country'), zoom => zoom < 4]
    ];
    const showLayers = () => layers.forEach(([layer, visible]) => {
      if (visible(map.getZoom())) layer.addTo(map);
      else layer.remove();
    });
    map.on('zoomend', showLayers);
    showLayers();
  } catch (error) {
    console.error('The interactive map could not start.', error);
    map?.remove();
    frame.classList.remove('is-interactive');
    frame.replaceChildren(...picture);
    return;
  }

  map.on('click', () => map.scrollWheelZoom.enable());
  map.on('mouseout', () => map.scrollWheelZoom.disable());
  frame.setAttribute('role', 'region');
  frame.setAttribute('aria-label', 'Interactive map of the Solomon Islands. Use the arrow keys to move and the plus and minus keys to zoom.');

  const controls = document.querySelector('[data-map-controls]');
  controls.hidden = false;
  controls.querySelector('[data-map-reset]').addEventListener('click', () => map.fitBounds(homeBounds));
})();
