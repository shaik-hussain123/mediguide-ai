/**
 * @file Nearby Clinic Finder component.
 * Uses OpenStreetMap + Overpass API via backend proxy.
 * Features: geolocation, nearby search, type filter, radius selector, map view.
 */
import { $, $$, showToast, escapeHtml as h } from '../utils/helpers.js';
import * as backend from '../services/backend.js';
import { t, currentLang } from '../i18n.js';

const TYPE_LABELS = {
  clinic: 'Clinic',
  hospital: 'Hospital',
  pharmacy: 'Pharmacy',
  emergency: 'Emergency Care'
};

const TYPE_ICONS = {
  clinic: 'fa-clinic-medical',
  hospital: 'fa-hospital',
  pharmacy: 'fa-prescription-bottle-medical',
  emergency: 'fa-ambulance'
};

const RADIUS_OPTIONS = [
  { value: 1000, label: '1 km' },
  { value: 3000, label: '3 km' },
  { value: 5000, label: '5 km' },
  { value: 10000, label: '10 km' }
];

let map = null;
let markers = [];
let userMarker = null;
let currentLat = null;
let currentLon = null;
let manualLocations = [];

function createMap(lat, lon) {
  if (typeof L === 'undefined') {
    console.warn('Leaflet not loaded');
    return null;
  }

  const container = $('#clinicMap');
  if (!container) return null;

  if (map) {
    map.setView([lat, lon], 14);
    requestAnimationFrame(() => map?.invalidateSize());
    return map;
  }

  container.innerHTML = '';
  map = L.map('clinicMap', {
    center: [lat, lon],
    zoom: 14,
    zoomControl: true,
    attributionControl: true
  });

  const isLocalDevelopment = ['localhost', '127.0.0.1'].includes(window.location.hostname);
  const tileUrl = isLocalDevelopment
    ? 'https://tiles.stadiamaps.com/tiles/alidade_smooth/{z}/{x}/{y}{r}.png'
    : 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
  const attribution = isLocalDevelopment
    ? '&copy; <a href="https://stadiamaps.com/">Stadia Maps</a> &copy; <a href="https://openmaptiles.org/">OpenMapTiles</a> &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'
    : '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

  L.tileLayer(tileUrl, {
    maxZoom: 19,
    attribution,
    referrerPolicy: 'strict-origin-when-cross-origin'
  }).addTo(map);

  requestAnimationFrame(() => map?.invalidateSize());
  return map;
}

function setMapStatus(message = '') {
  const container = $('#clinicMap');
  if (!container) return;
  container.querySelector('.map-status')?.remove();
  if (!message) return;
  const status = document.createElement('p');
  status.className = 'map-status';
  status.setAttribute('role', 'status');
  status.textContent = message;
  container.appendChild(status);
}

function addUserMarker(lat, lon) {
  if (!map) return;
  if (userMarker) map.removeLayer(userMarker);

  userMarker = L.circleMarker([lat, lon], {
    radius: 10,
    fillColor: '#2563eb',
    color: '#fff',
    weight: 2,
    opacity: 1,
    fillOpacity: 0.9
  }).addTo(map);

  userMarker.bindPopup('<strong>Your Location</strong>').openPopup();
}

function addPlaceMarkers(places) {
  if (!map) return;

  // Clear existing markers
  markers.forEach(m => map.removeLayer(m));
  markers = [];

  const typeColors = {
    clinic: '#16a34a',
    hospital: '#dc2626',
    pharmacy: '#2563eb',
    emergency: '#ea580c'
  };

  places.forEach(place => {
    const color = typeColors[place.type] || '#6b7280';
    const marker = L.circleMarker([place.latitude, place.longitude], {
      radius: 8,
      fillColor: color,
      color: '#fff',
      weight: 2,
      opacity: 1,
      fillOpacity: 0.9
    }).addTo(map);

    const popupContent = `
      <div class="place-popup">
        <strong>${h(place.name)}</strong>
        <div class="place-popup-type"><i class="fas ${TYPE_ICONS[place.type]}" aria-hidden="true"></i> ${h(TYPE_LABELS[place.type])}</div>
        <div class="place-popup-address">${h(place.address)}</div>
        <div class="place-popup-distance">${Math.round(place.distance / 100) / 10} km away</div>
        <a href="${h(place.directions_url)}" target="_blank" rel="noopener noreferrer" class="place-popup-directions">
          <i class="fas fa-directions" aria-hidden="true"></i> Get Directions
        </a>
      </div>
    `;
    marker.bindPopup(popupContent);
    markers.push(marker);
  });

  // Fit bounds to show all markers + user location
  if (markers.length > 0) {
    const group = new L.featureGroup([userMarker, ...markers]);
    map.fitBounds(group.getBounds().pad(0.1));
  }
}

function renderPlaceList(places) {
  const container = $('#clinicList');
  if (!container) return;

  if (!places.length) {
    container.innerHTML = `<div class="clinic-empty"><i class="fas fa-map-marker-alt" aria-hidden="true"></i><p>No ${h(TYPE_LABELS[currentType])}s found within ${currentRadius / 1000} km.</p></div>`;
    return;
  }

  container.innerHTML = places.map(place => `
    <article class="clinic-card" data-lat="${place.latitude}" data-lon="${place.longitude}">
      <div class="clinic-icon" style="background: ${getTypeColor(place.type)}">
        <i class="fas ${TYPE_ICONS[place.type]}" aria-hidden="true"></i>
      </div>
      <div class="clinic-info">
        <h4>${h(place.name)}</h4>
        <div class="clinic-meta">
          <span class="clinic-type"><i class="fas ${TYPE_ICONS[place.type]}" aria-hidden="true"></i> ${h(TYPE_LABELS[place.type])}</span>
          <span class="clinic-distance">${Math.round(place.distance / 100) / 10} km</span>
        </div>
        <p class="clinic-address">${h(place.address)}</p>
        <a href="${h(place.directions_url)}" target="_blank" rel="noopener noreferrer" class="clinic-directions">
          <i class="fas fa-directions" aria-hidden="true"></i> Directions
        </a>
      </div>
    </article>
  `).join('');
}

function getTypeColor(type) {
  const colors = {
    clinic: '#16a34a',
    hospital: '#dc2626',
    pharmacy: '#2563eb',
    emergency: '#ea580c'
  };
  return colors[type] || '#6b7280';
}

let currentType = 'clinic';
let currentRadius = 5000;
let isSearching = false;
let controlsInitialized = false;

const SERVER_REQUIRED_MESSAGE = 'Location and nearby-place search need the MediGuide app server. Run `npm start` and open the app at that server address (for example, http://127.0.0.1:5600), then try again. Find My Location only sets coordinates; it cannot load nearby facilities without the server.';

async function appServerAvailable() {
  if (!backend.isOnline()) await backend.refreshHealth();
  return backend.isOnline();
}

function setLocation(lat, lon, label) {
  currentLat = lat;
  currentLon = lon;
  markers.forEach((marker) => map?.removeLayer(marker));
  markers = [];
  $('#currentLocation').textContent = label;
  $('#currentLocation').setAttribute('aria-label', `Selected location: ${label}`);
  $('#manualLocationResults').hidden = true;
  createMap(lat, lon);
  addUserMarker(lat, lon);
  setMapStatus();
}

async function searchManualLocation() {
  const input = $('#manualLocationQuery');
  const button = $('#manualLocationSearchBtn');
  const resultsBox = $('#manualLocationResults');
  const searchText = input.value.trim();
  if (searchText.length < 2) {
    showToast('Enter at least 2 characters to search for a location.', 'warn');
    input.focus();
    return;
  }

  button.disabled = true;
  resultsBox.hidden = false;
  resultsBox.textContent = 'Checking the app server...';
  try {
    if (!(await appServerAvailable())) {
      resultsBox.textContent = SERVER_REQUIRED_MESSAGE;
      showToast(SERVER_REQUIRED_MESSAGE, 'warn');
      return;
    }
    resultsBox.textContent = 'Searching locations...';
    const data = await backend.api(`/api/places/geocode?q=${encodeURIComponent(searchText)}`, { auth: false });
    manualLocations = data.results || [];
    if (!manualLocations.length) {
      resultsBox.textContent = 'No matching locations found. Try a nearby city, area or PIN code.';
      return;
    }
    resultsBox.innerHTML = manualLocations.map((location, index) => `
      <button type="button" class="manual-location-option" role="option" aria-selected="false" data-location-index="${index}">
        <i class="fas fa-location-dot" aria-hidden="true"></i> ${h(location.name)}
      </button>
    `).join('');
  } catch (error) {
    resultsBox.textContent = error.message || 'Could not search locations. Please try again.';
    showToast(error.message || 'Could not search locations. Please try again.', 'error');
  } finally {
    button.disabled = false;
  }
}

async function searchNearby() {
  if (isSearching) return;
  if (currentLat === null || currentLon === null) {
    showToast('Choose a location using Find My Location or Choose Location Manually before searching.', 'warn');
    return;
  }
  if (!(await appServerAvailable())) {
    const message = 'Nearby facility search requires the MediGuide app server. ' +
      'Run `npm start` and open the app at that server address (for example, http://127.0.0.1:5600).';
    $('#clinicList').innerHTML = `<div class="clinic-error" role="status"><i class="fas fa-triangle-exclamation" aria-hidden="true"></i><p>${h(message)}</p></div>`;
    showToast(message, 'warn');
    return;
  }

  isSearching = true;
  const btn = $('#searchClinicsBtn');
  const originalText = btn?.innerHTML;
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin" aria-hidden="true"></i> Searching...';
  }

  $('#clinicList').innerHTML = '<div class="loading"><i class="fas fa-spinner fa-spin" aria-hidden="true"></i> Searching...</div>';
  markers.forEach((marker) => map?.removeLayer(marker));
  markers = [];
  setMapStatus('Searching nearby facilities…');

  try {
    const params = new URLSearchParams({
      latitude: String(currentLat),
      longitude: String(currentLon),
      radius: String(currentRadius),
      type: currentType,
    });
    const data = await backend.api(`/api/places/nearby?${params}`, {
      method: 'GET',
      auth: backend.isOnline()  // Only auth if online
    });

    renderPlaceList(data.places || []);
    if (map || createMap(currentLat, currentLon)) {
      setMapStatus();
      addUserMarker(currentLat, currentLon);
      addPlaceMarkers(data.places || []);
    } else {
      $('#clinicMap').innerHTML = '<div class="map-error">Interactive map is unavailable. Use the facility list and directions instead.</div>';
    }

    if (data.places?.length) {
      showToast(`Found ${data.places.length} ${TYPE_LABELS[currentType].toLowerCase()}(s) nearby`, 'success');
    } else {
      showToast(`No ${TYPE_LABELS[currentType].toLowerCase()}s found within ${currentRadius / 1000} km`, 'info');
    }
  } catch (err) {
    console.error('Places search error:', err);
    showToast(err.message || 'Failed to search nearby places. Please try again.', 'error');
    const mapSearch = new URL('https://www.google.com/maps/search/');
    mapSearch.searchParams.set('api', '1');
    mapSearch.searchParams.set('query', `${TYPE_LABELS[currentType]} near ${currentLat},${currentLon}`);
    $('#clinicList').innerHTML = `<div class="clinic-error" role="status">
      <i class="fas fa-triangle-exclamation" aria-hidden="true"></i>
      <div><p>Nearby search is temporarily unavailable. Please try again shortly.</p>
        <a class="clinic-fallback-link" href="${h(mapSearch.href)}" target="_blank" rel="noopener noreferrer">
          Search this area in Google Maps <i class="fas fa-external-link-alt" aria-hidden="true"></i>
        </a>
      </div>
    </div>`;
    if (map || createMap(currentLat, currentLon)) {
      addUserMarker(currentLat, currentLon);
      setMapStatus('Nearby places could not be loaded. The map shows your location only.');
    } else {
      $('#clinicMap').innerHTML = '<div class="map-error">Map unavailable. Use the facility list and directions instead.</div>';
    }
  } finally {
    isSearching = false;
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = originalText;
    }
  }
}

function getCurrentLocation() {
  const btn = $('#locateBtn');
  const originalText = btn?.innerHTML;

  if (!navigator.geolocation) {
    showToast('Geolocation is not supported by your browser.', 'error');
    return;
  }

  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin" aria-hidden="true"></i> Locating...';
  }

  navigator.geolocation.getCurrentPosition(
    (position) => {
      const lat = position.coords.latitude;
      const lon = position.coords.longitude;
      setLocation(lat, lon, `${lat.toFixed(4)}, ${lon.toFixed(4)}`);
      showToast('Location found. Searching nearby facilities...', 'info');
      void searchNearby();

      if (btn) {
        btn.disabled = false;
        btn.innerHTML = originalText;
      }

    },
    (error) => {
      let message = 'Could not get your location. ';
      if (error.code === error.PERMISSION_DENIED) {
        message += 'Please enable location permission in browser settings.';
      } else if (error.code === error.POSITION_UNAVAILABLE) {
        message += 'Location information is unavailable.';
      } else if (error.code === error.TIMEOUT) {
        message += 'Location request timed out.';
      }
      showToast(message, 'error');

      if (btn) {
        btn.disabled = false;
        btn.innerHTML = originalText;
      }
    },
    {
      enableHighAccuracy: true,
      timeout: 15000,
      maximumAge: 300000
    }
  );
}

function initTypeFilter() {
  const container = $('#typeFilter');
  if (!container) return;

  container.innerHTML = Object.entries(TYPE_LABELS).map(([key, label]) => `
    <button type="button" class="type-chip${key === currentType ? ' active' : ''}" data-type="${key}" aria-pressed="${key === currentType}">
      <i class="fas ${TYPE_ICONS[key]}" aria-hidden="true"></i> ${h(label)}
    </button>
  `).join('');

  container.querySelectorAll('.type-chip').forEach(btn => {
    btn.addEventListener('click', () => {
      currentType = btn.dataset.type;
      container.querySelectorAll('.type-chip').forEach(b => {
        b.classList.toggle('active', b === btn);
        b.setAttribute('aria-pressed', b === btn);
      });
      if (!isSearching && currentLat !== null) searchNearby();
    });
  });
}

function initRadiusSelector() {
  const select = $('#radiusSelect');
  if (!select) return;

  select.innerHTML = RADIUS_OPTIONS.map(opt => `
    <option value="${opt.value}"${opt.value === currentRadius ? ' selected' : ''}>${h(opt.label)}</option>
  `).join('');

  select.addEventListener('change', () => {
    currentRadius = parseInt(select.value, 10);
    if (!isSearching && currentLat !== null) searchNearby();
  });
}

export function initClinicFinder() {
  // Check if we're on the clinic finder page
  const page = $('#pageClinic');
  if (!page || page.hidden) return;

  if (!controlsInitialized) {
    initTypeFilter();
    initRadiusSelector();
    $('#locateBtn')?.addEventListener('click', getCurrentLocation);
    $('#searchClinicsBtn')?.addEventListener('click', searchNearby);

    $('#locateBtn')?.addEventListener('keydown', (e) => {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        getCurrentLocation();
      }
    });
    $('#manualLocationSearchBtn')?.addEventListener('click', searchManualLocation);
    $('#manualLocationQuery')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        searchManualLocation();
      }
    });
    $('#manualLocationResults')?.addEventListener('click', (e) => {
      const option = e.target.closest('[data-location-index]');
      if (!option) return;
      const location = manualLocations[Number(option.dataset.locationIndex)];
      if (!location) return;
      setLocation(location.latitude, location.longitude, location.name);
      showToast('Location selected. Searching nearby...', 'success');
      searchNearby();
    });
    controlsInitialized = true;
  }

  if (map) {
    requestAnimationFrame(() => map?.invalidateSize());
  } else {
    $('#clinicMap').innerHTML = '<div class="map-placeholder"><i class="fas fa-map-marker-alt" aria-hidden="true"></i><p>Click "Find My Location" to start</p></div>';
  }

  // Try to restore last known location from storage
  const stored = localStorage.getItem('mediguide_last_location');
  if (stored) {
    try {
      const { lat, lon, timestamp } = JSON.parse(stored);
      // Use if less than 1 hour old
      if (Date.now() - timestamp < 3600000) {
        setLocation(lat, lon, `${lat.toFixed(4)}, ${lon.toFixed(4)}`);
        searchNearby();
      }
    } catch { /* ignore */ }
  }

}

export function destroyClinicFinder() {
  if (map) {
    map.remove();
    map = null;
  }
  markers = [];
  userMarker = null;
  currentLat = null;
  currentLon = null;
}

// Store location on page unload
window.addEventListener('beforeunload', () => {
  if (currentLat && currentLon) {
    localStorage.setItem('mediguide_last_location', JSON.stringify({
      lat: currentLat,
      lon: currentLon,
      timestamp: Date.now()
    }));
  }
});
