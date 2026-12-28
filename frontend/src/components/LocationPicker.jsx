
import { useState, useEffect, useRef, useCallback } from "react";
import {
    MapContainer,
    TileLayer,
    Marker,
    useMap,
    useMapEvents,
    Polyline,
} from "react-leaflet";

import L from "leaflet";
import "leaflet/dist/leaflet.css";
import socket, { connectSocket } from "../api/socket";

// ==========================================
// LEAFLET MARKER ICONS
// ==========================================

delete L.Icon.Default.prototype._getIconUrl;

L.Icon.Default.mergeOptions({
    iconRetinaUrl:
        "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
    iconUrl:
        "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
    shadowUrl:
        "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
});

const ambulanceIcon = new L.Icon({
    iconUrl: "https://cdn-icons-png.flaticon.com/512/2967/2967350.png",
    iconSize: [42, 42],
    iconAnchor: [21, 21],
});

// ==========================================
// HELPERS
// ==========================================

const DEFAULT_POSITION = [27.1767, 78.0081];

const isValidCoordinates = (lat, lng) =>
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180;

const getDriverCoordinates = (data) => {
    if (!data) return null;

    let lat;
    let lng;

    if (
        data.latitude !== undefined &&
        data.longitude !== undefined
    ) {
        lat = Number(data.latitude);
        lng = Number(data.longitude);
    } else {
        const coordinates =
            data.coordinates ||
            data.location?.coordinates;

        if (
            Array.isArray(coordinates) &&
            coordinates.length >= 2
        ) {
            // GeoJSON coordinates are [longitude, latitude].
            lng = Number(coordinates[0]);
            lat = Number(coordinates[1]);
        }
    }

    if (!isValidCoordinates(lat, lng)) {
        return null;
    }

    return [lat, lng];
};

// ==========================================
// MAP CONTROLLER
// ==========================================

function MapController({ position, ambulancePosition, tracking }) {
    const map = useMap();

    useEffect(() => {
        const target =
            tracking && ambulancePosition
                ? ambulancePosition
                : position;

        if (target) {
            map.flyTo(target, 14, {
                duration: 0.8,
            });
        }
    }, [position, ambulancePosition, tracking, map]);

    return null;
}

// ==========================================
// MAP CLICK HANDLER
// ==========================================

function LocationMarker({ position, onSelect, tracking }) {
    useMapEvents({
        click(event) {
            if (tracking) return;

            const { lat, lng } = event.latlng;
            onSelect(lat, lng);
        },
    });

    return (
        <Marker
            position={position}
            draggable={!tracking}
            eventHandlers={{
                dragend(event) {
                    if (tracking) return;

                    const marker = event.target;
                    const { lat, lng } = marker.getLatLng();

                    onSelect(lat, lng);
                },
            }}
        />
    );
}

// ==========================================
// LOCATION PICKER
// ==========================================

const LocationPicker = ({
    onSelect,
    tracking = false,
    eta = null,
    driverId = null,
    initialPosition = null,
}) => {
    const [position, setPosition] = useState(() => {
        if (
            Array.isArray(initialPosition) &&
            initialPosition.length === 2
        ) {
            const lat = Number(initialPosition[0]);
            const lng = Number(initialPosition[1]);

            if (isValidCoordinates(lat, lng)) {
                return [lat, lng];
            }
        }

        return DEFAULT_POSITION;
    });

    const [ambulancePos, setAmbulancePos] = useState(null);

    const [routeCoords, setRouteCoords] = useState([]);
    const [distance, setDistance] = useState(null);
    const [duration, setDuration] = useState(null);

    const [search, setSearch] = useState("");
    const [searchResults, setSearchResults] = useState([]);
    const [searching, setSearching] = useState(false);
    const [loadingLocation, setLoadingLocation] = useState(false);
    const [error, setError] = useState("");

    const searchTimeout = useRef(null);
    const routeTimeout = useRef(null);
    const searchController = useRef(null);

    // ======================================
    // UPDATE INITIAL LOCATION
    // ======================================

    useEffect(() => {
        if (
            Array.isArray(initialPosition) &&
            initialPosition.length === 2
        ) {
            const lat = Number(initialPosition[0]);
            const lng = Number(initialPosition[1]);

            if (isValidCoordinates(lat, lng)) {
                setPosition([lat, lng]);
            }
        }
    }, [initialPosition]);

    // ======================================
    // SELECT LOCATION
    // ======================================

    const selectLocation = useCallback(
        (lat, lng) => {
            if (tracking) return;

            lat = Number(lat);
            lng = Number(lng);

            if (!isValidCoordinates(lat, lng)) {
                setError("Please select a valid location.");
                return;
            }

            const newPosition = [lat, lng];

            setPosition(newPosition);
            setRouteCoords([]);
            setDistance(null);
            setDuration(null);
            setError("");

            onSelect?.(lat, lng);
        },
        [onSelect, tracking]
    );

    // ======================================
    // SEARCH LOCATION
    // ======================================

    const searchPlace = (value) => {
        setSearch(value);
        setError("");
        setSearchResults([]);

        clearTimeout(searchTimeout.current);

        if (searchController.current) {
            searchController.current.abort();
            searchController.current = null;
        }

        if (value.trim().length < 3) {
            setSearching(false);
            return;
        }

        searchTimeout.current = setTimeout(async () => {
            const controller = new AbortController();
            searchController.current = controller;

            try {
                setSearching(true);

                const response = await fetch(
                    `https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(value)}`,
                    {
                        signal: controller.signal,
                    }
                );

                if (!response.ok) {
                    throw new Error("Location search failed.");
                }

                const results = await response.json();

                setSearchResults(results);
            } catch (err) {
                if (err.name !== "AbortError") {
                    setError(
                        err.message || "Unable to search location."
                    );

                    setSearchResults([]);
                }
            } finally {
                if (!controller.signal.aborted) {
                    setSearching(false);
                }
            }
        }, 800);
    };

    const chooseSearchResult = (result) => {
        const lat = Number(result.lat);
        const lng = Number(result.lon);

        if (!isValidCoordinates(lat, lng)) {
            setError("Invalid location coordinates.");
            return;
        }

        selectLocation(lat, lng);

        setSearch(result.display_name);
        setSearchResults([]);
    };

    // ======================================
    // GET CURRENT LOCATION
    // ======================================

    const handleCurrentLocation = () => {
        if (!navigator.geolocation) {
            setError(
                "Geolocation is not supported by your browser."
            );
            return;
        }

        setLoadingLocation(true);
        setError("");

        navigator.geolocation.getCurrentPosition(
            (result) => {
                const lat = result.coords.latitude;
                const lng = result.coords.longitude;

                selectLocation(lat, lng);

                setSearch("Current GPS location");
                setLoadingLocation(false);
            },
            (geoError) => {
                const messages = {
                    1: "Location permission denied. Please allow location access.",
                    2: "Your current location is unavailable.",
                    3: "Location request timed out. Please try again.",
                };

                setError(
                    messages[geoError.code] ||
                    "Unable to access your location."
                );

                setLoadingLocation(false);
            },
            {
                enableHighAccuracy: true,
                timeout: 15000,
                maximumAge: 10000,
            }
        );
    };

    // ======================================
    // LIVE AMBULANCE LOCATION
    // ======================================

    useEffect(() => {
        if (!tracking) {
            setAmbulancePos(null);
            setRouteCoords([]);
            setDistance(null);
            setDuration(null);
            return;
        }

        const handleLocationUpdate = (data) => {
            if (!data) return;

            // Ignore updates from another driver when an ID is supplied.
            const incomingDriverId =
                data.driverId?._id ||
                data.driverId ||
                data.driver?._id ||
                null;

            if (
                driverId &&
                incomingDriverId &&
                String(incomingDriverId) !== String(driverId)
            ) {
                return;
            }

            const coordinates = getDriverCoordinates(data);

            if (!coordinates) return;

            setAmbulancePos(coordinates);
        };

        socket.on("location_update", handleLocationUpdate);

        if (!socket.connected) {
            connectSocket();
        }

        return () => {
            socket.off("location_update", handleLocationUpdate);
        };
    }, [tracking, driverId]);

    // ======================================
    // FETCH ROAD ROUTE
    // ======================================

    useEffect(() => {
        if (!tracking || !ambulancePos || !position) {
            setRouteCoords([]);
            setDistance(null);
            setDuration(null);
            return;
        }

        let cancelled = false;
        const controller = new AbortController();

        clearTimeout(routeTimeout.current);

        // Avoid requesting a new road route for every GPS update.
        routeTimeout.current = setTimeout(async () => {
            try {
                const [fromLat, fromLng] = ambulancePos;
                const [toLat, toLng] = position;

                const url =
                    `https://router.project-osrm.org/route/v1/driving/` +
                    `${fromLng},${fromLat};${toLng},${toLat}` +
                    `?overview=full&geometries=geojson`;

                const response = await fetch(url, {
                    signal: controller.signal,
                });

                if (!response.ok) {
                    throw new Error("Route service unavailable.");
                }

                const data = await response.json();

                if (!data.routes?.length) {
                    throw new Error("No road route found.");
                }

                if (cancelled) return;

                const route = data.routes[0];

                setRouteCoords(
                    route.geometry.coordinates.map(([lng, lat]) => [
                        lat,
                        lng,
                    ])
                );

                setDistance(
                    (route.distance / 1000).toFixed(2)
                );

                setDuration(
                    (route.duration / 60).toFixed(1)
                );
            } catch (err) {
                if (
                    !cancelled &&
                    err.name !== "AbortError"
                ) {
                    console.error("Route error:", err);
                }
            }
        }, 1500);

        return () => {
            cancelled = true;

            clearTimeout(routeTimeout.current);
            controller.abort();
        };
    }, [tracking, ambulancePos, position]);

    // ======================================
    // CLEANUP
    // ======================================

    useEffect(() => {
        return () => {
            clearTimeout(searchTimeout.current);
            clearTimeout(routeTimeout.current);

            if (searchController.current) {
                searchController.current.abort();
            }
        };
    }, []);

    // ======================================
    // USER INTERFACE
    // ======================================

    return (
        <div className="relative space-y-3">

            {/* LOCATION SEARCH */}

            {!tracking && (
                <div className="relative">
                    <input
                        type="text"
                        value={search}
                        onChange={(event) =>
                            searchPlace(event.target.value)
                        }
                        placeholder="Search your emergency location..."
                        className="w-full rounded-lg border border-gray-300 p-3 text-black outline-none focus:border-blue-500"
                    />

                    {searching && (
                        <p className="mt-1 text-sm text-gray-500">
                            Searching locations...
                        </p>
                    )}

                    {searchResults.length > 0 && (
                        <div className="absolute z-[1000] mt-1 max-h-60 w-full overflow-y-auto rounded-lg border bg-white shadow-lg">
                            {searchResults.map((result) => (
                                <button
                                    key={result.place_id}
                                    type="button"
                                    onClick={() =>
                                        chooseSearchResult(result)
                                    }
                                    className="block w-full border-b p-3 text-left text-sm text-gray-800 hover:bg-gray-100"
                                >
                                    {result.display_name}
                                </button>
                            ))}
                        </div>
                    )}
                </div>
            )}

            {/* CURRENT LOCATION BUTTON */}

            {!tracking && (
                <button
                    type="button"
                    onClick={handleCurrentLocation}
                    disabled={loadingLocation}
                    className="rounded-lg bg-blue-600 px-4 py-2 text-white hover:bg-blue-700 disabled:opacity-60"
                >
                    {loadingLocation
                        ? "Getting location..."
                        : "📍 Use My Current Location"}
                </button>
            )}

            {/* TRACKING STATUS */}

            {tracking && (
                <div className="rounded-lg bg-green-100 p-3 text-sm text-green-800">
                    🚑 Live ambulance tracking is active when driver GPS
                    updates are received.
                </div>
            )}

            {/* ERROR */}

            {error && (
                <p className="text-sm text-red-600">
                    {error}
                </p>
            )}

            {/* ETA INFORMATION */}

            {(eta || duration) && (
                <div className="rounded-lg bg-gray-900 p-3 text-white">
                    <p className="font-semibold">
                        🚑 Ambulance Estimated Arrival
                    </p>

                    <p className="text-xl font-bold">
                        {eta || `${duration} mins`}
                    </p>

                    {distance && (
                        <p className="text-sm text-gray-300">
                            Distance: {distance} km
                        </p>
                    )}
                </div>
            )}

            {/* MAP */}

            <div className="overflow-hidden rounded-xl border">
                <MapContainer
                    center={position}
                    zoom={13}
                    scrollWheelZoom
                    style={{
                        height: "400px",
                        width: "100%",
                    }}
                >
                    <TileLayer
                        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
                        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                    />

                    <MapController
                        position={position}
                        ambulancePosition={ambulancePos}
                        tracking={tracking}
                    />

                    {/* USER EMERGENCY LOCATION */}

                    <LocationMarker
                        position={position}
                        onSelect={selectLocation}
                        tracking={tracking}
                    />

                    {/* AMBULANCE LOCATION */}

                    {ambulancePos && (
                        <Marker
                            position={ambulancePos}
                            icon={ambulanceIcon}
                        />
                    )}

                    {/* ROAD ROUTE */}

                    {routeCoords.length > 0 && (
                        <Polyline
                            positions={routeCoords}
                            pathOptions={{
                                color: "#2563eb",
                                weight: 5,
                                opacity: 0.8,
                            }}
                        />
                    )}
                </MapContainer>
            </div>

            {/* MAP INFORMATION */}

            <p className="text-xs text-gray-500">
                {tracking
                    ? "The ambulance marker displays the latest driver GPS location. Road route and distance depend on the routing service."
                    : "Select a location by searching, clicking the map, dragging the marker, or using your current GPS location."}
            </p>

        </div>
    );
};

export default LocationPicker;
