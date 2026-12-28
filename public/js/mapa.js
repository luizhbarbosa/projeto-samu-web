export const mapa = L.map('mapa', { preferCanvas: true }).setView([-14, -52], 4);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap', maxZoom: 19 }).addTo(mapa);
