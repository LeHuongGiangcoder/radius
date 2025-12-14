import React, { useState, useEffect, useRef } from 'react';
import { Search, MapPin, Loader2, AlertCircle, Coffee, Utensils, Hotel, ShoppingBag, Landmark } from 'lucide-react';

// --- Constants & Config ---
const MAPBOX_TOKEN = "pk.eyJ1IjoiaHVvbmdnaWFuZ2NvZGVyIiwiYSI6ImNtajA1Njg2NDA1dmczZ3M5cml2YjJ5d2sifQ.Fj6Y2dw-IhcR1aDf_gfZDg";

// Helper to load scripts dynamically with error handling
const loadScript = (src) => {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) {
      resolve();
      return;
    }
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = resolve;
    script.onerror = () => reject(new Error(`Failed to load script: ${src}`));
    document.body.appendChild(script);
  });
};

// Helper to load CSS dynamically
const loadStyle = (href) => {
  if (document.querySelector(`link[href="${href}"]`)) return;
  const link = document.createElement('link');
  link.href = href;
  link.rel = 'stylesheet';
  document.head.appendChild(link);
};

// --- Native Math Helpers ---

const deg2rad = (deg) => deg * (Math.PI / 180);

const getDistanceFromLatLonInMeters = (lat1, lon1, lat2, lon2) => {
  const R = 6371e3; // Radius of the earth in meters
  const dLat = deg2rad(lat2 - lat1);
  const dLon = deg2rad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(deg2rad(lat1)) * Math.cos(deg2rad(lat2)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const d = R * c; // Distance in meters
  return d;
};

// New: Calculate Bounding Box to constrain API search
const getBoundingBox = (lat, lon, radiusInMeters) => {
  // Earth's radius in meters
  const R = 6378137;
  
  // Coordinate offsets in radians
  const dLat = radiusInMeters / R;
  const dLon = radiusInMeters / (R * Math.cos(Math.PI * lat / 180));

  // Offset in degrees
  const latOffset = dLat * 180 / Math.PI;
  const lonOffset = dLon * 180 / Math.PI;

  const minLat = lat - latOffset;
  const maxLat = lat + latOffset;
  const minLon = lon - lonOffset;
  const maxLon = lon + lonOffset;

  // Mapbox expects: minLon, minLat, maxLon, maxLat
  return `${minLon},${minLat},${maxLon},${maxLat}`;
};

// --- Error Boundary Component ---
class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  componentDidCatch(error, errorInfo) {
    console.error("ErrorBoundary caught an error", error, errorInfo);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="flex items-center justify-center h-screen bg-red-50 text-red-600 p-8 flex-col text-center">
          <AlertCircle size={48} className="mb-4" />
          <h1 className="text-xl font-bold mb-2">Something went wrong.</h1>
          <p className="text-sm opacity-80">{this.state.error?.toString()}</p>
          <button 
            onClick={() => window.location.reload()} 
            className="mt-6 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700"
          >
            Reload Page
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

// --- Component: AddressAutocomplete ---
const AddressAutocomplete = ({ value, onChange, onSelect, placeholder, inputClassName, icon: Icon, iconClassName, iconSize }) => {
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  
  const wrapperRef = useRef(null);
  const cache = useRef({}); 
  const abortControllerRef = useRef(null); 

  useEffect(() => {
    setActiveIndex(-1); 

    const timer = setTimeout(async () => {
      const trimmedValue = value?.trim();

      if (!trimmedValue || trimmedValue.length < 3) {
        setSuggestions([]);
        return;
      }

      if (cache.current[trimmedValue]) {
        setSuggestions(cache.current[trimmedValue]);
        setShowSuggestions(true);
        return;
      }

      setIsLoading(true);

      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      abortControllerRef.current = new AbortController();

      try {
        const res = await fetch(
            `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(trimmedValue)}.json?access_token=${MAPBOX_TOKEN}&autocomplete=true&limit=5&types=address,poi`, 
            { signal: abortControllerRef.current.signal }
        );
        
        if (!res.ok) throw new Error('Network error');

        const data = await res.json();
        const results = data.features || [];
        
        cache.current[trimmedValue] = results;
        
        setSuggestions(results);
        setShowSuggestions(true);
      } catch (e) {
        if (e.name !== 'AbortError') {
            console.error("Autocomplete fetch error:", e);
            setSuggestions([]);
        }
      } finally {
        if (abortControllerRef.current && !abortControllerRef.current.signal.aborted) {
            setIsLoading(false);
        }
      }
    }, 300);

    return () => {
        clearTimeout(timer);
        if (abortControllerRef.current) {
            abortControllerRef.current.abort();
        }
    };
  }, [value]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleSelect = (suggestion) => {
    onChange(suggestion.place_name);
    setShowSuggestions(false);
    if (onSelect) onSelect(suggestion);
  };

  const handleKeyDown = (e) => {
    if (!showSuggestions || suggestions.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex(prev => (prev < suggestions.length - 1 ? prev + 1 : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex(prev => (prev > 0 ? prev - 1 : suggestions.length - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (activeIndex >= 0 && suggestions[activeIndex]) {
        handleSelect(suggestions[activeIndex]);
      }
    } else if (e.key === 'Escape') {
      setShowSuggestions(false);
    }
  };

  return (
    <div ref={wrapperRef} className="relative w-full">
       {Icon && (
         <div className={iconClassName || "absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"}>
           <Icon size={iconSize || 20} />
         </div>
       )}
       <input 
          type="text"
          value={value}
          onChange={(e) => { 
            onChange(e.target.value); 
            if(e.target.value.length > 2) setShowSuggestions(true);
          }}
          onFocus={() => {
            if (value && value.length > 2 && suggestions.length > 0) setShowSuggestions(true);
          }}
          onKeyDown={handleKeyDown}
          className={inputClassName} 
          placeholder={placeholder}
          autoComplete="off"
       />
       {isLoading && (
         <div className="absolute right-4 top-1/2 -translate-y-1/2">
            <Loader2 className="animate-spin text-slate-300" size={16} />
         </div>
       )}

       {showSuggestions && suggestions.length > 0 && (
          <ul className="absolute z-50 w-full bg-white mt-2 py-2 rounded-xl shadow-xl border border-slate-100 max-h-60 overflow-y-auto text-left">
             {suggestions.map((s, index) => (
                <li 
                  key={s.id} 
                  onClick={() => handleSelect(s)}
                  className={`px-4 py-3 cursor-pointer flex items-start gap-3 transition-colors border-b border-slate-50 last:border-0 ${
                    index === activeIndex ? 'bg-slate-100' : 'hover:bg-slate-50'
                  }`}
                >
                   <MapPin className="mt-1 text-slate-300 flex-shrink-0" size={14} />
                   <div>
                     <p className="text-sm font-semibold text-slate-700">{s.text}</p>
                     <p className="text-xs text-slate-500 truncate">{s.place_name}</p>
                   </div>
                </li>
             ))}
          </ul>
       )}
    </div>
  );
};

// --- Custom Hook: useNearbyPlaces ---
const useNearbyPlaces = ({ address, category, radiusMeters, accessToken, librariesLoaded }) => {
  const [places, setPlaces] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [centerCoordinates, setCenterCoordinates] = useState(null);

  const abortControllerRef = useRef(null);

  useEffect(() => {
    const fetchData = async () => {
      if (!librariesLoaded || !address || !category || !accessToken) return;
      
      setLoading(true);
      setError(null);
      setPlaces([]);
      
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      abortControllerRef.current = new AbortController();
      const signal = abortControllerRef.current.signal;

      try {
        // Step 1: Identify Latitude & Longitude from User Address
        const geocodeUrl = `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(address)}.json?access_token=${accessToken}&types=address&limit=1`;
        
        const geocodeRes = await fetch(geocodeUrl, { signal });
        const geocodeData = await geocodeRes.json();

        if (!geocodeData.features || geocodeData.features.length === 0) {
          throw new Error("Address not found. Please try a more specific address.");
        }

        // Mapbox returns [longitude, latitude]
        const center = geocodeData.features[0].center; 
        const [cLon, cLat] = center;
        setCenterCoordinates(center);

        // Step 2: Calculate Bounding Box (BBox) for the search
        // This is crucial: We must force the API to only look within our view
        const bbox = getBoundingBox(cLat, cLon, radiusMeters);

        // Step 3: Identify Places belonging to the category within BBox
        const searchUrl = `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(category)}.json?access_token=${accessToken}&proximity=${cLon},${cLat}&bbox=${bbox}&types=poi&limit=10`;

        const searchRes = await fetch(searchUrl, { signal });
        
        if (!searchRes.ok) {
           const errText = await searchRes.text();
           throw new Error(`Search API Error: ${searchRes.status} ${errText}`);
        }

        const searchData = await searchRes.json();
        
        // Step 4: Calculate Distance and Filter strictly by Radius
        const filteredPlaces = (searchData.features || []).map(feature => {
            const [pLon, pLat] = feature.geometry.coordinates; // Place: [Lon, Lat]
            
            // Calculate distance in meters
            const distance = getDistanceFromLatLonInMeters(cLat, cLon, pLat, pLon);
            return { ...feature, distance };
        }).filter(place => place.distance <= radiusMeters); // Strict check: distance <= radius

        filteredPlaces.sort((a, b) => a.distance - b.distance);

        setPlaces(filteredPlaces);

      } catch (err) {
        if (err.name !== 'AbortError') {
          console.error("Hook Error:", err);
          setError(err.message || "An unexpected error occurred.");
        }
      } finally {
        if (!signal.aborted) {
          setLoading(false);
        }
      }
    };

    fetchData();

    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, [address, category, radiusMeters, accessToken, librariesLoaded]);

  return { places, loading, error, centerCoordinates };
};

// --- Components ---

const CategoryPill = ({ icon: Icon, label, selected, onClick }) => {
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium transition-all duration-200 border ${
        selected 
          ? 'bg-rose-500 text-white border-rose-500 shadow-md shadow-rose-200' 
          : 'bg-white text-slate-600 border-slate-200 hover:border-rose-200 hover:bg-rose-50'
      }`}
    >
      <Icon size={16} />
      {label}
    </button>
  );
};

const PlaceCard = ({ place, onClick }) => {
  const name = place.text || place.properties.name || "Unknown Place";
  
  const address = place.properties.address 
    ? `${place.properties.address}, ${place.context?.find(c => c.id.startsWith('place'))?.text || ''}` 
    : place.place_name || "Address unavailable";
    
  const distance = Math.round(place.distance);

  return (
    <div 
      onClick={onClick}
      className="bg-white p-4 rounded-xl border border-slate-100 hover:border-rose-200 hover:shadow-lg transition-all duration-200 cursor-pointer group"
    >
      <div className="flex justify-between items-start">
        <div>
          <h3 className="font-bold text-slate-800 group-hover:text-rose-600 transition-colors">{name}</h3>
          <p className="text-slate-500 text-sm mt-1 line-clamp-2">{address}</p>
        </div>
        <div className="bg-slate-100 text-slate-600 text-xs font-bold px-2 py-1 rounded-md whitespace-nowrap">
          {distance}m
        </div>
      </div>
    </div>
  );
};

// --- Main Application Content ---

const AppContent = () => {
  const [librariesLoaded, setLibrariesLoaded] = useState(false);
  const [libError, setLibError] = useState(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchParams, setSearchParams] = useState({
    address: '',
    category: 'coffee',
    radius: 1000
  });
  
  const [inputs, setInputs] = useState({
    address: '',
    category: 'coffee',
    radius: 1000
  });

  const mapContainer = useRef(null);
  const map = useRef(null);
  const markers = useRef([]);
  const circleLayer = useRef(null);

  // Initialize Libraries
  useEffect(() => {
    loadStyle('https://unpkg.com/leaflet@1.9.4/dist/leaflet.css');
    
    loadScript('https://unpkg.com/leaflet@1.9.4/dist/leaflet.js')
    .then(() => {
        if (window.L) {
            setLibrariesLoaded(true);
        } else {
            setTimeout(() => {
                if(window.L) setLibrariesLoaded(true);
                else setLibError("Map libraries failed to initialize.");
            }, 500);
        }
    })
    .catch((err) => {
        console.error(err);
        setLibError("Failed to load map resources. Check your connection.");
    });
  }, []);

  const { places, loading, error, centerCoordinates } = useNearbyPlaces({
    address: searchParams.address,
    category: searchParams.category,
    radiusMeters: searchParams.radius,
    accessToken: MAPBOX_TOKEN,
    librariesLoaded
  });

  const handleSearch = (e) => {
    if (e) e.preventDefault();
    if (!inputs.address.trim()) return;
    
    setSearchParams({
      address: inputs.address,
      category: inputs.category,
      radius: parseInt(inputs.radius)
    });
    setHasSearched(true);
  };

  // Initialize Map (Leaflet)
  useEffect(() => {
    if (!librariesLoaded || !hasSearched || !mapContainer.current) return;
    if (map.current) return;

    try {
      const L = window.L;
      if (!L) return;

      map.current = L.map(mapContainer.current, {
        zoomControl: false,
        attributionControl: false,
        updateWhenIdle: true 
      }).setView([40, -74.5], 9);

      L.control.zoom({ position: 'topright' }).addTo(map.current);
      L.control.attribution({ prefix: false }).addAttribution('© Mapbox © OpenStreetMap').addTo(map.current);

      const isRetina = window.devicePixelRatio > 1;
      const tileUrl = `https://api.mapbox.com/styles/v1/mapbox/streets-v12/tiles/512/{z}/{x}/{y}${isRetina ? '@2x' : ''}?access_token=${MAPBOX_TOKEN}`;

      L.tileLayer(tileUrl, {
        maxZoom: 19,
        tileSize: 512,
        zoomOffset: -1,
        crossOrigin: true
      }).addTo(map.current);

    } catch (e) {
      console.error("Map initialization failed:", e);
    }

    return () => {
      if(map.current) {
        map.current.remove();
        map.current = null;
      }
    };
  }, [hasSearched, librariesLoaded]);

  // Update Map Markers & View
  useEffect(() => {
    if (!librariesLoaded || !map.current || !centerCoordinates) return;
    
    try {
      const L = window.L;
      if (!L) return;

      markers.current.forEach(marker => marker.remove());
      markers.current = [];
      if (circleLayer.current) circleLayer.current.remove();

      // 1. Center Marker
      const centerIcon = L.divIcon({
        className: 'custom-center-icon',
        html: `<div class="w-6 h-6 bg-blue-500 rounded-full border-4 border-white shadow-lg animate-pulse"></div>`,
        iconSize: [24, 24],
        iconAnchor: [12, 12]
      });

      const centerLatLng = [centerCoordinates[1], centerCoordinates[0]];
      
      const centerMarker = L.marker(centerLatLng, { icon: centerIcon })
        .addTo(map.current);
      markers.current.push(centerMarker);

      // 2. Place Markers
      const placeIcon = L.divIcon({
        className: 'custom-place-icon',
        html: `<div class="w-8 h-8 bg-rose-500 rounded-full flex items-center justify-center text-white border-2 border-white shadow-md hover:scale-110 transition-transform"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg></div>`,
        iconSize: [32, 32],
        iconAnchor: [16, 32], 
        popupAnchor: [0, -32]
      });

      const bounds = L.latLngBounds([centerLatLng]);

      places.forEach(place => {
        const [pLng, pLat] = place.geometry.coordinates;
        const pLatLng = [pLat, pLng];
        
        const name = place.text || "Place";
        
        const marker = L.marker(pLatLng, { icon: placeIcon })
          .bindPopup(`<div class="font-bold text-sm">${name}</div>`, { offset: [0, -5] })
          .addTo(map.current);
        
        markers.current.push(marker);
        bounds.extend(pLatLng);
      });

      map.current.fitBounds(bounds, { padding: [50, 50] });

      // 3. Circle Radius
      circleLayer.current = L.circle(centerLatLng, {
        color: '#3b82f6',
        fillColor: '#3b82f6',
        fillOpacity: 0.1,
        radius: searchParams.radius,
        weight: 2,
        dashArray: '5, 5'
      }).addTo(map.current);

    } catch (e) {
      console.error("Error updating map layers:", e);
    }

  }, [places, centerCoordinates, searchParams.radius, librariesLoaded]);

  const categories = [
    { id: 'coffee', label: 'Coffee', icon: Coffee },
    { id: 'restaurant', label: 'Food', icon: Utensils },
    { id: 'hotel', label: 'Hotel', icon: Hotel },
    { id: 'shop', label: 'Shop', icon: ShoppingBag },
    { id: 'museum', label: 'Sights', icon: Landmark },
  ];

  if (libError) {
      return (
          <div className="h-screen w-full flex flex-col items-center justify-center bg-slate-50 text-red-500 p-4 text-center">
              <AlertCircle size={48} className="mb-4" />
              <p className="font-bold mb-2">System Error</p>
              <p>{libError}</p>
              <button onClick={() => window.location.reload()} className="mt-4 text-sm underline">Retry</button>
          </div>
      );
  }

  if (!librariesLoaded) {
      return (
          <div className="h-screen w-full flex flex-col items-center justify-center bg-slate-50 text-slate-400">
              <Loader2 className="animate-spin mb-4" size={48} />
              <p>Initializing Maps...</p>
          </div>
      );
  }

  // --- Render: Hero Section (Initial State) ---
  if (!hasSearched) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 relative overflow-hidden">
        <div className="absolute top-0 left-0 w-full h-full overflow-hidden z-0 opacity-10 pointer-events-none">
             <div className="absolute -top-[20%] -left-[10%] w-[50%] h-[50%] bg-rose-300 rounded-full blur-[100px]" />
             <div className="absolute top-[40%] -right-[10%] w-[40%] h-[40%] bg-blue-300 rounded-full blur-[100px]" />
        </div>

        <div className="relative z-10 w-full max-w-2xl text-center space-y-8">
          <div className="space-y-2">
             <h1 className="text-4xl md:text-6xl font-extrabold text-slate-900 tracking-tight">
               Find your next <span className="text-transparent bg-clip-text bg-gradient-to-r from-rose-500 to-orange-500">favorite spot</span>.
             </h1>
             <p className="text-lg text-slate-500 max-w-lg mx-auto">
               Discover local gems within your reach. Enter your location, pick a vibe, and set your distance.
             </p>
          </div>

          <div className="bg-white p-6 md:p-8 rounded-3xl shadow-xl shadow-slate-200/50 border border-slate-100">
            <form onSubmit={handleSearch} className="space-y-6">
              
              <div className="flex flex-wrap justify-center gap-2">
                {categories.map((cat) => (
                  <CategoryPill 
                    key={cat.id}
                    {...cat}
                    selected={inputs.category === cat.id}
                    onClick={(e) => { e.preventDefault(); setInputs({...inputs, category: cat.id}); }}
                  />
                ))}
              </div>

              <div className="space-y-4">
                 <AddressAutocomplete 
                    value={inputs.address}
                    onChange={(val) => setInputs({...inputs, address: val})}
                    placeholder="Where are you starting from? (e.g. 123 Main St)"
                    inputClassName="w-full pl-12 pr-4 py-4 bg-slate-50 border border-slate-200 rounded-2xl focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 font-medium text-slate-800 placeholder:text-slate-400 transition-all"
                    icon={MapPin}
                    iconClassName="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
                    iconSize={20}
                 />

                 <div className="relative">
                    <div className="flex justify-between text-sm font-semibold text-slate-600 mb-2 px-1">
                      <span>Search Radius</span>
                      <span className="text-rose-600">{inputs.radius}m</span>
                    </div>
                    <input 
                      type="range" 
                      min="100" 
                      max="5000" 
                      step="100"
                      value={inputs.radius}
                      onChange={(e) => setInputs({...inputs, radius: parseInt(e.target.value)})}
                      className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-rose-500"
                    />
                    <div className="flex justify-between text-xs text-slate-400 mt-1 px-1">
                      <span>100m</span>
                      <span>5km</span>
                    </div>
                 </div>
              </div>

              <button 
                type="submit"
                disabled={!inputs.address}
                className="w-full py-4 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-2xl shadow-lg shadow-rose-200 transform transition-all active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                <Search size={20} />
                Explore Nearby
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  // --- Render: Results Mode (Split View) ---
  return (
    <div className="h-screen flex flex-col md:flex-row overflow-hidden bg-white">
      {/* Left Panel: Search & Results */}
      <div className="w-full md:w-[450px] lg:w-[500px] flex flex-col h-[50vh] md:h-full border-r border-slate-200 shadow-xl z-20">
        
        <div className="p-4 bg-white border-b border-slate-100 z-10">
          <button 
            onClick={() => setHasSearched(false)}
            className="text-xs font-bold text-slate-400 hover:text-slate-600 mb-4 flex items-center gap-1"
          >
            ← BACK TO HOME
          </button>
          
          <form onSubmit={handleSearch} className="space-y-4">
             <div className="flex gap-2">
                <div className="flex-grow">
                   <AddressAutocomplete 
                      value={inputs.address}
                      onChange={(val) => setInputs({...inputs, address: val})}
                      placeholder="Search location..."
                      inputClassName="w-full pl-9 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium focus:ring-2 focus:ring-rose-500/20 outline-none"
                      icon={MapPin}
                      iconClassName="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                      iconSize={16}
                   />
                </div>

                <button type="submit" className="bg-rose-600 text-white p-2.5 rounded-xl hover:bg-rose-700">
                  <Search size={18} />
                </button>
             </div>

             <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-hide">
                {categories.map((cat) => (
                  <button
                    key={cat.id}
                    onClick={(e) => { 
                        e.preventDefault(); 
                        setInputs({...inputs, category: cat.id});
                        setSearchParams(prev => ({...prev, category: cat.id}));
                    }}
                    className={`flex-shrink-0 px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                       inputs.category === cat.id 
                       ? 'bg-rose-100 text-rose-700 border-rose-200' 
                       : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
             </div>
          </form>
        </div>

        <div className="flex-grow overflow-y-auto p-4 space-y-4 bg-slate-50/50">
          {loading && (
            <div className="flex flex-col items-center justify-center h-64 text-slate-400 space-y-4">
              <Loader2 className="animate-spin text-rose-500" size={32} />
              <p className="font-medium animate-pulse">Scouting the area...</p>
            </div>
          )}

          {error && (
            <div className="bg-red-50 text-red-600 p-4 rounded-xl flex items-start gap-3 border border-red-100">
              <AlertCircle size={20} className="mt-0.5 flex-shrink-0" />
              <p className="text-sm">{error}</p>
            </div>
          )}

          {!loading && !error && places.length === 0 && (
            <div className="text-center py-12 px-6">
              <div className="bg-slate-100 w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4 text-slate-400">
                 <Search size={24} />
              </div>
              <h3 className="text-slate-900 font-bold mb-1">No places found</h3>
              <p className="text-slate-500 text-sm">
                Try increasing your radius ({searchParams.radius}m) or picking a different category.
              </p>
            </div>
          )}

          {!loading && !error && places.length > 0 && (
             <>
               <div className="flex justify-between items-center px-1">
                 <h2 className="text-slate-800 font-bold text-lg">
                   {places.length} results found
                 </h2>
                 <span className="text-xs font-medium text-slate-500 bg-slate-100 px-2 py-1 rounded">
                   Within {searchParams.radius}m
                 </span>
               </div>
               
               <div className="space-y-3 pb-8">
                 {places.map((place) => (
                   <PlaceCard 
                     key={place.id || Math.random()} 
                     place={place} 
                     onClick={() => {
                        const L = window.L;
                        if(map.current && L) {
                            const [lng, lat] = place.geometry.coordinates;
                            map.current.flyTo([lat, lng], 15);
                        }
                     }}
                   />
                 ))}
               </div>
             </>
          )}
        </div>
      </div>

      <div className="flex-grow relative h-[50vh] md:h-full bg-slate-200">
         <div ref={mapContainer} className="absolute inset-0 w-full h-full" />
         
         <div className="absolute top-4 right-4 bg-white/90 backdrop-blur-sm p-2 rounded-lg shadow-sm border border-white/50 hidden md:block z-[1000]">
            <div className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-1 px-1">Radius</div>
            <div className="font-mono text-rose-600 font-bold px-1">{searchParams.radius} meters</div>
         </div>
      </div>
    </div>
  );
};

// --- Top Level Wrapper ---
const PlaceFinderApp = () => (
  <ErrorBoundary>
    <AppContent />
  </ErrorBoundary>
);

export default PlaceFinderApp;