import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { ProjectAssignedAddress, RouteStop, SavedAddress, TravelMode } from '../types/app';
import { haversineMeters, isPointInPolygon } from '../lib/dedupe';
import { checkMapsQuotaError } from '../lib/mapsHelpers';
import {
  ActiveNavigationBanner,
  BuiltInDirectionsPanel,
  DirectionLeg,
  extractDirectionsFromRoute,
  LatLngPoint,
} from './BuiltInDirectionsPanel';
import { Check, ListOrdered, MapPin, Navigation, Plus, Shapes, Split, Trash2 } from 'lucide-react';

export interface RouteComputedResult {
  distanceMeters: number;
  durationSeconds: number;
  optimizedIntermediateIndices?: number[];
}

export interface StartLocationPoint {
  label: string;
  address: string;
  lat: number;
  lng: number;
}

interface RouteMapWorkspaceProps {
  stops: RouteStop[];
  travelMode: TravelMode;
  isVolunteerMode?: boolean;
  showAreaSelector?: boolean;
  fullHeight?: boolean;
  startLocation?: StartLocationPoint | null;
  optimizeRequestNonce: number;
  savedAddresses: SavedAddress[];
  projectAssignedMap: Record<string, ProjectAssignedAddress>;
  navigateToStopRequest?: { stop: RouteStop; nonce: number } | null;
  onRouteComputed: (result: RouteComputedResult) => void;
  onAddAreaContactsToRoute: (contacts: SavedAddress[], areaLabel: string) => Promise<void>;
  onCreateNewRouteFromArea: (contacts: SavedAddress[], areaLabel: string) => Promise<void>;
  onAutoDivideArea?: (contacts: SavedAddress[], areaLabel: string) => void;
  onQuickCheckInStop: (stop: RouteStop) => void;
}

type AreaShapeMode = 'off' | 'polygon' | 'radius';

type ComputeRoutesPromise = ReturnType<typeof google.maps.routes.Route.computeRoutes>;

export function RouteMapWorkspace({
  stops,
  travelMode,
  isVolunteerMode = false,
  showAreaSelector = false,
  fullHeight = false,
  startLocation = null,
  optimizeRequestNonce,
  savedAddresses,
  projectAssignedMap,
  navigateToStopRequest,
  onRouteComputed,
  onAddAreaContactsToRoute,
  onCreateNewRouteFromArea,
  onAutoDivideArea,
  onQuickCheckInStop,
}: RouteMapWorkspaceProps) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');

  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const gpsPolylinesRef = useRef<google.maps.Polyline[]>([]);
  const activeStepPolylineRef = useRef<google.maps.Polyline | null>(null);
  const areaPolygonRef = useRef<google.maps.Polygon | null>(null);
  const areaCircleRef = useRef<google.maps.Circle | null>(null);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{ key: string; promise: ComputeRoutesPromise } | null>(null);
  const gpsWatchIdRef = useRef<number | null>(null);
  const stopsRef = useRef(stops);
  const onRouteComputedRef = useRef(onRouteComputed);

  useEffect(() => {
    stopsRef.current = stops;
    onRouteComputedRef.current = onRouteComputed;
  });

  const [selectedStopId, setSelectedStopId] = useState<string | null>(null);
  const [routeError, setRouteError] = useState<string | null>(null);

  // Built-in Directions & Guided Navigation state
  const [showDirections, setShowDirections] = useState<boolean>(true);
  const [routeLegs, setRouteLegs] = useState<DirectionLeg[]>([]);
  const [gpsLegs, setGpsLegs] = useState<DirectionLeg[]>([]);
  const [gpsRouteTargetStopId, setGpsRouteTargetStopId] = useState<string | null>(null);
  const [gpsBusy, setGpsBusy] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [gpsTracking, setGpsTracking] = useState(false);
  const [userLocation, setUserLocation] = useState<LatLngPoint | null>(null);

  const [navigating, setNavigating] = useState(false);
  const [activeLegIndex, setActiveLegIndex] = useState(0);
  const [activeStepIndex, setActiveStepIndex] = useState(0);
  const [expandedLegIndex, setExpandedLegIndex] = useState<number | null>(0);
  const [voiceEnabled, setVoiceEnabled] = useState(false);

  // Area selection state (disabled for volunteers)
  const [areaMode, setAreaMode] = useState<AreaShapeMode>('off');
  const [polygonVertices, setPolygonVertices] = useState<Array<{ lat: number; lng: number }>>([]);
  const [radiusCenter, setRadiusCenter] = useState<{ lat: number; lng: number } | null>(null);
  const [radiusMiles, setRadiusMiles] = useState<number>(1.5);
  const [areaLabel, setAreaLabel] = useState<string>('Selected Zone');
  const [areaBusy, setAreaBusy] = useState(false);

  const canUseAreaSelector = showAreaSelector && !isVolunteerMode;

  useEffect(() => {
    if (!canUseAreaSelector && areaMode !== 'off') {
      setAreaMode('off');
      setPolygonVertices([]);
      setRadiusCenter(null);
    }
  }, [canUseAreaSelector, areaMode]);

  const activeLegs = gpsRouteTargetStopId ? gpsLegs : routeLegs;

  // Serialize stop coordinates + optional startLocation into primitive key so Route.computeRoutes never loops
  const stopsKey = stops.map((s) => `${s.id}:${s.lat.toFixed(5)},${s.lng.toFixed(5)}`).join('|');
  const startKey = startLocation
    ? `start=${startLocation.lat.toFixed(5)},${startLocation.lng.toFixed(5)}`
    : 'start=none';
  const requestKey = `${startKey}::${stopsKey}::${travelMode}::opt=${optimizeRequestNonce}`;

  const speakInstruction = useCallback(
    (text: string) => {
      if (!voiceEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      try {
        window.speechSynthesis.cancel();
        const cleaned = text.replace(/\n+/g, '. ');
        const utterance = new SpeechSynthesisUtterance(cleaned);
        utterance.rate = 1.02;
        window.speechSynthesis.speak(utterance);
      } catch {
        // Speech synthesis unavailable
      }
    },
    [voiceEnabled]
  );

  // Stop speech when muting or exiting navigation
  useEffect(() => {
    if (!voiceEnabled || !navigating) {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    }
  }, [voiceEnabled, navigating]);

  // Compute multi-stop route & extract leg-by-leg turn-by-turn steps
  useEffect(() => {
    const minStopsNeeded = startLocation ? 1 : 2;
    if (stops.length < minStopsNeeded) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastFetchedKeyRef.current = null;
      inFlightRef.current = null;
      setRouteLegs([]);
      setRouteError(null);
      return;
    }

    if (!routesLib || !map) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      return;
    }

    if (lastFetchedKeyRef.current === requestKey) {
      polylinesRef.current.forEach((p) => {
        if (!gpsRouteTargetStopId && p.getMap() !== map) p.setMap(map);
      });
      return;
    }

    let cancelled = false;
    const reusesInFlight = inFlightRef.current?.key === requestKey;
    let activePromise: ComputeRoutesPromise;

    const currentStopsSnapshot = stopsRef.current;
    const hasCustomStart = Boolean(startLocation);
    const shouldOptimize =
      optimizeRequestNonce > 0 &&
      (hasCustomStart ? currentStopsSnapshot.length >= 2 : currentStopsSnapshot.length >= 3);

    if (reusesInFlight && inFlightRef.current) {
      activePromise = inFlightRef.current.promise;
    } else {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastFetchedKeyRef.current = null;

      const currentStops = currentStopsSnapshot;
      const origin = startLocation
        ? { lat: startLocation.lat, lng: startLocation.lng }
        : { lat: currentStops[0].lat, lng: currentStops[0].lng };
      const destination = {
        lat: currentStops[currentStops.length - 1].lat,
        lng: currentStops[currentStops.length - 1].lng,
      };
      const intermediateStops = startLocation
        ? currentStops.slice(0, -1)
        : currentStops.slice(1, -1);
      const intermediates = intermediateStops.map((s) => ({
        location: { lat: s.lat, lng: s.lng },
      }));

      const fields = ['path', 'distanceMeters', 'durationMillis', 'viewport', 'legs'];
      if (shouldOptimize && intermediates.length >= 2) {
        fields.push('optimizedIntermediateWaypointIndices');
      }

      const request: google.maps.routes.ComputeRoutesRequest = {
        origin,
        destination,
        ...(intermediates.length > 0 ? { intermediates } : {}),
        travelMode: travelMode as google.maps.TravelMode,
        ...(shouldOptimize && intermediates.length >= 2 ? { optimizeWaypointOrder: true } : {}),
        ...(travelMode === 'DRIVING'
          ? { routingPreference: 'TRAFFIC_AWARE' as google.maps.routes.RoutingPreference }
          : {}),
        fields,
      };

      activePromise = routesLib.Route.computeRoutes(request);
      inFlightRef.current = { key: requestKey, promise: activePromise };
    }

    setRouteError(null);

    activePromise
      .then((response) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;

        const routes = response.routes;
        if (!routes || routes.length === 0) {
          setRouteLegs([]);
          setRouteError('No drivable route found between these waypoints.');
          return;
        }

        const primaryRoute = routes[0];
        const newPolylines = primaryRoute.createPolylines();
        newPolylines.forEach((polyline: google.maps.Polyline) => {
          polyline.setOptions({
            strokeColor: '#0D7A6B',
            strokeOpacity: 0.9,
            strokeWeight: 4.5,
          });
          if (!gpsRouteTargetStopId) {
            polyline.setMap(map);
          }
        });
        polylinesRef.current = newPolylines;

        const extractedLegs = startLocation
          ? extractDirectionsFromRoute(primaryRoute, [
              {
                ...stopsRef.current[0],
                id: '__start__',
                label: startLocation.label || 'Start Location',
                address: startLocation.address,
                lat: startLocation.lat,
                lng: startLocation.lng,
              },
              ...stopsRef.current,
            ])
          : extractDirectionsFromRoute(primaryRoute, stopsRef.current);

        setRouteLegs(extractedLegs);
        if (extractedLegs.length > 0) {
          setActiveLegIndex((prev) => Math.min(prev, extractedLegs.length - 1));
          setActiveStepIndex(0);
          setExpandedLegIndex((prev) =>
            prev === null ? 0 : Math.min(prev, extractedLegs.length - 1)
          );
        }

        if (primaryRoute.viewport && !gpsRouteTargetStopId) {
          map.fitBounds(primaryRoute.viewport);
        }

        const rawIndices = (primaryRoute as unknown as {
          optimizedIntermediateWaypointIndices?: number[];
        }).optimizedIntermediateWaypointIndices;

        onRouteComputedRef.current({
          distanceMeters: primaryRoute.distanceMeters ?? 0,
          durationSeconds: Math.round((primaryRoute.durationMillis ?? 0) / 1000),
          optimizedIntermediateIndices:
            shouldOptimize && Array.isArray(rawIndices) && rawIndices.length > 0
              ? rawIndices
              : undefined,
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;
        checkMapsQuotaError(err);
        console.error('Route computation error:', err);
        setRouteError(err instanceof Error ? err.message : 'Unable to calculate route.');
      });

    return () => {
      cancelled = true;
    };
  }, [routesLib, map, requestKey, stops.length, travelMode, optimizeRequestNonce, gpsRouteTargetStopId, startLocation]);

  // Toggle visibility between full route polylines and GPS single-leg polyline
  useEffect(() => {
    if (!map) return;
    if (gpsRouteTargetStopId) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      gpsPolylinesRef.current.forEach((p) => p.setMap(map));
    } else {
      gpsPolylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current.forEach((p) => p.setMap(map));
    }
  }, [map, gpsRouteTargetStopId]);

  // Highlight active turn step polyline on the map
  const currentHighlightedStep = useMemo(() => {
    const leg = activeLegs[activeLegIndex];
    if (!leg) return null;
    return leg.steps[activeStepIndex] ?? null;
  }, [activeLegs, activeLegIndex, activeStepIndex]);

  useEffect(() => {
    activeStepPolylineRef.current?.setMap(null);
    activeStepPolylineRef.current = null;

    if (!map || !currentHighlightedStep) return;
    if (!navigating && !showDirections) return;

    const pathPoints =
      currentHighlightedStep.path.length >= 2
        ? currentHighlightedStep.path
        : currentHighlightedStep.startLocation && currentHighlightedStep.endLocation
        ? [currentHighlightedStep.startLocation, currentHighlightedStep.endLocation]
        : [];

    if (pathPoints.length >= 2) {
      const highlight = new google.maps.Polyline({
        path: pathPoints,
        strokeColor: '#4F46E5',
        strokeOpacity: 0.98,
        strokeWeight: 6,
        zIndex: 20,
      });
      highlight.setMap(map);
      activeStepPolylineRef.current = highlight;
    }
  }, [map, currentHighlightedStep, navigating, showDirections]);

  // Live GPS Watch
  useEffect(() => {
    if (!gpsTracking) {
      if (gpsWatchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(gpsWatchIdRef.current);
        gpsWatchIdRef.current = null;
      }
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsError('Geolocation is not supported in this browser.');
      setGpsTracking(false);
      return;
    }

    setGpsError(null);
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const pt = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setUserLocation(pt);
        setGpsError(null);
      },
      (err) => {
        setGpsError(
          err.code === 1
            ? 'Location permission denied. Allow location access in your browser to use live GPS.'
            : 'Unable to determine your live GPS position.'
        );
        setGpsTracking(false);
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }
    );
    gpsWatchIdRef.current = watchId;

    return () => {
      if (gpsWatchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(gpsWatchIdRef.current);
        gpsWatchIdRef.current = null;
      }
    };
  }, [gpsTracking]);

  // Clean up polylines, shapes, GPS, and speech on unmount
  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      gpsPolylinesRef.current.forEach((p) => p.setMap(null));
      gpsPolylinesRef.current = [];
      activeStepPolylineRef.current?.setMap(null);
      areaPolygonRef.current?.setMap(null);
      areaCircleRef.current?.setMap(null);
      if (gpsWatchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(gpsWatchIdRef.current);
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // Compute live GPS directions from user's location directly to a chosen stop
  const handleNavigateFromMyLocation = useCallback(
    (targetStop: RouteStop) => {
      if (!routesLib || !map) return;
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        setGpsError('Geolocation is not available in this browser.');
        return;
      }

      setGpsBusy(true);
      setGpsError(null);
      setShowDirections(true);

      navigator.geolocation.getCurrentPosition(
        async (position) => {
          const originPt: LatLngPoint = {
            lat: position.coords.latitude,
            lng: position.coords.longitude,
          };
          setUserLocation(originPt);
          setGpsTracking(true);

          try {
            const request: google.maps.routes.ComputeRoutesRequest = {
              origin: originPt,
              destination: { lat: targetStop.lat, lng: targetStop.lng },
              travelMode: travelMode as google.maps.TravelMode,
              ...(travelMode === 'DRIVING'
                ? { routingPreference: 'TRAFFIC_AWARE' as google.maps.routes.RoutingPreference }
                : {}),
              fields: ['path', 'distanceMeters', 'durationMillis', 'viewport', 'legs'],
            };

            const response = await routesLib.Route.computeRoutes(request);
            const primary = response.routes?.[0];
            if (!primary) {
              setGpsError(`No route found from your location to ${targetStop.label}.`);
              return;
            }

            gpsPolylinesRef.current.forEach((p) => p.setMap(null));
            const newGpsLines = primary.createPolylines();
            newGpsLines.forEach((polyline: google.maps.Polyline) => {
              polyline.setOptions({
                strokeColor: '#0284C7',
                strokeOpacity: 0.92,
                strokeWeight: 5,
              });
              polyline.setMap(map);
            });
            gpsPolylinesRef.current = newGpsLines;

            const extracted = extractDirectionsFromRoute(primary, [targetStop], {
              customOriginLabel: 'My Location',
              customOriginAddress: 'Current GPS position',
              targetStopOverride: targetStop,
            });
            setGpsLegs(extracted);
            setGpsRouteTargetStopId(targetStop.id);
            setActiveLegIndex(0);
            setActiveStepIndex(0);
            setExpandedLegIndex(0);
            setNavigating(true);

            if (primary.viewport) {
              map.fitBounds(primary.viewport);
            }
            if (extracted[0]?.steps[0]) {
              speakInstruction(extracted[0].steps[0].instructions);
            }
          } catch (err) {
            checkMapsQuotaError(err);
            setGpsError(
              err instanceof Error
                ? err.message
                : 'Unable to calculate directions from your location.'
            );
          } finally {
            setGpsBusy(false);
          }
        },
        (err) => {
          setGpsBusy(false);
          setGpsError(
            err.code === 1
              ? 'Location access was denied. Enable browser location to navigate from your current spot, or use the Full Route turn-by-turn directions.'
              : 'Could not determine your GPS position.'
          );
        },
        { enableHighAccuracy: true, timeout: 12000 }
      );
    },
    [routesLib, map, travelMode, speakInstruction]
  );

  const focusStepOnMap = useCallback(
    (legIdx: number, stepIdx: number, legsSource: DirectionLeg[]) => {
      const step = legsSource[legIdx]?.steps[stepIdx];
      if (!step || !map) return;
      const targetPt = step.startLocation ?? step.endLocation;
      if (targetPt) {
        map.panTo(targetPt);
        const currentZoom = map.getZoom();
        if (!currentZoom || currentZoom < 15) {
          map.setZoom(16);
        }
      }
    },
    [map]
  );

  // Handle external "Navigate to Stop" trigger from stop rows in RoutesPlannerView
  const lastNavNonceRef = useRef<number>(0);
  useEffect(() => {
    if (!navigateToStopRequest || navigateToStopRequest.nonce === lastNavNonceRef.current) {
      return;
    }
    lastNavNonceRef.current = navigateToStopRequest.nonce;
    const target = navigateToStopRequest.stop;
    setShowDirections(true);

    // If this stop is the destination of an existing leg in the multi-stop route, focus that leg cleanly;
    // if it's stop #1 (no incoming leg) or only 1 stop on route, route from live GPS!
    const matchingLegIdx = routeLegs.findIndex((l) => l.toStop?.id === target.id);
    if (matchingLegIdx >= 0) {
      setGpsRouteTargetStopId(null);
      setActiveLegIndex(matchingLegIdx);
      setActiveStepIndex(0);
      setExpandedLegIndex(matchingLegIdx);
      setNavigating(true);
      focusStepOnMap(matchingLegIdx, 0, routeLegs);
      const firstStep = routeLegs[matchingLegIdx]?.steps[0];
      if (firstStep) speakInstruction(firstStep.instructions);
    } else {
      handleNavigateFromMyLocation(target);
    }
  }, [navigateToStopRequest, routeLegs, focusStepOnMap, handleNavigateFromMyLocation, speakInstruction]);

  function handleClearGpsRoute() {
    gpsPolylinesRef.current.forEach((p) => p.setMap(null));
    gpsPolylinesRef.current = [];
    setGpsLegs([]);
    setGpsRouteTargetStopId(null);
    setActiveLegIndex(0);
    setActiveStepIndex(0);
    setExpandedLegIndex(0);
    setNavigating(false);
    setGpsError(null);
  }

  function handleSelectStep(legIdx: number, stepIdx: number) {
    setActiveLegIndex(legIdx);
    setActiveStepIndex(stepIdx);
    setExpandedLegIndex(legIdx);
    focusStepOnMap(legIdx, stepIdx, activeLegs);
    const step = activeLegs[legIdx]?.steps[stepIdx];
    if (step && navigating) {
      speakInstruction(step.instructions);
    }
  }

  function handleStartNavigation(legIdx = 0) {
    if (activeLegs.length === 0) return;
    const safeLeg = Math.min(Math.max(0, legIdx), activeLegs.length - 1);
    setShowDirections(true);
    setNavigating(true);
    setActiveLegIndex(safeLeg);
    setActiveStepIndex(0);
    setExpandedLegIndex(safeLeg);
    focusStepOnMap(safeLeg, 0, activeLegs);
    const firstStep = activeLegs[safeLeg]?.steps[0];
    if (firstStep) speakInstruction(firstStep.instructions);
  }

  function handleNextStep() {
    const currentLeg = activeLegs[activeLegIndex];
    if (!currentLeg) return;
    if (activeStepIndex + 1 < currentLeg.steps.length) {
      const nextIdx = activeStepIndex + 1;
      setActiveStepIndex(nextIdx);
      focusStepOnMap(activeLegIndex, nextIdx, activeLegs);
      speakInstruction(currentLeg.steps[nextIdx].instructions);
    } else if (activeLegIndex + 1 < activeLegs.length) {
      const nextLegIdx = activeLegIndex + 1;
      setActiveLegIndex(nextLegIdx);
      setActiveStepIndex(0);
      setExpandedLegIndex(nextLegIdx);
      focusStepOnMap(nextLegIdx, 0, activeLegs);
      const firstStep = activeLegs[nextLegIdx]?.steps[0];
      if (firstStep) speakInstruction(firstStep.instructions);
    }
  }

  function handlePrevStep() {
    if (activeStepIndex > 0) {
      const prevIdx = activeStepIndex - 1;
      setActiveStepIndex(prevIdx);
      focusStepOnMap(activeLegIndex, prevIdx, activeLegs);
      const step = activeLegs[activeLegIndex]?.steps[prevIdx];
      if (step) speakInstruction(step.instructions);
    } else if (activeLegIndex > 0) {
      const prevLegIdx = activeLegIndex - 1;
      const lastStepIdx = Math.max(0, (activeLegs[prevLegIdx]?.steps.length ?? 1) - 1);
      setActiveLegIndex(prevLegIdx);
      setActiveStepIndex(lastStepIdx);
      setExpandedLegIndex(prevLegIdx);
      focusStepOnMap(prevLegIdx, lastStepIdx, activeLegs);
      const step = activeLegs[prevLegIdx]?.steps[lastStepIdx];
      if (step) speakInstruction(step.instructions);
    }
  }

  // Draw Area Polygon / Radius Circle overlays in useRef
  useEffect(() => {
    areaPolygonRef.current?.setMap(null);
    areaPolygonRef.current = null;
    areaCircleRef.current?.setMap(null);
    areaCircleRef.current = null;

    if (!map) return;

    if (areaMode === 'polygon' && polygonVertices.length >= 2) {
      const poly = new google.maps.Polygon({
        paths: polygonVertices,
        strokeColor: '#0284C7',
        strokeOpacity: 0.9,
        strokeWeight: 2,
        fillColor: '#0284C7',
        fillOpacity: 0.14,
        clickable: false,
      });
      poly.setMap(map);
      areaPolygonRef.current = poly;
    }

    if (areaMode === 'radius' && radiusCenter) {
      const circle = new google.maps.Circle({
        center: radiusCenter,
        radius: radiusMiles * 1609.344,
        strokeColor: '#0284C7',
        strokeOpacity: 0.9,
        strokeWeight: 2,
        fillColor: '#0284C7',
        fillOpacity: 0.14,
        clickable: false,
      });
      circle.setMap(map);
      areaCircleRef.current = circle;
    }
  }, [map, areaMode, polygonVertices, radiusCenter, radiusMiles]);

  // Compute contacts inside the selected area and separate available vs already in project
  const areaSelectionResult = useMemo(() => {
    if (areaMode === 'off') {
      return {
        inside: [] as SavedAddress[],
        available: [] as SavedAddress[],
        duplicatesInProject: [] as SavedAddress[],
      };
    }
    const radiusMeters = radiusMiles * 1609.344;
    const inside = savedAddresses.filter((addr) => {
      if (areaMode === 'polygon') {
        if (polygonVertices.length < 3) return false;
        return isPointInPolygon({ lat: addr.lat, lng: addr.lng }, polygonVertices);
      }
      if (areaMode === 'radius') {
        if (!radiusCenter) return false;
        return haversineMeters({ lat: addr.lat, lng: addr.lng }, radiusCenter) <= radiusMeters;
      }
      return false;
    });

    const available: SavedAddress[] = [];
    const duplicatesInProject: SavedAddress[] = [];
    inside.forEach((addr) => {
      if (projectAssignedMap[addr.normalizedKey]) {
        duplicatesInProject.push(addr);
      } else {
        available.push(addr);
      }
    });

    return { inside, available, duplicatesInProject };
  }, [areaMode, polygonVertices, radiusCenter, radiusMiles, savedAddresses, projectAssignedMap]);

  const selectedStop = stops.find((s) => s.id === selectedStopId) ?? null;

  const defaultCenter = useMemo(() => {
    if (stops.length > 0) {
      return { lat: stops[0].lat, lng: stops[0].lng };
    }
    if (savedAddresses.length > 0) {
      return { lat: savedAddresses[0].lat, lng: savedAddresses[0].lng };
    }
    return { lat: 40.6694, lng: -73.9422 }; // Brooklyn, NY default center
  }, [stops, savedAddresses]);

  function clearAreaSelection() {
    setPolygonVertices([]);
    setRadiusCenter(null);
    setAreaMode('off');
  }

  return (
    <div
      className={`flex flex-col bg-white overflow-hidden ${
        fullHeight ? 'h-full' : 'rounded-xl border border-slate-200'
      }`}
    >
      {/* Map Workspace Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-200 bg-white px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={activeLegs.length === 0 && stops.length === 0}
            onClick={() => {
              if (activeLegs.length > 0) {
                handleStartNavigation(expandedLegIndex ?? 0);
              } else if (stops[0]) {
                handleNavigateFromMyLocation(stops[0]);
              }
            }}
            className={`min-h-[34px] inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 ${
              navigating
                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                : 'bg-[#0D7A6B] text-white hover:bg-[#0A6357]'
            }`}
          >
            <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{navigating ? 'Navigating' : 'Start Directions'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowDirections((prev) => !prev)}
            className={`min-h-[34px] inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showDirections
                ? 'border border-teal-300 bg-teal-50 text-teal-900'
                : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            <ListOrdered className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {showDirections ? 'Hide Turns' : 'Turn-by-Turn'}
              {activeLegs.length > 0 ? ` (${activeLegs.length})` : ''}
            </span>
          </button>

          {canUseAreaSelector && savedAddresses.length > 0 && (
            <>
              <span className="hidden sm:inline text-slate-300">|</span>
              <span className="text-[11px] font-semibold text-slate-500">Area Selector:</span>
              <button
                type="button"
                onClick={() => {
                  setAreaMode(areaMode === 'polygon' ? 'off' : 'polygon');
                  setRadiusCenter(null);
                  setPolygonVertices([]);
                }}
                className={`min-h-[34px] inline-flex items-center gap-1.5 rounded px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  areaMode === 'polygon'
                    ? 'bg-sky-700 text-white'
                    : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Shapes className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Draw Polygon Area</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setAreaMode(areaMode === 'radius' ? 'off' : 'radius');
                  setPolygonVertices([]);
                  setRadiusCenter(null);
                }}
                className={`min-h-[34px] inline-flex items-center gap-1.5 rounded px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  areaMode === 'radius'
                    ? 'bg-sky-700 text-white'
                    : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Select Radius Zone</span>
              </button>
            </>
          )}

          {canUseAreaSelector && areaMode === 'radius' && (
            <select
              aria-label="Radius distance in miles"
              value={radiusMiles}
              onChange={(e) => setRadiusMiles(Number(e.target.value))}
              className="min-h-[34px] rounded border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-800"
            >
              <option value={0.5}>0.5 mi</option>
              <option value={1}>1.0 mi</option>
              <option value={1.5}>1.5 mi</option>
              <option value={3}>3.0 mi</option>
              <option value={5}>5.0 mi</option>
              <option value={10}>10 mi</option>
            </select>
          )}
        </div>

        {canUseAreaSelector && areaMode !== 'off' && (
          <button
            type="button"
            onClick={clearAreaSelection}
            className="min-h-[34px] inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Clear Zone</span>
          </button>
        )}
      </div>

      {/* Active Guided Turn-by-Turn Navigation Banner */}
      {navigating && activeLegs.length > 0 && (
        <ActiveNavigationBanner
          legs={activeLegs}
          activeLegIndex={activeLegIndex}
          activeStepIndex={activeStepIndex}
          voiceEnabled={voiceEnabled}
          gpsTracking={gpsTracking}
          hasUserLocation={Boolean(userLocation)}
          isLiveGpsRoute={Boolean(gpsRouteTargetStopId)}
          onPrevStep={handlePrevStep}
          onNextStep={handleNextStep}
          onToggleVoice={() => setVoiceEnabled((prev) => !prev)}
          onToggleGps={() => setGpsTracking((prev) => !prev)}
          onRecenter={() => {
            if (map && userLocation) {
              map.panTo(userLocation);
              map.setZoom(16);
            }
          }}
          onCheckInStop={onQuickCheckInStop}
          onClose={() => setNavigating(false)}
        />
      )}

      {/* Interactive Area Selection Prompt Bar */}
      {canUseAreaSelector && areaMode !== 'off' && (
        <div className="border-b border-sky-200 bg-sky-50 px-4 py-2.5 text-xs text-sky-950 flex flex-wrap items-center justify-between gap-3">
          <div>
            {areaMode === 'polygon' && polygonVertices.length < 3 && (
              <span>
                Click <strong>{3 - polygonVertices.length} more</strong> points on the map to outline your territory polygon ({polygonVertices.length} placed).
              </span>
            )}
            {areaMode === 'polygon' && polygonVertices.length >= 3 && (
              <span>
                Polygon zone ({polygonVertices.length} vertices):{' '}
                <strong className="font-mono tabular-nums">{areaSelectionResult.available.length}</strong> unassigned contacts inside
                {areaSelectionResult.duplicatesInProject.length > 0 && (
                  <span className="ml-1 text-amber-800">
                    ({areaSelectionResult.duplicatesInProject.length} skipped — already in project)
                  </span>
                )}
              </span>
            )}
            {areaMode === 'radius' && !radiusCenter && (
              <span>Click anywhere on the map to place the {radiusMiles} mi radius center.</span>
            )}
            {areaMode === 'radius' && radiusCenter && (
              <span>
                Radius zone ({radiusMiles} mi):{' '}
                <strong className="font-mono tabular-nums">{areaSelectionResult.available.length}</strong> unassigned contacts inside
                {areaSelectionResult.duplicatesInProject.length > 0 && (
                  <span className="ml-1 text-amber-800">
                    ({areaSelectionResult.duplicatesInProject.length} skipped — already in project)
                  </span>
                )}
              </span>
            )}
          </div>

          {areaSelectionResult.available.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={areaLabel}
                onChange={(e) => setAreaLabel(e.target.value)}
                placeholder="Zone name"
                aria-label="Selected area label"
                className="min-h-[32px] w-32 rounded border border-sky-300 bg-white px-2.5 py-1 text-xs text-slate-900"
              />
              <button
                type="button"
                disabled={areaBusy}
                onClick={async () => {
                  setAreaBusy(true);
                  await onAddAreaContactsToRoute(areaSelectionResult.available, areaLabel);
                  setAreaBusy(false);
                  clearAreaSelection();
                }}
                className="min-h-[32px] inline-flex items-center gap-1 rounded bg-slate-900 px-3 py-1 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add {areaSelectionResult.available.length} to Route</span>
              </button>
              <button
                type="button"
                disabled={areaBusy}
                onClick={async () => {
                  setAreaBusy(true);
                  await onCreateNewRouteFromArea(areaSelectionResult.available, areaLabel);
                  setAreaBusy(false);
                  clearAreaSelection();
                }}
                className="min-h-[32px] inline-flex items-center gap-1 rounded border border-slate-900 bg-white px-3 py-1 text-xs font-medium text-slate-900 hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>New Route from Area</span>
              </button>
              {onAutoDivideArea && areaSelectionResult.available.length >= 2 && (
                <button
                  type="button"
                  disabled={areaBusy}
                  onClick={() => {
                    onAutoDivideArea(areaSelectionResult.available, areaLabel);
                    clearAreaSelection();
                  }}
                  className="min-h-[32px] inline-flex items-center gap-1 rounded border border-sky-700 bg-sky-700 px-3 py-1 text-xs font-medium text-white hover:bg-sky-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Split className="h-3 w-3" aria-hidden="true" />
                  <span>Auto-Divide Area</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {routeError && (
        <div role="alert" className="border-b border-red-200 bg-red-50 px-4 py-2 text-xs text-red-800">
          {routeError}
        </div>
      )}

      {/* Explicit-height Google Map Container (mobile-friendly + full-bleed on desktop split pane) */}
      <div
        className={`relative w-full ${
          fullHeight ? 'h-[360px] lg:flex-1 lg:min-h-[480px]' : 'h-[320px] sm:h-[420px] lg:h-[500px]'
        }`}
      >
        <GoogleMap
          mapId="DEMO_MAP_ID"
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          defaultCenter={defaultCenter}
          defaultZoom={12}
          gestureHandling="greedy"
          disableDefaultUI={false}
          streetViewControl={false}
          onClick={(e) => {
            if (!canUseAreaSelector) return;
            const latLng = e.detail.latLng;
            if (!latLng || areaMode === 'off') return;
            if (areaMode === 'polygon') {
              setPolygonVertices((prev) => [...prev, { lat: latLng.lat, lng: latLng.lng }]);
            } else if (areaMode === 'radius') {
              setRadiusCenter({ lat: latLng.lat, lng: latLng.lng });
            }
          }}
        >
          {/* Optional Custom Start Location Pin */}
          {startLocation && (
            <AdvancedMarker
              position={{ lat: startLocation.lat, lng: startLocation.lng }}
              title={`Start: ${startLocation.label}`}
            >
              <div className="flex h-7 items-center gap-1 rounded-full border-2 border-white bg-[#005147] px-2.5 text-[11px] font-bold text-white shadow-md">
                <span>START</span>
              </div>
            </AdvancedMarker>
          )}

          {/* Saved Contact List Pins (shown faintly when in Area Selector mode so user can see territories) */}
          {canUseAreaSelector && areaMode !== 'off' &&
            savedAddresses.map((addr) => {
              const isInside = areaSelectionResult.inside.some((a) => a.id === addr.id);
              const isAlreadyInProject = Boolean(projectAssignedMap[addr.normalizedKey]);
              return (
                <AdvancedMarker
                  key={`addr_${addr.id}`}
                  position={{ lat: addr.lat, lng: addr.lng }}
                  title={`${addr.label} — ${addr.formattedAddress}`}
                >
                  <div
                    className={`h-3.5 w-3.5 rounded-full border-2 shadow-xs transition-transform ${
                      isAlreadyInProject
                        ? 'border-amber-700 bg-amber-300'
                        : isInside
                        ? 'scale-125 border-white bg-teal-600'
                        : 'border-white bg-slate-400'
                    }`}
                  />
                </AdvancedMarker>
              );
            })}

          {/* Live User GPS Marker (clean solid dot with crisp border and translucent ring) */}
          {userLocation && (
            <AdvancedMarker position={userLocation} title="My Live Location">
              <div className="flex h-5 w-5 items-center justify-center rounded-full bg-sky-500/25">
                <div className="h-3.5 w-3.5 rounded-full border-2 border-white bg-sky-600 shadow-sm" />
              </div>
            </AdvancedMarker>
          )}

          {/* Active Turn Indicator Marker */}
          {navigating && currentHighlightedStep?.startLocation && (
            <AdvancedMarker
              position={currentHighlightedStep.startLocation}
              title={currentHighlightedStep.instructions}
            >
              <div className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-[#0D7A6B] text-white shadow-md">
                <Navigation className="h-3 w-3" aria-hidden="true" />
              </div>
            </AdvancedMarker>
          )}

          {/* Active Route Stop Markers */}
          {stops.map((stop, idx) => (
            <AdvancedMarker
              key={stop.id}
              position={{ lat: stop.lat, lng: stop.lng }}
              onClick={() => setSelectedStopId(stop.id)}
              title={`${idx + 1}. ${stop.label}`}
            >
              <div
                className={`flex h-7 min-w-[28px] items-center justify-center rounded-full border-2 border-white px-1.5 font-mono text-xs font-semibold text-white shadow-md cursor-pointer ${
                  stop.checkedIn ? 'bg-emerald-600' : 'bg-slate-900'
                }`}
              >
                {stop.checkedIn ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : idx + 1}
              </div>
            </AdvancedMarker>
          ))}

          {selectedStop && (
            <InfoWindow
              position={{ lat: selectedStop.lat, lng: selectedStop.lng }}
              onCloseClick={() => setSelectedStopId(null)}
            >
              <div className="max-w-[240px] p-1 text-slate-900">
                <p className="text-xs font-semibold">{selectedStop.label}</p>
                <p className="mt-0.5 text-[11px] text-slate-600">{selectedStop.address}</p>
                {selectedStop.gateCode && (
                  <p className="mt-1.5 rounded bg-amber-100 px-2 py-1 font-mono text-xs font-bold text-amber-950">
                    Code: #{selectedStop.gateCode}
                  </p>
                )}
                <p className="mt-1 font-mono text-[11px] text-slate-500 tabular-nums">
                  Service time: {selectedStop.serviceMinutes ?? 5} min
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      handleNavigateFromMyLocation(selectedStop);
                      setSelectedStopId(null);
                    }}
                    className="rounded border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-semibold text-[#1D63ED] hover:bg-blue-100 cursor-pointer"
                  >
                    Directions Here
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onQuickCheckInStop(selectedStop);
                      setSelectedStopId(null);
                    }}
                    className="rounded bg-[#1D63ED] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#1552CC] cursor-pointer"
                  >
                    {selectedStop.checkedIn ? 'Update' : 'Mark Down'}
                  </button>
                </div>
              </div>
            </InfoWindow>
          )}
        </GoogleMap>
      </div>

      {/* Built-In Turn-by-Turn Directions Panel */}
      {showDirections && (
        <BuiltInDirectionsPanel
          legs={activeLegs}
          stops={stops}
          travelMode={travelMode}
          navigating={navigating}
          activeLegIndex={activeLegIndex}
          activeStepIndex={activeStepIndex}
          expandedLegIndex={expandedLegIndex}
          gpsRouteTargetStopId={gpsRouteTargetStopId}
          gpsBusy={gpsBusy}
          gpsError={gpsError}
          onExpandLeg={setExpandedLegIndex}
          onSelectStep={handleSelectStep}
          onStartNavigation={handleStartNavigation}
          onNavigateFromMyLocation={handleNavigateFromMyLocation}
          onClearGpsRoute={handleClearGpsRoute}
          onCheckInStop={onQuickCheckInStop}
        />
      )}
    </div>
  );
}
