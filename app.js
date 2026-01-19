// ===== Global Variables =====
let map;
let geojsonLayer;
let allFeatures = [];
let filteredFeatures = [];
let markers;
const DATA_URL = 'https://archivo.infraestructura.gob.ar/dataset/ssisu/20231205_info_publica.geojson';

// ===== DOM Elements =====
const loadingScreen = document.getElementById('loading-screen');
const loadingStatus = document.getElementById('loading-status');
const progressFill = document.getElementById('progress-fill');
const sidebar = document.getElementById('sidebar');
const toggleBtn = document.getElementById('toggle-sidebar');
const searchInput = document.getElementById('search-input');
const searchResults = document.getElementById('search-results');
const detailPanel = document.getElementById('detail-panel');
const detailContent = document.getElementById('detail-content');
const closeDetailBtn = document.getElementById('close-detail');
const chartsModal = document.getElementById('charts-modal');
const showChartsBtn = document.getElementById('show-charts');
const closeModalBtn = document.getElementById('close-modal');

// Filter elements
const filterProvincia = document.getElementById('filter-provincia');
const filterClasificacion = document.getElementById('filter-clasificacion');
const filterDecada = document.getElementById('filter-decada');
const filterElectricidad = document.getElementById('filter-electricidad');
const filterAgua = document.getElementById('filter-agua');
const clearFiltersBtn = document.getElementById('clear-filters');
const applyFiltersBtn = document.getElementById('apply-filters');

// Stats elements
const totalBarrios = document.getElementById('total-barrios');
const totalFamilias = document.getElementById('total-familias');
const totalViviendas = document.getElementById('total-viviendas');
const filteredCount = document.getElementById('filtered-count');
const filteredFamilias = document.getElementById('filtered-familias');
const filteredViviendas = document.getElementById('filtered-viviendas');
const filteredSuperficie = document.getElementById('filtered-superficie');

// ===== Initialize Map =====
function initMap() {
    map = L.map('map', {
        center: [-38.416097, -63.616672],
        zoom: 5,
        zoomControl: false,
        preferCanvas: true
    });

    // Add zoom control to bottom right
    L.control.zoom({ position: 'bottomleft' }).addTo(map);

    // Dark tile layer
    L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
        subdomains: 'abcd',
        maxZoom: 19
    }).addTo(map);

    // Initialize marker cluster group
    markers = L.markerClusterGroup({
        chunkedLoading: true,
        spiderfyOnMaxZoom: true,
        showCoverageOnHover: false,
        maxClusterRadius: 50,
        iconCreateFunction: function (cluster) {
            const count = cluster.getChildCount();
            let size = 'small';
            if (count > 100) size = 'large';
            else if (count > 50) size = 'medium';

            return L.divIcon({
                html: `<div>${count}</div>`,
                className: `marker-cluster marker-cluster-${size}`,
                iconSize: L.point(40, 40)
            });
        }
    });
}

// ===== Load GeoJSON Data =====
async function loadData() {
    try {
        updateLoadingStatus('Descargando datos geográficos...', 10);

        const response = await fetch(DATA_URL);
        if (!response.ok) throw new Error('Error al descargar datos');

        updateLoadingStatus('Procesando datos...', 40);
        const data = await response.json();

        allFeatures = data.features;
        filteredFeatures = [...allFeatures];

        updateLoadingStatus('Generando mapa...', 60);
        await processFeatures();

        updateLoadingStatus('Configurando filtros...', 80);
        populateFilters();
        updateStats();

        updateLoadingStatus('¡Listo!', 100);

        setTimeout(() => {
            loadingScreen.classList.add('hidden');
        }, 500);

    } catch (error) {
        console.error('Error:', error);
        loadingStatus.textContent = 'Error al cargar datos. Reintentando...';
        setTimeout(loadData, 3000);
    }
}

function updateLoadingStatus(text, progress) {
    loadingStatus.textContent = text;
    progressFill.style.width = `${progress}%`;
}

// ===== Process Features =====
async function processFeatures() {
    markers.clearLayers();

    const batchSize = 500;
    for (let i = 0; i < filteredFeatures.length; i += batchSize) {
        const batch = filteredFeatures.slice(i, i + batchSize);

        batch.forEach(feature => {
            const center = getFeatureCenter(feature.geometry);
            if (!center) return;

            const props = feature.properties;
            const isVilla = props.clasificacion_barrio === 'Villa';
            const color = isVilla ? '#e74c3c' : '#3498db';

            const marker = L.circleMarker(center, {
                radius: 8,
                fillColor: color,
                color: '#fff',
                weight: 1,
                opacity: 0.8,
                fillOpacity: 0.7
            });

            marker.feature = feature;
            marker.bindPopup(() => createPopupContent(props), {
                className: 'custom-popup-wrapper'
            });

            markers.addLayer(marker);
        });

        // Allow UI to update
        await new Promise(resolve => setTimeout(resolve, 0));
    }

    map.addLayer(markers);

    // Add polygon layer for detailed view
    geojsonLayer = L.geoJSON(filteredFeatures, {
        style: feature => ({
            fillColor: feature.properties.clasificacion_barrio === 'Villa' ? '#e74c3c' : '#3498db',
            weight: 1,
            opacity: 0.8,
            color: '#fff',
            fillOpacity: 0.5
        }),
        onEachFeature: (feature, layer) => {
            layer.bindPopup(() => createPopupContent(feature.properties));
            layer.on('click', () => showDetailPanel(feature.properties));
        }
    });

    // Show polygons only at higher zoom levels
    map.on('zoomend', () => {
        if (map.getZoom() >= 14) {
            if (!map.hasLayer(geojsonLayer)) {
                map.removeLayer(markers);
                map.addLayer(geojsonLayer);
            }
        } else {
            if (!map.hasLayer(markers)) {
                map.removeLayer(geojsonLayer);
                map.addLayer(markers);
            }
        }
    });
}

// ===== Get Feature Center =====
function getFeatureCenter(geometry) {
    try {
        if (geometry.type === 'MultiPolygon') {
            const coords = geometry.coordinates[0][0];
            let sumLat = 0, sumLng = 0;
            coords.forEach(coord => {
                sumLng += coord[0];
                sumLat += coord[1];
            });
            return [sumLat / coords.length, sumLng / coords.length];
        } else if (geometry.type === 'Polygon') {
            const coords = geometry.coordinates[0];
            let sumLat = 0, sumLng = 0;
            coords.forEach(coord => {
                sumLng += coord[0];
                sumLat += coord[1];
            });
            return [sumLat / coords.length, sumLng / coords.length];
        }
    } catch (e) {
        return null;
    }
    return null;
}

// ===== Create Popup Content =====
function createPopupContent(props) {
    const badgeClass = props.clasificacion_barrio === 'Villa' ? 'villa' : 'asentamiento';

    return `
        <div class="custom-popup">
            <h3>${props.nombre_barrio || 'Sin nombre'}</h3>
            <p class="location">${props.localidad || ''}, ${props.departamento || ''}, ${props.provincia || ''}</p>
            <span class="badge ${badgeClass}">${props.clasificacion_barrio || 'Sin clasificación'}</span>
            <div class="stats-grid">
                <div class="stat-box">
                    <div class="value">${formatNumber(props.cantidad_familias_aproximada) || '-'}</div>
                    <div class="label">Familias</div>
                </div>
                <div class="stat-box">
                    <div class="value">${formatNumber(props.cantidad_viviendas_aproximadas) || '-'}</div>
                    <div class="label">Viviendas</div>
                </div>
            </div>
            <button class="details-btn" onclick="showDetailPanel(${JSON.stringify(props).replace(/"/g, '&quot;')})">
                Ver Detalles Completos
            </button>
        </div>
    `;
}

// ===== Show Detail Panel =====
function showDetailPanel(props) {
    const badgeClass = props.clasificacion_barrio === 'Villa' ? 'villa' : 'asentamiento';

    detailContent.innerHTML = `
        <div class="detail-header">
            <h2>${props.nombre_barrio || 'Sin nombre'}</h2>
            <p class="location">
                📍 ${props.localidad || ''}, ${props.departamento || ''}, ${props.provincia || ''}
            </p>
            <span class="badge ${badgeClass}">${props.clasificacion_barrio || 'Sin clasificación'}</span>
        </div>
        
        <div class="detail-section">
            <h4>Datos Demográficos</h4>
            <div class="detail-grid">
                <div class="detail-item">
                    <div class="value">${formatNumber(props.cantidad_familias_aproximada) || '-'}</div>
                    <div class="label">Familias</div>
                </div>
                <div class="detail-item">
                    <div class="value">${formatNumber(props.cantidad_viviendas_aproximadas) || '-'}</div>
                    <div class="label">Viviendas</div>
                </div>
                <div class="detail-item">
                    <div class="value">${formatNumber(Math.round(props.superficie_m2 / 10000))} ha</div>
                    <div class="label">Superficie</div>
                </div>
                <div class="detail-item">
                    <div class="value">${props.decada_de_creacion || '-'}</div>
                    <div class="label">Creación</div>
                </div>
            </div>
        </div>
        
        <div class="detail-section">
            <h4>Servicios Básicos</h4>
            <ul class="detail-list">
                <li>
                    <span class="label">⚡ Electricidad</span>
                    <span class="value">${props.energia_electrica || '-'}</span>
                </li>
                <li>
                    <span class="label">💧 Agua</span>
                    <span class="value">${props.agua_corriente || '-'}</span>
                </li>
                <li>
                    <span class="label">🚽 Cloacas</span>
                    <span class="value">${props.efluentes_cloacales || '-'}</span>
                </li>
                <li>
                    <span class="label">🔥 Cocina</span>
                    <span class="value">${props.cocina || '-'}</span>
                </li>
                <li>
                    <span class="label">🌡️ Calefacción</span>
                    <span class="value">${props.calefaccion || '-'}</span>
                </li>
            </ul>
        </div>
        
        <div class="detail-section">
            <h4>Información Legal</h4>
            <ul class="detail-list">
                <li>
                    <span class="label">📄 Título de Propiedad</span>
                    <span class="value">${props.titulo_propiedad === 'SI' ? '✅ Sí' : '❌ No'}</span>
                </li>
                <li>
                    <span class="label">🆔 ID RENABAP</span>
                    <span class="value">${props.id_renabap || '-'}</span>
                </li>
            </ul>
        </div>
    `;

    detailPanel.classList.remove('hidden');
}

// ===== Populate Filters =====
function populateFilters() {
    const provincias = new Set();
    const decadas = new Set();
    const electricidades = new Set();
    const aguas = new Set();

    allFeatures.forEach(f => {
        if (f.properties.provincia) provincias.add(f.properties.provincia);
        if (f.properties.decada_de_creacion) decadas.add(f.properties.decada_de_creacion);
        if (f.properties.energia_electrica) electricidades.add(f.properties.energia_electrica);
        if (f.properties.agua_corriente) aguas.add(f.properties.agua_corriente);
    });

    populateSelect(filterProvincia, Array.from(provincias).sort());
    populateSelect(filterDecada, Array.from(decadas).sort());
    populateSelect(filterElectricidad, Array.from(electricidades).sort());
    populateSelect(filterAgua, Array.from(aguas).sort());
}

function populateSelect(select, options) {
    const firstOption = select.options[0];
    select.innerHTML = '';
    select.appendChild(firstOption);

    options.forEach(opt => {
        const option = document.createElement('option');
        option.value = opt;
        option.textContent = opt;
        select.appendChild(option);
    });
}

// ===== Apply Filters =====
async function applyFilters() {
    const provincia = filterProvincia.value;
    const clasificacion = filterClasificacion.value;
    const decada = filterDecada.value;
    const electricidad = filterElectricidad.value;
    const agua = filterAgua.value;

    filteredFeatures = allFeatures.filter(f => {
        const p = f.properties;
        if (provincia && p.provincia !== provincia) return false;
        if (clasificacion && p.clasificacion_barrio !== clasificacion) return false;
        if (decada && p.decada_de_creacion !== decada) return false;
        if (electricidad && p.energia_electrica !== electricidad) return false;
        if (agua && p.agua_corriente !== agua) return false;
        return true;
    });

    await processFeatures();
    updateStats();

    // Fit bounds to filtered features if any
    if (filteredFeatures.length > 0) {
        const bounds = L.latLngBounds();
        filteredFeatures.forEach(f => {
            const center = getFeatureCenter(f.geometry);
            if (center) bounds.extend(center);
        });
        map.fitBounds(bounds, { padding: [50, 50] });
    }
}

function clearFilters() {
    filterProvincia.value = '';
    filterClasificacion.value = '';
    filterDecada.value = '';
    filterElectricidad.value = '';
    filterAgua.value = '';

    filteredFeatures = [...allFeatures];
    processFeatures();
    updateStats();
    map.setView([-38.416097, -63.616672], 5);
}

// ===== Update Statistics =====
function updateStats() {
    // Total stats
    let totalFam = 0, totalViv = 0;
    allFeatures.forEach(f => {
        totalFam += f.properties.cantidad_familias_aproximada || 0;
        totalViv += f.properties.cantidad_viviendas_aproximadas || 0;
    });

    totalBarrios.textContent = formatNumber(allFeatures.length);
    totalFamilias.textContent = formatNumber(totalFam);
    totalViviendas.textContent = formatNumber(totalViv);

    // Filtered stats
    let filtFam = 0, filtViv = 0, filtSup = 0;
    filteredFeatures.forEach(f => {
        filtFam += f.properties.cantidad_familias_aproximada || 0;
        filtViv += f.properties.cantidad_viviendas_aproximadas || 0;
        filtSup += f.properties.superficie_m2 || 0;
    });

    filteredCount.textContent = formatNumber(filteredFeatures.length);
    filteredFamilias.textContent = formatNumber(filtFam);
    filteredViviendas.textContent = formatNumber(filtViv);
    filteredSuperficie.textContent = `${formatNumber(Math.round(filtSup / 10000))} ha`;
}

// ===== Search =====
function handleSearch(query) {
    if (query.length < 2) {
        searchResults.innerHTML = '';
        return;
    }

    const results = allFeatures
        .filter(f => {
            const name = f.properties.nombre_barrio?.toLowerCase() || '';
            return name.includes(query.toLowerCase());
        })
        .slice(0, 10);

    searchResults.innerHTML = results.map(f => {
        const p = f.properties;
        return `
            <div class="search-result-item" data-id="${p.id_renabap}">
                <div class="name">${p.nombre_barrio}</div>
                <div class="location">${p.localidad}, ${p.provincia}</div>
            </div>
        `;
    }).join('');

    // Add click handlers
    searchResults.querySelectorAll('.search-result-item').forEach(item => {
        item.addEventListener('click', () => {
            const id = parseInt(item.dataset.id);
            const feature = allFeatures.find(f => f.properties.id_renabap === id);
            if (feature) {
                const center = getFeatureCenter(feature.geometry);
                if (center) {
                    map.setView(center, 16);
                    showDetailPanel(feature.properties);
                    searchResults.innerHTML = '';
                    searchInput.value = '';
                }
            }
        });
    });
}

// ===== Charts =====
function showCharts() {
    chartsModal.classList.remove('hidden');
    renderCharts();
}

function renderCharts() {
    // Provinces chart
    const provinciasCounts = {};
    filteredFeatures.forEach(f => {
        const prov = f.properties.provincia || 'Sin datos';
        provinciasCounts[prov] = (provinciasCounts[prov] || 0) + 1;
    });

    // Sort and get top 10
    const sortedProvincias = Object.entries(provinciasCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10);

    const ctxProv = document.getElementById('chart-provincias');
    if (window.chartProvincias) window.chartProvincias.destroy();
    window.chartProvincias = new Chart(ctxProv, {
        type: 'bar',
        data: {
            labels: sortedProvincias.map(p => p[0].substring(0, 15)),
            datasets: [{
                data: sortedProvincias.map(p => p[1]),
                backgroundColor: 'rgba(99, 102, 241, 0.7)',
                borderColor: 'rgba(99, 102, 241, 1)',
                borderWidth: 1
            }]
        },
        options: {
            responsive: true,
            plugins: { legend: { display: false } },
            scales: {
                y: { ticks: { color: '#94a3b8' }, grid: { color: 'rgba(148, 163, 184, 0.1)' } },
                x: { ticks: { color: '#94a3b8' }, grid: { display: false } }
            }
        }
    });

    // Classification chart
    const villaCount = filteredFeatures.filter(f => f.properties.clasificacion_barrio === 'Villa').length;
    const asentamientoCount = filteredFeatures.filter(f => f.properties.clasificacion_barrio === 'Asentamiento').length;

    const ctxClasif = document.getElementById('chart-clasificacion');
    if (window.chartClasif) window.chartClasif.destroy();
    window.chartClasif = new Chart(ctxClasif, {
        type: 'doughnut',
        data: {
            labels: ['Villa', 'Asentamiento'],
            datasets: [{
                data: [villaCount, asentamientoCount],
                backgroundColor: ['rgba(231, 76, 60, 0.8)', 'rgba(52, 152, 219, 0.8)'],
                borderColor: ['#e74c3c', '#3498db'],
                borderWidth: 2
            }]
        },
        options: {
            responsive: true,
            plugins: {
                legend: { position: 'bottom', labels: { color: '#94a3b8' } }
            }
        }
    });

    // Decades chart
    const decadasCounts = {};
    filteredFeatures.forEach(f => {
        const dec = f.properties.decada_de_creacion || 'Sin datos';
        decadasCounts[dec] = (decadasCounts[dec] || 0) + 1;
    });

    const sortedDecadas = Object.entries(decadasCounts).sort((a, b) => {
        const order = ['Década 1960', 'Década 1970', 'Década 1980', 'Década 1990', 'Década 2000', 'Década 2010', 'Sin datos'];
        return order.indexOf(a[0]) - order.indexOf(b[0]);
    });

    const ctxDecadas = document.getElementById('chart-decadas');
    if (window.chartDecadas) window.chartDecadas.destroy();
    window.chartDecadas = new Chart(ctxDecadas, {
        type: 'bar',
        data: {
            labels: sortedDecadas.map(d => d[0].replace('Década ', '')),
            datasets: [{
                data: sortedDecadas.map(d => d[1]),
                backgroundColor: 'rgba(16, 185, 129, 0.7)',
                borderColor: 'rgba(16, 185, 129, 1)',
                borderWidth: 1
            }]
        },
        options: {
            responsive: true,
            plugins: { legend: { display: false } },
            scales: {
                y: { ticks: { color: '#94a3b8' }, grid: { color: 'rgba(148, 163, 184, 0.1)' } },
                x: { ticks: { color: '#94a3b8' }, grid: { display: false } }
            }
        }
    });

    // Services chart (irregular vs formal connections)
    let irregular = 0, formal = 0;
    filteredFeatures.forEach(f => {
        const elec = f.properties.energia_electrica || '';
        if (elec.includes('irregular')) irregular++;
        else if (elec.includes('formal') || elec.includes('regular')) formal++;
    });

    const ctxServicios = document.getElementById('chart-servicios');
    if (window.chartServicios) window.chartServicios.destroy();
    window.chartServicios = new Chart(ctxServicios, {
        type: 'pie',
        data: {
            labels: ['Conexión Irregular', 'Conexión Formal', 'Otros/Sin datos'],
            datasets: [{
                data: [irregular, formal, filteredFeatures.length - irregular - formal],
                backgroundColor: [
                    'rgba(239, 68, 68, 0.8)',
                    'rgba(16, 185, 129, 0.8)',
                    'rgba(100, 116, 139, 0.8)'
                ],
                borderColor: ['#ef4444', '#10b981', '#64748b'],
                borderWidth: 2
            }]
        },
        options: {
            responsive: true,
            plugins: {
                legend: { position: 'bottom', labels: { color: '#94a3b8' } }
            }
        }
    });
}

// ===== Utility Functions =====
function formatNumber(num) {
    if (num === null || num === undefined) return '-';
    return num.toLocaleString('es-AR');
}

// ===== Event Listeners =====
function setupEventListeners() {
    // Toggle sidebar
    toggleBtn.addEventListener('click', () => {
        sidebar.classList.toggle('visible');
        sidebar.classList.toggle('hidden');
    });

    // Search
    searchInput.addEventListener('input', (e) => handleSearch(e.target.value));

    // Filters
    applyFiltersBtn.addEventListener('click', applyFilters);
    clearFiltersBtn.addEventListener('click', clearFilters);

    // Detail panel
    closeDetailBtn.addEventListener('click', () => {
        detailPanel.classList.add('hidden');
    });

    // Charts modal
    showChartsBtn.addEventListener('click', showCharts);
    closeModalBtn.addEventListener('click', () => {
        chartsModal.classList.add('hidden');
    });
    chartsModal.addEventListener('click', (e) => {
        if (e.target === chartsModal) chartsModal.classList.add('hidden');
    });

    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            detailPanel.classList.add('hidden');
            chartsModal.classList.add('hidden');
        }
    });
}

// ===== Initialize App =====
document.addEventListener('DOMContentLoaded', () => {
    initMap();
    setupEventListeners();
    loadData();
});
