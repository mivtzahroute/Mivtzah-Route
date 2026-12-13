import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AdvancedMarker,
  Map as GoogleMap,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  ACCESS_TAG_LABELS,
  RoutePlan,
  RouteStop,
} from '../types/app';
import { checkMapsQuotaError } from '../lib/mapsHelpers';
import {
  DirectionLeg,
  extractDirectionsFromRoute,
  formatDistanceImperial as formatStepDistance,
  formatDurationShort as formatStepDuration,
  LatLngPoint,
  ManeuverIcon,
} from './BuiltInDirectionsPanel';
import { EditableText } from './AdminEditable';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Home,
  KeyRound,
  ListChecks,
  LocateFixed,
  Navigation,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';

interface DriveModeViewProps {
  route: RoutePlan;
  stops: RouteStop[];
  isVolunteerMode?: boolean;
  defaultServiceMinutes?: number;
  onOpenCheckIn: (stop: RouteStop) => void;
  onQuickMarkDone?: (stop: RouteStop) => Promise<void>;
  onExit?: () => void;
}

function formatClockFromNow(offsetSeconds: number): string {
  const dt = new Date(Date.now() + Math.max(0, offsetSeconds) * 1000);
  return dt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function formatDurationCompact(seconds: number): string {
  if (!seconds || seconds <= 0) return '0m';
  const mins = Math.round(seconds / 60);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${m}m` : `${m} min`;
}

export function DriveModeView({
  route,
  stops,
  isVolunteerMode = false,
  defaultServiceMinutes = 5,
  onOpenCheckIn,
  onQuickMarkDone,
  onExit,
}: DriveModeViewProps) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');

  const polylineRef = useRef<google.maps.Polyline[]>([]);
  const activeStepLineRef = useRef<google.maps.Polyline | null>(null);
  const gpsWatchIdRef = useRef<number | null>(null);
  const lastComputedKeyRef = useRef<string>('');

  // 'list' = Clean Stop Timeline (no map, vertical timeline with ETA times + sticky green START ROUTE bar)
  // 'driving' = Full-bleed Turn-by-Turn Driving Screen (floating blue turn banner + Then pill + live map + floating right controls + white bottom ETA/action card!)
  const [viewMode, setViewMode] = useState<'list' | 'driving'>('list');

  const [currentStopIdx, setCurrentStopIdx] = useState<number>(() => {
    const firstPending = stops.findIndex((s) => !s.checkedIn);
    return firstPending >= 0 ? firstPending : 0;
  });

  // Reset cleanly on route change
  useEffect(() => {
    lastComputedKeyRef.current = '';
    setViewMode('list');
    const firstPending = stops.findIndex((s) => !s.checkedIn);
    setCurrentStopIdx(firstPending >= 0 ? firstPending : 0);
    setLeg(null);
    setActiveStepIdx(0);
    setRouteError(null);
  }, [route.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (stops.length > 0 && currentStopIdx >= stops.length) {
      setCurrentStopIdx(stops.length - 1);
    }
  }, [stops.length, currentStopIdx]);

  const currentStop = stops[currentStopIdx] ?? null;
  const previousStop = currentStopIdx > 0 ? stops[currentStopIdx - 1] : null;
  const completedCount = useMemo(() => stops.filter((s) => s.checkedIn).length, [stops]);

  // Compute per-stop predicted arrival clock times for the timeline list
  const stopEstimatedClocks = useMemo(() => {
    const totalStops = stops.length;
    if (totalStops === 0) return { clocks: [] as string[], endClock: 'Done', totalRemainingSec: 0 };
    const avgDrivePerStop =
      totalStops > 0 ? Math.round((route.durationSeconds || totalStops * 240) / totalStops) : 240;

    let runningSec = 0;
    const clocks = stops.map((s) => {
      if (s.checkedIn) {
        return s.checkedInAt
          ? new Date(s.checkedInAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
          : 'Done';
      }
      runningSec += avgDrivePerStop;
      const arrival = formatClockFromNow(runningSec);
      runningSec += (s.serviceMinutes ?? defaultServiceMinutes ?? 5) * 60;
      return arrival;
    });
    return {
      clocks,
      endClock: runningSec > 0 ? formatClockFromNow(runningSec) : 'Done',
      totalRemainingSec: runningSec,
    };
  }, [stops, route.durationSeconds, defaultServiceMinutes]);

  // Live GPS & turn-by-turn state
  const [userLocation, setUserLocation] = useState<LatLngPoint | null>(null);
  const [gpsTracking, setGpsTracking] = useState<boolean>(false);
  const [gpsBusy, setGpsBusy] = useState<boolean>(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [leg, setLeg] = useState<DirectionLeg | null>(null);
  const [loadingDirections, setLoadingDirections] = useState<boolean>(false);
  const [activeStepIdx, setActiveStepIdx] = useState<number>(0);
  const [showStepsDrawer, setShowStepsDrawer] = useState<boolean>(false);
  const [voiceEnabled, setVoiceEnabled] = useState<boolean>(false);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [quickBusyStopId, setQuickBusyStopId] = useState<string | null>(null);

  const speak = useCallback(
    (text: string) => {
      if (!voiceEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      try {
        window.speechSynthesis.cancel();
        const utt = new SpeechSynthesisUtterance(text.replace(/\n+/g, '. '));
        utt.rate = 1.02;
        window.speechSynthesis.speak(utt);
      } catch {
        // Speech unavailable
      }
    },
    [voiceEnabled]
  );

  useEffect(() => {
    if ((!voiceEnabled || viewMode !== 'driving') && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }, [voiceEnabled, viewMode]);

  // Watch GPS when in Driving Mode
  useEffect(() => {
    if (!gpsTracking || viewMode !== 'driving') {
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

    const id = navigator.geolocation.watchPosition(
      (pos) => {
        setUserLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setGpsError(null);
      },
      (err) => {
        setGpsError(
          err.code === 1
            ? 'Location permission denied. Enable browser location for live GPS guidance.'
            : 'Unable to read GPS location.'
        );
        setGpsTracking(false);
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }
    );
    gpsWatchIdRef.current = id;

    return () => {
      if (gpsWatchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(gpsWatchIdRef.current);
        gpsWatchIdRef.current = null;
      }
    };
  }, [gpsTracking, viewMode]);

  const requestGpsFix = useCallback((showErrors: boolean) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      if (showErrors) setGpsError('Geolocation is unavailable in this browser.');
      return;
    }
    setGpsBusy(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setGpsTracking(true);
        setGpsError(null);
        setGpsBusy(false);
      },
      (err) => {
        setGpsBusy(false);
        if (showErrors) {
          setGpsError(
            err.code === 1
              ? 'Location access denied. Showing route from previous stop when available.'
              : 'Could not determine GPS location.'
          );
        }
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }, []);

  useEffect(() => {
    if (viewMode === 'driving' && !userLocation) {
      requestGpsFix(false);
    }
  }, [viewMode, userLocation, requestGpsFix]);

  // Compute separate turn-by-turn directions + blue polyline for the active person in Driving Mode
  const originPoint: LatLngPoint | null = useMemo(() => {
    if (userLocation) return userLocation;
    if (previousStop) return { lat: previousStop.lat, lng: previousStop.lng };
    return null;
  }, [userLocation, previousStop]);

  const originLabel = userLocation
    ? 'My Location'
    : previousStop
    ? previousStop.label
    : 'Start';

  const routeKey =
    viewMode === 'driving' && currentStop
      ? `${currentStop.id}:${currentStop.lat.toFixed(5)},${currentStop.lng.toFixed(5)}::${
          originPoint ? `${originPoint.lat.toFixed(4)},${originPoint.lng.toFixed(4)}` : 'none'
        }::${route.travelMode}`
      : '';

  useEffect(() => {
    if (viewMode !== 'driving' || !currentStop) return;

    if (!originPoint || !routesLib) {
      polylineRef.current.forEach((p) => p.setMap(null));
      polylineRef.current = [];
      setLeg(null);
      setActiveStepIdx(0);
      setLoadingDirections(false);
      if (map) {
        map.panTo({ lat: currentStop.lat, lng: currentStop.lng });
        map.setZoom(15);
      }
      return;
    }

    if (lastComputedKeyRef.current === routeKey) return;
    lastComputedKeyRef.current = routeKey;

    let cancelled = false;
    setLoadingDirections(true);
    setRouteError(null);

    const request: google.maps.routes.ComputeRoutesRequest = {
      origin: originPoint,
      destination: { lat: currentStop.lat, lng: currentStop.lng },
      travelMode: (route.travelMode || 'DRIVING') as google.maps.TravelMode,
      ...(route.travelMode === 'DRIVING'
        ? { routingPreference: 'TRAFFIC_AWARE' as google.maps.routes.RoutingPreference }
        : {}),
      fields: ['path', 'distanceMeters', 'durationMillis', 'viewport', 'legs'],
    };

    routesLib.Route.computeRoutes(request)
      .then((res) => {
        if (cancelled) return;
        const primary = res.routes?.[0];
        polylineRef.current.forEach((p) => p.setMap(null));
        polylineRef.current = [];

        if (!primary) {
          setLeg(null);
          setRouteError('No drivable route found to this address.');
          if (map) map.panTo({ lat: currentStop.lat, lng: currentStop.lng });
          return;
        }

        if (map) {
          const lines = primary.createPolylines();
          lines.forEach((p: google.maps.Polyline) => {
            p.setOptions({
              strokeColor: '#3955B8',
              strokeOpacity: 0.94,
              strokeWeight: 6,
            });
            p.setMap(map);
          });
          polylineRef.current = lines;
          if (primary.viewport) {
            map.fitBounds(primary.viewport, { top: 110, bottom: 180, left: 40, right: 60 });
          }
        }

        const extracted = extractDirectionsFromRoute(primary, [currentStop], {
          customOriginLabel: originLabel,
          customOriginAddress: userLocation ? 'Current GPS' : previousStop?.address,
          targetStopOverride: currentStop,
        });
        const nextLeg = extracted[0] ?? null;
        setLeg(nextLeg);
        setActiveStepIdx(0);
        if (nextLeg?.steps[0]) {
          speak(nextLeg.steps[0].instructions);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        checkMapsQuotaError(err);
        setRouteError(err instanceof Error ? err.message : 'Unable to compute directions.');
      })
      .finally(() => {
        if (!cancelled) setLoadingDirections(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    viewMode,
    map,
    routesLib,
    currentStop,
    originPoint,
    originLabel,
    previousStop?.address,
    route.travelMode,
    routeKey,
    speak,
    userLocation,
  ]);

  // Highlight active turn segment on map
  const activeStep = leg?.steps[activeStepIdx] ?? null;
  const nextStep = leg?.steps[activeStepIdx + 1] ?? null;

  useEffect(() => {
    activeStepLineRef.current?.setMap(null);
    activeStepLineRef.current = null;
    if (viewMode !== 'driving' || !map || !activeStep) return;

    const pts =
      activeStep.path.length >= 2
        ? activeStep.path
        : activeStep.startLocation && activeStep.endLocation
        ? [activeStep.startLocation, activeStep.endLocation]
        : [];
    if (pts.length >= 2) {
      const line = new google.maps.Polyline({
        path: pts,
        strokeColor: '#1D4ED8',
        strokeOpacity: 1,
        strokeWeight: 7,
        zIndex: 30,
      });
      line.setMap(map);
      activeStepLineRef.current = line;
    }
  }, [viewMode, map, activeStep]);

  // Cleanup polylines, GPS, speech
  useEffect(() => {
    return () => {
      polylineRef.current.forEach((p) => p.setMap(null));
      activeStepLineRef.current?.setMap(null);
      if (gpsWatchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(gpsWatchIdRef.current);
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  function enterDrivingAt(index: number) {
    const safeIdx = Math.max(0, Math.min(stops.length - 1, index));
    lastComputedKeyRef.current = '';
    setCurrentStopIdx(safeIdx);
    setActiveStepIdx(0);
    setLeg(null);
    setShowStepsDrawer(false);
    setRouteError(null);
    setViewMode('driving');
  }

  function goToStop(nextIndex: number) {
    if (nextIndex < 0 || nextIndex >= stops.length) return;
    lastComputedKeyRef.current = '';
    setCurrentStopIdx(nextIndex);
    setActiveStepIdx(0);
    setLeg(null);
    setShowStepsDrawer(false);
    setRouteError(null);
  }

  function advanceToNextPerson() {
    if (currentStopIdx + 1 < stops.length) {
      goToStop(currentStopIdx + 1);
    } else {
      const nextUnchecked = stops.findIndex((s, i) => i !== currentStopIdx && !s.checkedIn);
      if (nextUnchecked >= 0) {
        goToStop(nextUnchecked);
      }
    }
  }

  async function handleQuickDone(stop: RouteStop, advanceAfter: boolean) {
    if (!onQuickMarkDone) return;
    setQuickBusyStopId(stop.id);
    try {
      await onQuickMarkDone(stop);
      if (advanceAfter) advanceToNextPerson();
    } finally {
      setQuickBusyStopId(null);
    }
  }

  const allDone = stops.length > 0 && completedCount >= stops.length;
  const firstPendingIdx = useMemo(() => {
    const idx = stops.findIndex((s) => !s.checkedIn);
    return idx >= 0 ? idx : 0;
  }, [stops]);
  const distanceMiles = (route.distanceMeters ?? 0) / 1609.344;

  if (stops.length === 0) {
    return (
      <div className="mx-auto max-w-md px-4 py-12 text-center space-y-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-xs space-y-3">
          <ListChecks className="mx-auto h-8 w-8 text-slate-400" aria-hidden="true" />
          <h2 className="font-display text-base font-bold text-slate-900">{route.title}</h2>
          <p className="text-xs text-slate-600">
            <EditableText textKey="drive_empty_stops" defaultText="No stops on this route yet." />
          </p>
          {onExit && !isVolunteerMode && (
            <button
              type="button"
              onClick={onExit}
              className="min-h-[38px] rounded-full bg-[#0D7A6B] px-5 py-2 text-xs font-semibold text-white hover:bg-[#0A6357] cursor-pointer"
            >
              <EditableText textKey="drive_back_create_btn" defaultText="Back to Create Route" />
            </button>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // STAGE 1: CLEAN STOP TIMELINE LIST (NO MAP) + STICKY GREEN START ROUTE BAR
  // Matches Screen 1 of the reference driving mockup!
  // =========================================================================
  if (viewMode === 'list') {
    return (
      <div className="mx-auto max-w-2xl flex flex-col min-h-[calc(100vh-64px)] bg-white sm:my-4 sm:rounded-2xl sm:border sm:border-slate-200 sm:shadow-sm overflow-hidden">
        {/* Compact Top Metrics Strip */}
        <div className="border-b border-slate-200 bg-white px-4 py-3.5 flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="font-display text-base sm:text-lg font-bold text-slate-900 truncate">
              {route.title}
            </h1>
            <p className="mt-0.5 text-xs text-slate-500 font-mono tabular-nums">
              {completedCount}/{stops.length} stops complete · {distanceMiles.toFixed(1)} mi ·{' '}
              {formatDurationCompact(stopEstimatedClocks.totalRemainingSec)}
            </p>
          </div>
          {!isVolunteerMode && onExit && (
            <button
              type="button"
              onClick={onExit}
              className="min-h-[34px] rounded-full border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <EditableText textKey="drive_edit_route_btn" defaultText="Edit Route" />
            </button>
          )}
        </div>

        {/* Vertical Timeline Stop List (No Map!) */}
        <div className="flex-1 divide-y divide-slate-100 overflow-y-auto">
          {/* Start Row */}
          <div className="flex items-start justify-between gap-3 px-4 py-3 bg-slate-50/60">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-blue-100 text-[#3955B8]">
                <Home className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              <div>
                <p className="text-xs font-bold text-slate-900">
                  <EditableText textKey="drive_start_label" defaultText="Start" />
                </p>
                <p className="text-[11px] text-slate-500">
                  <EditableText textKey="drive_start_sub" defaultText="Current GPS or Stop #1" />
                </p>
              </div>
            </div>
            <div className="text-right shrink-0">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                <EditableText textKey="drive_start_time_label" defaultText="Start Time" />
              </p>
              <p className="font-mono text-xs font-semibold text-slate-700 tabular-nums">
                {formatClockFromNow(0)}
              </p>
            </div>
          </div>

          {stops.map((stop, idx) => (
            <div
              key={stop.id}
              className={`px-4 py-3.5 transition-colors ${
                stop.checkedIn ? 'bg-emerald-50/35' : 'hover:bg-slate-50'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <div className="flex flex-col items-center">
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-xs font-bold ${
                        stop.checkedIn
                          ? 'bg-[#7CB342] text-white'
                          : 'bg-blue-50 text-[#3955B8] border border-blue-200'
                      }`}
                    >
                      {stop.checkedIn ? (
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        idx + 1
                      )}
                    </span>
                  </div>

                  <div className="min-w-0 flex-1">
                    <p
                      className={`text-sm font-semibold leading-snug ${
                        stop.checkedIn ? 'text-slate-500 line-through' : 'text-slate-900'
                      }`}
                    >
                      {stop.label}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 truncate">{stop.address}</p>

                    {(stop.gateCode || (stop.accessTag && stop.accessTag !== 'none')) && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        {stop.gateCode && (
                          <span className="inline-flex items-center gap-1 rounded bg-amber-100 border border-amber-300 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-950">
                            <KeyRound className="h-3 w-3 text-amber-700" aria-hidden="true" />
                            Code #{stop.gateCode}
                          </span>
                        )}
                        {stop.accessTag && stop.accessTag !== 'none' && (
                          <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-900">
                            {ACCESS_TAG_LABELS[stop.accessTag]}
                          </span>
                        )}
                      </div>
                    )}

                    <div className="mt-2 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => enterDrivingAt(idx)}
                        className="min-h-[30px] inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-[#3955B8] hover:bg-blue-100 cursor-pointer"
                      >
                        <Navigation className="h-3 w-3" aria-hidden="true" />
                        <EditableText textKey="drive_nav_btn" defaultText="Navigate" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenCheckIn(stop)}
                        className={`min-h-[30px] inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                          stop.checkedIn
                            ? 'border border-emerald-300 bg-emerald-50 text-emerald-800'
                            : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        <span>{stop.checkedIn ? 'Update Status' : 'Check In'}</span>
                      </button>
                    </div>
                  </div>
                </div>

                <span className="font-mono text-xs font-semibold text-slate-600 tabular-nums shrink-0">
                  {stopEstimatedClocks.clocks[idx]}
                </span>
              </div>
            </div>
          ))}
        </div>

        {/* Bottom Predicted End Time + Bold Green START ROUTE Bar (matches Screenshot 1!) */}
        <div className="sticky bottom-0 border-t border-slate-200 bg-white">
          <div className="px-4 py-1.5 text-center text-[11px] font-medium text-slate-500 font-mono tabular-nums">
            {allDone
              ? `All ${stops.length} stops completed!`
              : `Predicted Route End Time ${stopEstimatedClocks.endClock}`}
          </div>
          <button
            type="button"
            onClick={() => enterDrivingAt(firstPendingIdx)}
            className="w-full min-h-[54px] bg-[#7CB342] hover:bg-[#689F38] px-4 py-3.5 text-sm font-bold uppercase tracking-wider text-white transition-colors cursor-pointer"
          >
            {allDone ? (
              <EditableText textKey="drive_review_btn" defaultText="Review Route in Driving Mode" />
            ) : completedCount > 0 ? (
              `Continue Driving Mode (Stop ${firstPendingIdx + 1})`
            ) : (
              <EditableText textKey="drive_start_mode_btn" defaultText="Start Driving Mode" />
            )}
          </button>
        </div>
      </div>
    );
  }

  // =========================================================================
  // STAGE 2: ACTIVE DRIVING MODE — MATCHES SCREEN 2 OF DRIVING MOCKUP!
  // Floating royal-blue turn banner + "Then" pill + Full live single-person map
  // + floating right voice/recenter buttons + floating white ETA bottom sheet
  // with Back, Check In, Quick Done & Next Person!
  // =========================================================================
  if (!currentStop) return null;

  const etaClock = leg
    ? formatClockFromNow(leg.durationSeconds)
    : stopEstimatedClocks.clocks[currentStopIdx] || '--';

  return (
    <div className="mx-auto max-w-2xl flex flex-col min-h-[calc(100vh-64px)] sm:my-4 sm:rounded-2xl sm:border sm:border-slate-200 sm:shadow-md overflow-hidden bg-slate-100">
      {/* Live Map + Floating Blue Turn Banner + Floating Right Controls */}
      <div className="relative flex-1 min-h-[380px] sm:min-h-[460px] w-full">
        <GoogleMap
          mapId="DEMO_MAP_ID"
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          defaultCenter={{ lat: currentStop.lat, lng: currentStop.lng }}
          defaultZoom={14}
          gestureHandling="greedy"
          disableDefaultUI={true}
        >
          {userLocation && (
            <AdvancedMarker position={userLocation} title="My Location">
              <div className="flex h-6 w-6 items-center justify-center rounded-full bg-orange-500/25">
                <div className="h-4 w-4 rounded-full border-2 border-white bg-orange-500 shadow-md" />
              </div>
            </AdvancedMarker>
          )}

          {previousStop && !userLocation && (
            <AdvancedMarker
              position={{ lat: previousStop.lat, lng: previousStop.lng }}
              title={`Previous: ${previousStop.label}`}
            >
              <div className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-slate-600 font-mono text-[10px] font-bold text-white shadow">
                {currentStopIdx}
              </div>
            </AdvancedMarker>
          )}

          <AdvancedMarker
            position={{ lat: currentStop.lat, lng: currentStop.lng }}
            title={currentStop.label}
          >
            <div
              className={`flex h-9 min-w-[36px] items-center justify-center rounded-lg border-2 border-white px-2 font-mono text-sm font-bold text-white shadow-lg ${
                currentStop.checkedIn ? 'bg-[#7CB342]' : 'bg-orange-500'
              }`}
            >
              {currentStopIdx + 1}
            </div>
          </AdvancedMarker>
        </GoogleMap>

        {/* FLOATING TOP BLUE TURN BANNER + "THEN" PILL (Matches Screenshot 1 Center!) */}
        <div className="absolute top-3 inset-x-3 z-20 space-y-1.5 pointer-events-auto">
          {activeStep ? (
            <>
              <div className="rounded-xl bg-[#3955B8] text-white shadow-lg px-3.5 py-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex flex-col items-center shrink-0 min-w-[46px]">
                    <ManeuverIcon maneuver={activeStep.maneuver} className="h-7 w-7 text-white" />
                    <span className="mt-0.5 font-mono text-[11px] font-bold text-blue-100 tabular-nums">
                      {formatStepDistance(activeStep.distanceMeters)}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <p className="text-base sm:text-lg font-bold leading-tight line-clamp-2">
                      {activeStep.instructions}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={activeStepIdx === 0}
                    onClick={() => {
                      const prev = Math.max(0, activeStepIdx - 1);
                      setActiveStepIdx(prev);
                      const s = leg?.steps[prev];
                      if (s?.startLocation && map) {
                        map.panTo(s.startLocation);
                        map.setZoom(16);
                      }
                      if (s) speak(s.instructions);
                    }}
                    aria-label="Previous turn"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-white/15 text-white hover:bg-white/25 disabled:opacity-35 cursor-pointer"
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={!leg || activeStepIdx + 1 >= leg.steps.length}
                    onClick={() => {
                      if (!leg) return;
                      const next = Math.min(leg.steps.length - 1, activeStepIdx + 1);
                      setActiveStepIdx(next);
                      const s = leg.steps[next];
                      if (s?.startLocation && map) {
                        map.panTo(s.startLocation);
                        map.setZoom(16);
                      }
                      if (s) speak(s.instructions);
                    }}
                    aria-label="Next turn"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-white/15 text-white hover:bg-white/25 disabled:opacity-35 cursor-pointer"
                  >
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {nextStep && (
                <div className="inline-flex items-center gap-1.5 rounded-lg bg-[#2B4399] px-3 py-1.5 text-xs font-semibold text-white shadow-md max-w-[90%]">
                  <span className="text-blue-200">Then</span>
                  <ManeuverIcon maneuver={nextStep.maneuver} className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{nextStep.instructions}</span>
                </div>
              )}
            </>
          ) : (
            <div className="rounded-xl bg-[#3955B8] text-white shadow-lg px-3.5 py-3 flex items-center justify-between gap-2 text-xs">
              <span className="font-medium">
                {loadingDirections || gpsBusy
                  ? `Calculating turn-by-turn to ${currentStop.label}...`
                  : `Tap GPS for live turn-by-turn to ${currentStop.label}`}
              </span>
              <button
                type="button"
                onClick={() => requestGpsFix(true)}
                className="rounded-lg bg-white/20 px-3 py-1.5 font-semibold text-white hover:bg-white/30 cursor-pointer shrink-0"
              >
                Use GPS
              </button>
            </div>
          )}

          {(gpsError || routeError) && (
            <div className="rounded-lg bg-amber-50 border border-amber-300 px-3 py-1.5 text-[11px] font-medium text-amber-950 shadow-sm">
              {gpsError || routeError}
            </div>
          )}
        </div>

        {/* FLOATING RIGHT-SIDE ROUND MAP BUTTONS (Voice, GPS, Recenter — Matches Screenshot 1 Center!) */}
        <div className="absolute right-3 top-1/2 -translate-y-1/2 z-20 flex flex-col gap-2">
          <button
            type="button"
            onClick={() => setVoiceEnabled((prev) => !prev)}
            aria-label={voiceEnabled ? 'Mute voice guidance' : 'Enable voice guidance'}
            className={`inline-flex h-11 w-11 items-center justify-center rounded-full shadow-md border cursor-pointer ${
              voiceEnabled
                ? 'bg-[#3955B8] border-[#3955B8] text-white'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {voiceEnabled ? (
              <Volume2 className="h-5 w-5" aria-hidden="true" />
            ) : (
              <VolumeX className="h-5 w-5" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={() => requestGpsFix(true)}
            aria-label="Enable live GPS"
            className={`inline-flex h-11 w-11 items-center justify-center rounded-full shadow-md border cursor-pointer ${
              gpsTracking
                ? 'bg-emerald-600 border-emerald-600 text-white'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <LocateFixed className="h-5 w-5" aria-hidden="true" />
          </button>

          {map && (
            <button
              type="button"
              onClick={() => {
                const target = userLocation ?? { lat: currentStop.lat, lng: currentStop.lng };
                map.panTo(target);
                map.setZoom(16);
              }}
              aria-label="Recenter map"
              className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-white border border-slate-200 text-slate-700 shadow-md hover:bg-slate-50 cursor-pointer"
            >
              <Crosshair className="h-5 w-5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* BOTTOM WHITE NAVIGATION & PERSON SHEET (Matches Screenshot 1 Center + Screenshot 2 Card!) */}
      <div className="bg-white border-t border-slate-200 shadow-[0_-6px_20px_rgba(15,23,42,0.08)] px-4 pt-3.5 pb-4 space-y-3">
        {/* Top Row: Expand Steps | Big ETA Clock + Duration/Miles | Close to Stop List */}
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowStepsDrawer((prev) => !prev)}
            aria-label="Toggle turn-by-turn steps list"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 cursor-pointer shrink-0"
          >
            <ChevronDown
              className={`h-4 w-4 transition-transform ${showStepsDrawer ? 'rotate-180' : ''}`}
              aria-hidden="true"
            />
          </button>

          <div className="text-center min-w-0">
            <p className="font-display text-2xl font-bold text-slate-900 leading-none tabular-nums">
              {etaClock}
            </p>
            <p className="mt-1 font-mono text-xs text-slate-500 tabular-nums">
              {leg
                ? `${formatStepDuration(leg.durationSeconds)} · ${formatStepDistance(leg.distanceMeters)}`
                : `Stop ${currentStopIdx + 1} of ${stops.length}`}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setViewMode('list')}
            aria-label="Close driving mode to stop list"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Collapsible Turn-by-Turn Steps Drawer */}
        {showStepsDrawer && leg && leg.steps.length > 0 && (
          <ol className="divide-y divide-slate-100 rounded-xl border border-slate-200 max-h-[180px] overflow-y-auto">
            {leg.steps.map((step, idx) => (
              <li key={idx}>
                <button
                  type="button"
                  onClick={() => {
                    setActiveStepIdx(idx);
                    if (step.startLocation && map) {
                      map.panTo(step.startLocation);
                      map.setZoom(16);
                    }
                    speak(step.instructions);
                  }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 text-left text-xs cursor-pointer ${
                    idx === activeStepIdx ? 'bg-blue-50 font-semibold text-slate-900' : 'text-slate-700'
                  }`}
                >
                  <ManeuverIcon maneuver={step.maneuver} className="h-4 w-4 shrink-0 text-[#3955B8]" />
                  <span className="flex-1 truncate">{step.instructions}</span>
                  <span className="font-mono text-[10px] text-slate-500 shrink-0">
                    {formatStepDistance(step.distanceMeters)}
                  </span>
                </button>
              </li>
            ))}
          </ol>
        )}

        {/* Active Person Info Row + Bold Gate Code Banner */}
        <div className="border-t border-slate-100 pt-2.5 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-[#3955B8]">
                Person {currentStopIdx + 1} of {stops.length} · {completedCount}/{stops.length} done
              </p>
              <p className="text-base font-bold text-slate-900 truncate">{currentStop.label}</p>
              <p className="text-xs text-slate-500 truncate">{currentStop.address}</p>
            </div>
            {currentStop.checkedIn && (
              <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800 shrink-0">
                Done
              </span>
            )}
          </div>

          {(currentStop.gateCode || (currentStop.accessTag && currentStop.accessTag !== 'none')) && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-amber-950">
                <KeyRound className="h-4 w-4 text-amber-700 shrink-0" aria-hidden="true" />
                <span>
                  {currentStop.gateCode
                    ? `Code to enter building is ${currentStop.gateCode}`
                    : ACCESS_TAG_LABELS[currentStop.accessTag!]}
                </span>
              </span>
              {currentStop.gateCode && (
                <span className="rounded bg-amber-200 px-2 py-0.5 font-mono font-bold text-amber-950">
                  #{currentStop.gateCode}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Action Buttons: Back | Check In | Quick Done & Next Person */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => onOpenCheckIn(currentStop)}
            className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#7CB342] hover:bg-[#689F38] px-4 py-2.5 text-sm font-bold text-white cursor-pointer"
          >
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            <span>{currentStop.checkedIn ? 'Update Visit Status' : 'Check In / Mark Done'}</span>
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={currentStopIdx === 0}
              onClick={() => goToStop(currentStopIdx - 1)}
              className="min-h-[46px] inline-flex items-center justify-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <EditableText textKey="drive_back_btn" defaultText="Back" />
            </button>
            {onQuickMarkDone && !currentStop.checkedIn ? (
              <button
                type="button"
                disabled={quickBusyStopId === currentStop.id}
                onClick={() => void handleQuickDone(currentStop, true)}
                className="min-h-[46px] inline-flex items-center justify-center gap-1 rounded-xl bg-[#0D7A6B] hover:bg-[#0A6357] px-3 py-2 text-xs font-bold text-white disabled:opacity-50 cursor-pointer"
              >
                <span>
                  {quickBusyStopId === currentStop.id ? (
                    '...'
                  ) : (
                    <EditableText textKey="drive_done_next_btn" defaultText="Done & Next" />
                  )}
                </span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                disabled={currentStopIdx + 1 >= stops.length}
                onClick={() => goToStop(currentStopIdx + 1)}
                className="min-h-[46px] inline-flex items-center justify-center gap-1 rounded-xl bg-[#3955B8] hover:bg-[#2E4699] px-3 py-2 text-xs font-bold text-white disabled:opacity-40 cursor-pointer"
              >
                <EditableText textKey="drive_next_person_btn" defaultText="Next Person" />
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
