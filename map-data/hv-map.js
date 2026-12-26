/* Hudson Valley historical and Mesonet sites map, styled after the reference map
 * ("Hudson Valley Historical and Mesonet Sites Map.pdf"). Its layers live in map-data/hv-gis/ and are
 * rebuilt from that PDF by scripts/hv_map_from_pdf.py; the same layers make up the RustGIS project
 * hv-gis/hudson-valley-sites.rgis. The shaded relief (relief.jpg) comes from scripts/hv_relief.py.
 *
 * Expects Leaflet on the page, window.HV_ACADEMIES (from build_hudson_valley.py) and a #hvMap element.
 * Options on the element: data-base (folder holding the map data, default "map-data/"),
 * data-click="filter" to filter the browser table when an academy is clicked, data-static to
 * disable interaction (for printing), data-fit="aoi" to show the reference map's whole frame. */
(function () {
  const el = document.getElementById('hvMap');
  if (!el || !window.L) return;
  const base = (el.dataset.base || 'map-data/') + 'hv-gis/';
  const isStatic = el.hasAttribute('data-static');
  const map = L.map(el, {
    scrollWheelZoom: false, zoomSnap: 0.25, attributionControl: true,
    zoomControl: !isStatic, dragging: !isStatic, doubleClickZoom: !isStatic,
  });
  map.attributionControl.setPrefix(false).addAttribution('Relief: AWS Terrain Tiles (USGS 3DEP, SRTM) &bull; Stations: NYS Mesonet &bull; Counties: US Census &bull; Sites: reference map');
  // The reference map's frame (aoi.json) for printing; the ten Hudson Valley counties for the browser
  if (el.dataset.fit === 'aoi') map.fitBounds([[40.109, -75.1667], [43.516, -71.6305]]);
  else map.fitBounds([[40.88, -74.78], [42.94, -73.27]], { padding: [4, 4] });

  // The browser's own palette: warm paper, brown for historic sites, blue for the Mesonet
  const ACCENT = '#8a3b12', MESO = '#2e5e9e', INK = '#6b5e45';
  [['relief', 150], ['fills', 300], ['lines', 400], ['outline', 450], ['mesonet', 600], ['sites', 650], ['labels', 660]]
    .forEach(([n, z]) => { map.createPane(n).style.zIndex = z; });
  map.getPane('labels').style.pointerEvents = 'none';
  map.getPane('tooltipPane').style.zIndex = 680;   // Leaflet's default, 650, is level with the dots and under the labels
  const layers = {
    relief: L.layerGroup().addTo(map), counties: L.layerGroup().addTo(map), outline: L.layerGroup().addTo(map),
    mesonet: L.layerGroup().addTo(map), sites: L.layerGroup().addTo(map), labels: L.layerGroup().addTo(map),
    radius: L.layerGroup(),
  };
  const get = f => fetch(base + f).then(r => r.json());

  // Shaded relief, pre-rendered by scripts/hv_relief.py (Web Mercator, tile-aligned)
  get('relief.json').then(r => {
    const [w, s, e, n] = r.bounds_lonlat;
    L.imageOverlay(base + 'relief.jpg', [[s, w], [n, e]], { pane: 'relief', interactive: false }).addTo(layers.relief);
  }).catch(() => {});
  get('ny_counties.geojson').then(gj => L.geoJSON(gj, {
    pane: 'lines', interactive: false, style: { color: '#b9b0a0', weight: 0.6, fill: false },
  }).addTo(layers.counties)).catch(() => {});
  get('hv_counties.geojson').then(gj => L.geoJSON(gj, {
    pane: 'fills', interactive: false, style: { color: INK, weight: 0.9, opacity: 0.8, fillColor: '#e8dcc0', fillOpacity: 0.35 },
  }).addTo(layers.outline)).catch(() => {});
  get('hudson_valley.geojson').then(gj => L.geoJSON(gj, {
    pane: 'outline', interactive: false, style: { color: INK, weight: 2, fill: false },
  }).addTo(layers.outline)).catch(() => {});
  get('county_labels.geojson').then(gj => gj.features.forEach(f => {
    const [lon, lat] = f.geometry.coordinates;
    L.marker([lat, lon], { pane: 'labels', interactive: false,
      icon: L.divIcon({ className: 'hv-county-label', html: f.properties.name, iconSize: null }) }).addTo(layers.labels);
  })).catch(() => {});
  get('mesonet_sites.geojson').then(gj => gj.features.forEach(f => {
    const [lon, lat] = f.geometry.coordinates, p = f.properties;
    L.circleMarker([lat, lon], { pane: 'mesonet', radius: 3.5, color: '#fff', weight: 1, fillColor: MESO, fillOpacity: 0.95 })
      .bindTooltip(`NYS Mesonet: ${p.name}${p.county ? ` (${p.county} County)` : ''}`).addTo(layers.mesonet);
  })).catch(() => {});

  const academies = Object.fromEntries((window.HV_ACADEMIES || []).map(a => [a.name, a]));
  get('historic_sites.geojson').then(gj => gj.features
    .sort((x, y) => x.properties.ten_plus - y.properties.ten_plus)   // larger dots on top
    .forEach(f => {
      const [lon, lat] = f.geometry.coordinates, p = f.properties;
      const m = L.circleMarker([lat, lon], { pane: 'sites', radius: p.ten_plus ? 7 : 4.5, color: '#fff',
        weight: p.ten_plus ? 1.5 : 1, fillColor: ACCENT, fillOpacity: 0.92 }).addTo(layers.sites);
      const a = academies[p.academy];
      m.bindTooltip(a
        ? `<b>${a.name}</b><br>${a.town}, ${a.county} County<br>${a.pages.toLocaleString()} pages, ${a.first}&ndash;${a.last}`
          + (p.ten_plus ? '<br>10+ consecutive years of data' : '')
        : `<b>${p.name}</b>${p.ten_plus ? '<br>10+ consecutive years of data' : ''}`, { direction: 'top' });
      // Near the top edge there is no room above the dot, so open below it
      m.on('tooltipopen', ev => {
        ev.tooltip.options.direction = map.latLngToContainerPoint(m.getLatLng()).y < 100 ? 'bottom' : 'top';
        ev.tooltip.update();
      });
      if (a) {
        L.circle([a.lat, a.lon], { radius: 30000, color: ACCENT, weight: 0.8, fillColor: ACCENT, fillOpacity: 0.06, interactive: false })
          .addTo(layers.radius);
        if (el.dataset.click === 'filter') {
          m.on('click', () => {
            const s = document.getElementById('academyFilter');
            const opt = s && [...s.options].find(o => o.value.startsWith(a.name + ' ('));
            if (!opt) return;
            s.value = opt.value;
            s.dispatchEvent(new Event('change'));
            document.getElementById('mainTable')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          });
        }
      }
    })).catch(() => {});

  // Toggles: <input type="checkbox" data-layer="relief|mesonet|radius|...">
  document.querySelectorAll('input[data-layer]').forEach(cb => {
    const apply = () => { const l = layers[cb.dataset.layer]; if (cb.checked) l.addTo(map); else map.removeLayer(l); };
    cb.addEventListener('change', apply);
    apply();
  });
})();
