import * as Location from 'expo-location';

const OSRM_URL_FOOT = 'http://router.project-osrm.org/route/v1/foot';
const OSRM_URL_DRIVING = 'http://router.project-osrm.org/route/v1/driving';

/**
 * Calculates straight line distance in meters between two GPS coordinates using the Haversine formula.
 */
export const calculateDistance = (lat1, lon1, lat2, lon2) => {
    const R = 6371e3; // Earth radius in meters
    const toRadians = (deg) => deg * (Math.PI / 180);
    const φ1 = toRadians(lat1);
    const φ2 = toRadians(lat2);
    const Δφ = toRadians(lat2 - lat1);
    const Δλ = toRadians(lon2 - lon1);

    const a = Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
        Math.cos(φ1) * Math.cos(φ2) *
        Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

    return R * c; // Distance in meters
};

/**
 * Clean text commands by stripping raw HTML tags emitted by navigation engines.
 */
const stripHtml = (html) => {
    if (!html) return '';
    return html.replace(/<[^>]*>?/gm, '');
};

/**
 * Replaces ugly names with friendly names (e.g., Target Destination -> Arrive at Destination)
 */
const friendlyPhrase = (instruction) => {
    let text = stripHtml(instruction);
    if (text.toLowerCase().includes('arrive at destination')) {
        return "You have almost arrived at your destination.";
    }
    return text;
};

const fetchWithTimeout = async (resource, options = {}) => {
    const { timeout = 10000 } = options;
    const controller = new AbortController();
    const id = setTimeout(() => controller.abort(), timeout);
    try {
        const response = await fetch(resource, { ...options, signal: controller.signal });
        clearTimeout(id);
        return response;
    } catch (e) {
        clearTimeout(id);
        throw e;
    }
};

const CITY_CACHE = {
    name: '',
    lat: 0,
    lon: 0,
    timestamp: 0
};

/**
 * Reverse geocodes coordinates to get a city or area name using Nominatim.
 * Includes a 5-minute cache to save battery and time.
 */
export const reverseGeocode = async (coords) => {
    try {
        const now = Date.now();
        // Cache Check: If within 500m of last cache and under 5 mins old
        if (CITY_CACHE.name && (now - CITY_CACHE.timestamp < 300000)) {
            const dist = calculateDistance(coords.latitude, coords.longitude, CITY_CACHE.lat, CITY_CACHE.lon);
            if (dist < 500) {
                console.log(`[Geocoder] Using cached city: ${CITY_CACHE.name}`);
                return CITY_CACHE.name;
            }
        }

        const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${coords.latitude}&lon=${coords.longitude}&zoom=10`;
        const res = await fetchWithTimeout(url, { headers: { 'User-Agent': 'BlindGuard-App/1.0' } });
        const data = await res.json();
        const address = data.address || {};
        const cityName = address.city || address.town || address.village || address.suburb || address.county || '';

        // Update Cache
        CITY_CACHE.name = cityName;
        CITY_CACHE.lat = coords.latitude;
        CITY_CACHE.lon = coords.longitude;
        CITY_CACHE.timestamp = now;

        return cityName;
    } catch (e) {
        console.error("Reverse geocoding failed:", e);
        return CITY_CACHE.name; // Fallback to last known cache
    }
};

/**
 * Uses a multi-tier search strategy to resolve a location string.
 * Tiers: Enriched Local -> Pure Local -> Regional -> Global
 */
export const geocodeAddress = async (destinationString, currentCoords = null) => {
    try {
        let results = [];
        let cityName = '';

        // Tier 0: Category Awareness (Smart Aliases)
        const categoryMap = {
            'atm': 'atm,bank,cash_machine',
            'pharmacy': 'pharmacy,chemist,medical,chemi',
            'hospital': 'hospital,clinic,medical',
            'bus stop': 'bus_stop,bus_station,transit_stop'
        };
        const searchAlias = categoryMap[destinationString.toLowerCase()];

        if (currentCoords) {
            cityName = await reverseGeocode(currentCoords);
        }

        const runSearch = async (q, radiusDeg, bounded) => {
            let url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=json&limit=15`;
            if (radiusDeg && currentCoords) {
                const lat = currentCoords.latitude;
                const lon = currentCoords.longitude;
                const left = lon - radiusDeg;
                const right = lon + radiusDeg;
                const top = lat + radiusDeg;
                const bottom = lat - radiusDeg;
                url += `&viewbox=${left},${top},${right},${bottom}`;
                if (bounded) url += `&bounded=1`;
            }
            try {
                const res = await fetchWithTimeout(url, { headers: { 'User-Agent': 'BlindGuard-App/1.0' } });
                return await res.json();
            } catch (e) {
                return [];
            }
        };

        // SMART CONCENTRIC TIERS: Discovery Logic
        const query = destinationString.trim();
        const primaryAlias = searchAlias ? searchAlias.split(',')[0] : null;

        // Tier 1: Hyper-Local (5km Radius) - Very High Priority
        console.log(`[Tier 1] Hyper-Local Search (5km): ${query}`);
        results = await runSearch(query, 0.05, true);
        if (results.length === 0 && primaryAlias) {
            results = await runSearch(primaryAlias, 0.05, true);
        }

        // Tier 2: Town-Level (15km Radius)
        if (results.length === 0) {
            console.log(`[Tier 2] Town Search (15km): ${query}`);
            results = await runSearch(query, 0.15, true);
            if (results.length === 0 && primaryAlias) {
                results = await runSearch(primaryAlias, 0.15, true);
            }
        }

        // Tier 3: Regional Bounded (40km Radius)
        if (results.length === 0) {
            console.log(`[Tier 3] Regional Bounded (40km): ${query}`);
            results = await runSearch(query, 0.4, true);
        }

        // Tier 4: Regional Unbounded (Using City Context)
        if (results.length === 0 && cityName) {
            const enriched = `${query} near ${cityName}`;
            console.log(`[Tier 4] Regional Enriched: ${enriched}`);
            results = await runSearch(enriched, null, false);
        }

        // Tier 5: Global Fallback (Last Resort)
        if (results.length === 0) {
            console.log(`[Tier 5] Global Fallback: ${query}`);
            results = await runSearch(query, null, false);
        }

        if (!results || results.length === 0) return [];

        // Map results and calculate distances
        let processedResults = results.map(place => {
            const placeLat = parseFloat(place.lat);
            const placeLon = parseFloat(place.lon);
            let distance = null;

            if (currentCoords) {
                distance = calculateDistance(currentCoords.latitude, currentCoords.longitude, placeLat, placeLon);
            }

            return {
                latitude: placeLat,
                longitude: placeLon,
                name: place.display_name,
                distance: distance,
                type: place.type,
                importance: place.importance || 0
            };
        });

        // SMART RANKING & HARD FILTERING:
        // Discard ANY result > 100km away. This kills 12,000km "ghost" results.
        if (currentCoords) {
            const initialCount = processedResults.length;
            processedResults = processedResults.filter(r => (r.distance !== null && r.distance < 100000));

            if (initialCount > 0 && processedResults.length === 0) {
                console.log(`[Safety] Blocked ${initialCount} results that were too far away (>100km).`);
            }

            // Sort logic: strictly distance for anything under 15km
            processedResults.sort((a, b) => {
                const distA = a.distance || Infinity;
                const distB = b.distance || Infinity;

                if (distA < 15000 || distB < 15000) return distA - distB;
                return (distA / 1000 - a.importance * 10) - (distB / 1000 - b.importance * 10);
            });
        }

        return processedResults;
    } catch (error) {
        console.error("Geocoding failed:", error);
        return [];
    }
};


/**
 * Specifically search for nearby Amenities (Hospital, ATM, etc.) using OSM tags
 */
export const searchNearbyPOIs = async (category, currentCoords) => {
    if (!currentCoords) return [];

    // We can use the same search API but append certain keywords or use specific OSM tags
    // For simplicity, we just leverage the improved geocodeAddress with specific category terms
    return await geocodeAddress(category, currentCoords);
};

/**
 * Fetches the route from OSRM from Origin -> Destination GPS
 * profile can be 'foot' (Blind User) or 'driving' (Guardian Rescue)
 */
export const fetchRouteProfile = async (origin, destination, profile = 'foot') => {
    const startObj = `${origin.longitude},${origin.latitude}`;
    const endObj = `${destination.longitude},${destination.latitude}`;

    const baseUrl = profile === 'driving' ? OSRM_URL_DRIVING : OSRM_URL_FOOT;

    // OSRM requires lon,lat format. We request steps for turn-by-turn text.
    const url = `${baseUrl}/${startObj};${endObj}?overview=full&geometries=geojson&steps=true`;

    try {
        const response = await fetch(url);
        const data = await response.json();

        if (data.code !== 'Ok' || !data.routes || data.routes.length === 0) {
            throw new Error(`Routing engine returned: ${data.code}`);
        }

        const route = data.routes[0];
        const legs = route.legs[0];

        // Parse the OSRM Steps into a generic format we can track
        let instructions = [];
        if (legs && legs.steps) {
            instructions = legs.steps.map(step => {
                // Determine direction based on modifier
                let turnText = step.maneuver.modifier
                    ? `Turn ${step.maneuver.modifier.replace('-', ' ')} on ${step.name ? step.name : 'the street'}.`
                    : `Continue straight on ${step.name ? step.name : 'the street'}.`;

                if (step.maneuver.type === 'arrive') {
                    turnText = 'You have arrived at your destination.';
                }
                if (step.maneuver.type === 'depart') {
                    turnText = `Starting route, ${turnText.toLowerCase()}`;
                }

                return {
                    distance: step.distance, // distance covering this step
                    duration: step.duration,
                    instruction: friendlyPhrase(turnText),
                    coord: {
                        longitude: step.maneuver.location[0],
                        latitude: step.maneuver.location[1]
                    }
                };
            });
        }

        // Parse the raw array geometry into MapView Polyline objects
        let mapPolyline = [];
        if (route.geometry && route.geometry.coordinates) {
            mapPolyline = route.geometry.coordinates.map(coord => ({
                latitude: coord[1],
                longitude: coord[0]
            }));
        }

        return {
            distance: route.distance, // Total distance in meters
            duration: route.duration, // Total seconds
            polyline: mapPolyline, // Specifically mapped for React Native Maps <Polyline>
            steps: instructions
        };

    } catch (error) {
        console.error('Route API error:', error);
        throw error;
    }
};
