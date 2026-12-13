import {
  ArrowUp,
  ArrowUpLeft,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CornerUpLeft,
  CornerUpRight,
  Crosshair,
  Flag,
  GitFork,
  GitMerge,
  KeyRound,
  LocateFixed,
  Navigation,
  RotateCcw,
  RotateCw,
  Ship,
  Undo2,
  Redo2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { RouteStop, TravelMode } from '../types/app';

export interface LatLngPoint {
  lat: number;
  lng: number;
}

export interface DirectionStep {
  id: string;
  legIndex: number;
  stepIndex: number;
  maneuver: string;
  instructions: string;
  distanceMeters: number;
  distanceText: string;
  durationSeconds: number;
  durationText: string;
  startLocation: LatLngPoint | null;
  endLocation: LatLngPoint | null;
  path: LatLngPoint[];
}

export interface DirectionLeg {
  index: number;
  fromLabel: string;
  fromAddress: string;
  toLabel: string;
  toAddress: string;
  toStop: RouteStop | null;
  distanceMeters: number;
  distanceText: string;
  durationSeconds: number;
  durationText: string;
  steps: DirectionStep[];
  path: LatLngPoint[];
}

function readLocalizedText(value: unknown): string | null {
  if (typeof value === 'string' && value.trim()) {
    return value.trim();
  }
  if (value && typeof value === 'object' && 'text' in value) {
    const textVal = (value as { text?: unknown }).text;
    if (typeof textVal === 'string' && textVal.trim()) {
      return textVal.trim();
    }
  }
  return null;
}

export function extractLatLng(raw: unknown): LatLngPoint | null {
  if (!raw || typeof raw !== 'object') return null;

  // Google Maps JS SDK LatLng instance
  const asFn = raw as { lat?: unknown; lng?: unknown };
  if (typeof asFn.lat === 'function' && typeof asFn.lng === 'function') {
    const lat = (asFn.lat as () => number)();
    const lng = (asFn.lng as () => number)();
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      return { lat, lng };
    }
  }

  // Plain { lat, lng }
  if (typeof asFn.lat === 'number' && typeof asFn.lng === 'number') {
    if (Number.isFinite(asFn.lat) && Number.isFinite(asFn.lng)) {
      return { lat: asFn.lat, lng: asFn.lng };
    }
  }

  // Nested { latLng: { latitude, longitude } } or { latLng: LatLng }
  const nested = raw as {
    latLng?: unknown;
    location?: unknown;
    latitude?: unknown;
    longitude?: unknown;
  };
  if (typeof nested.latitude === 'number' && typeof nested.longitude === 'number') {
    if (Number.isFinite(nested.latitude) && Number.isFinite(nested.longitude)) {
      return { lat: nested.latitude, lng: nested.longitude };
    }
  }
  if (nested.latLng) {
    return extractLatLng(nested.latLng);
  }
  if (nested.location) {
    return extractLatLng(nested.location);
  }

  return null;
}

function extractPathPoints(rawPath: unknown): LatLngPoint[] {
  if (!Array.isArray(rawPath)) return [];
  const points: LatLngPoint[] = [];
  for (const item of rawPath) {
    const pt = extractLatLng(item);
    if (pt) points.push(pt);
  }
  return points;
}

function parseDurationSeconds(
  durationMillis?: unknown,
  durationString?: unknown
): number {
  if (typeof durationMillis === 'number' && Number.isFinite(durationMillis)) {
    return Math.max(0, Math.round(durationMillis / 1000));
  }
  if (typeof durationString === 'string') {
    const match = durationString.match(/^(\d+(?:\.\d+)?)s$/);
    if (match) {
      return Math.max(0, Math.round(Number(match[1])));
    }
  }
  return 0;
}

export function formatDistanceImperial(meters: number): string {
  if (!Number.isFinite(meters) || meters <= 0) return '0 ft';
  const feet = meters * 3.28084;
  if (feet < 528) {
    const roundedFeet = Math.max(25, Math.round(feet / 25) * 25);
    return `${roundedFeet} ft`;
  }
  const miles = meters / 1609.344;
  return miles < 10 ? `${miles.toFixed(1)} mi` : `${Math.round(miles)} mi`;
}

export function formatDurationShort(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '< 1 min';
  const totalMinutes = Math.max(1, Math.round(seconds / 60));
  if (totalMinutes < 60) {
    return `${totalMinutes} min`;
  }
  const hrs = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return mins > 0 ? `${hrs} hr ${mins} min` : `${hrs} hr`;
}

/**
 * Extracts normalized leg-by-leg & turn-by-turn steps from a Google Maps JS SDK Route object.
 */
export function extractDirectionsFromRoute(
  primaryRoute: unknown,
  stops: RouteStop[],
  options?: {
    customOriginLabel?: string;
    customOriginAddress?: string;
    targetStopOverride?: RouteStop;
  }
): DirectionLeg[] {
  const routeObj = primaryRoute as { legs?: unknown[] } | null | undefined;
  const rawLegs = Array.isArray(routeObj?.legs) ? routeObj.legs : [];
  if (rawLegs.length === 0) return [];

  return rawLegs.map((rawLeg, legIdx) => {
    const leg = rawLeg as {
      distanceMeters?: number;
      durationMillis?: number;
      staticDurationMillis?: number;
      duration?: string;
      staticDuration?: string;
      localizedValues?: {
        distance?: unknown;
        duration?: unknown;
        staticDuration?: unknown;
      };
      steps?: unknown[];
      path?: unknown[];
      startLocation?: unknown;
      endLocation?: unknown;
    };

    const isCustomOriginSingleLeg = Boolean(
      options?.customOriginLabel && options?.targetStopOverride && rawLegs.length === 1
    );

    const fromStop = isCustomOriginSingleLeg ? null : stops[legIdx] ?? null;
    const toStop = isCustomOriginSingleLeg
      ? options?.targetStopOverride ?? null
      : stops[legIdx + 1] ?? null;

    const fromLabel = isCustomOriginSingleLeg
      ? options?.customOriginLabel || 'My Location'
      : fromStop
      ? `${legIdx + 1}. ${fromStop.label}`
      : `Start ${legIdx + 1}`;

    const fromAddress = isCustomOriginSingleLeg
      ? options?.customOriginAddress || 'Current GPS position'
      : fromStop?.address || '';

    const toLabel = toStop
      ? isCustomOriginSingleLeg
        ? toStop.label
        : `${legIdx + 2}. ${toStop.label}`
      : `Destination ${legIdx + 2}`;

    const toAddress = toStop?.address || '';

    const legDistanceMeters = typeof leg.distanceMeters === 'number' ? leg.distanceMeters : 0;
    const legDurationSeconds = parseDurationSeconds(
      leg.durationMillis ?? leg.staticDurationMillis,
      leg.duration ?? leg.staticDuration
    );

    const legDistanceText =
      readLocalizedText(leg.localizedValues?.distance) ??
      formatDistanceImperial(legDistanceMeters);
    const legDurationText =
      readLocalizedText(leg.localizedValues?.duration) ??
      readLocalizedText(leg.localizedValues?.staticDuration) ??
      formatDurationShort(legDurationSeconds);

    const rawSteps = Array.isArray(leg.steps) ? leg.steps : [];
    const steps: DirectionStep[] = rawSteps.map((rawStep, stepIdx) => {
      const step = rawStep as {
        maneuver?: string;
        instructions?: string;
        navigationInstruction?: {
          maneuver?: string;
          instructions?: string;
        };
        distanceMeters?: number;
        staticDurationMillis?: number;
        durationMillis?: number;
        staticDuration?: string;
        duration?: string;
        localizedValues?: {
          distance?: unknown;
          staticDuration?: unknown;
          duration?: unknown;
        };
        startLocation?: unknown;
        endLocation?: unknown;
        path?: unknown[];
      };

      const maneuver =
        step.maneuver ||
        step.navigationInstruction?.maneuver ||
        (stepIdx === 0 ? 'DEPART' : 'STRAIGHT');

      const rawInstructions =
        step.instructions ||
        step.navigationInstruction?.instructions ||
        (stepIdx === 0 ? `Depart toward ${toLabel}` : 'Continue on route');

      const stepDistanceMeters =
        typeof step.distanceMeters === 'number' ? step.distanceMeters : 0;
      const stepDurationSeconds = parseDurationSeconds(
        step.staticDurationMillis ?? step.durationMillis,
        step.staticDuration ?? step.duration
      );

      const stepPath = extractPathPoints(step.path);
      const startLoc =
        extractLatLng(step.startLocation) ?? (stepPath.length > 0 ? stepPath[0] : null);
      const endLoc =
        extractLatLng(step.endLocation) ??
        (stepPath.length > 0 ? stepPath[stepPath.length - 1] : null);

      return {
        id: `leg-${legIdx}-step-${stepIdx}`,
        legIndex: legIdx,
        stepIndex: stepIdx,
        maneuver: String(maneuver).toUpperCase(),
        instructions: String(rawInstructions).trim(),
        distanceMeters: stepDistanceMeters,
        distanceText:
          readLocalizedText(step.localizedValues?.distance) ??
          formatDistanceImperial(stepDistanceMeters),
        durationSeconds: stepDurationSeconds,
        durationText:
          readLocalizedText(step.localizedValues?.staticDuration) ??
          readLocalizedText(step.localizedValues?.duration) ??
          formatDurationShort(stepDurationSeconds),
        startLocation: startLoc,
        endLocation: endLoc,
        path: stepPath,
      };
    });

    // If a leg has steps but lacks an explicit arrival step at the end, keep it clean;
    // otherwise synthesize a single arrival step so every leg is navigable.
    if (steps.length === 0) {
      const startLoc =
        extractLatLng(leg.startLocation) ??
        (fromStop ? { lat: fromStop.lat, lng: fromStop.lng } : null);
      const endLoc =
        extractLatLng(leg.endLocation) ??
        (toStop ? { lat: toStop.lat, lng: toStop.lng } : null);
      steps.push({
        id: `leg-${legIdx}-step-0`,
        legIndex: legIdx,
        stepIndex: 0,
        maneuver: 'DESTINATION',
        instructions: `Proceed directly to ${toLabel}`,
        distanceMeters: legDistanceMeters,
        distanceText: legDistanceText,
        durationSeconds: legDurationSeconds,
        durationText: legDurationText,
        startLocation: startLoc,
        endLocation: endLoc,
        path: startLoc && endLoc ? [startLoc, endLoc] : [],
      });
    }

    const legPath =
      extractPathPoints(leg.path).length > 0
        ? extractPathPoints(leg.path)
        : steps.flatMap((s) => s.path);

    return {
      index: legIdx,
      fromLabel,
      fromAddress,
      toLabel,
      toAddress,
      toStop,
      distanceMeters: legDistanceMeters,
      distanceText: legDistanceText,
      durationSeconds: legDurationSeconds,
      durationText: legDurationText,
      steps,
      path: legPath,
    };
  });
}

export function ManeuverIcon({
  maneuver,
  className = 'h-4 w-4',
}: {
  maneuver: string;
  className?: string;
}) {
  const normalized = maneuver.toUpperCase();
  switch (normalized) {
    case 'TURN_LEFT':
    case 'RAMP_LEFT':
      return <CornerUpLeft className={className} aria-hidden="true" />;
    case 'TURN_RIGHT':
    case 'RAMP_RIGHT':
      return <CornerUpRight className={className} aria-hidden="true" />;
    case 'TURN_SLIGHT_LEFT':
    case 'TURN_SHARP_LEFT':
      return <ArrowUpLeft className={className} aria-hidden="true" />;
    case 'TURN_SLIGHT_RIGHT':
    case 'TURN_SHARP_RIGHT':
      return <ArrowUpRight className={className} aria-hidden="true" />;
    case 'UTURN_LEFT':
      return <Undo2 className={className} aria-hidden="true" />;
    case 'UTURN_RIGHT':
      return <Redo2 className={className} aria-hidden="true" />;
    case 'MERGE':
      return <GitMerge className={className} aria-hidden="true" />;
    case 'FORK_LEFT':
    case 'FORK_RIGHT':
      return <GitFork className={className} aria-hidden="true" />;
    case 'ROUNDABOUT_LEFT':
      return <RotateCcw className={className} aria-hidden="true" />;
    case 'ROUNDABOUT_RIGHT':
      return <RotateCw className={className} aria-hidden="true" />;
    case 'FERRY':
    case 'FERRY_TRAIN':
      return <Ship className={className} aria-hidden="true" />;
    case 'DESTINATION':
      return <Flag className={className} aria-hidden="true" />;
    case 'DEPART':
      return <Navigation className={className} aria-hidden="true" />;
    default:
      return <ArrowUp className={className} aria-hidden="true" />;
  }
}

interface ActiveNavigationBannerProps {
  legs: DirectionLeg[];
  activeLegIndex: number;
  activeStepIndex: number;
  voiceEnabled: boolean;
  gpsTracking: boolean;
  hasUserLocation: boolean;
  isLiveGpsRoute: boolean;
  onPrevStep: () => void;
  onNextStep: () => void;
  onToggleVoice: () => void;
  onToggleGps: () => void;
  onRecenter: () => void;
  onCheckInStop: (stop: RouteStop) => void;
  onClose: () => void;
}

export function ActiveNavigationBanner({
  legs,
  activeLegIndex,
  activeStepIndex,
  voiceEnabled,
  gpsTracking,
  hasUserLocation,
  isLiveGpsRoute,
  onPrevStep,
  onNextStep,
  onToggleVoice,
  onToggleGps,
  onRecenter,
  onCheckInStop,
  onClose,
}: ActiveNavigationBannerProps) {
  const currentLeg = legs[activeLegIndex];
  if (!currentLeg) return null;

  const currentStep = currentLeg.steps[activeStepIndex] ?? currentLeg.steps[0];
  if (!currentStep) return null;

  const nextStepInLeg = currentLeg.steps[activeStepIndex + 1] ?? null;
  const nextLeg = legs[activeLegIndex + 1] ?? null;

  // Remaining distance/duration in current leg from currentStep onward
  let remainingMeters = 0;
  let remainingSeconds = 0;
  for (let i = activeStepIndex; i < currentLeg.steps.length; i += 1) {
    remainingMeters += currentLeg.steps[i].distanceMeters;
    remainingSeconds += currentLeg.steps[i].durationSeconds;
  }

  const isFirstGlobalStep = activeLegIndex === 0 && activeStepIndex === 0;
  const isLastGlobalStep =
    activeLegIndex === legs.length - 1 && activeStepIndex === currentLeg.steps.length - 1;

  const instructionLines = currentStep.instructions
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  const primaryLine = instructionLines[0] || currentStep.instructions;
  const secondaryLine = instructionLines.slice(1).join(' · ');

  return (
    <div className="bg-slate-900 text-white border-b border-slate-800">
      {/* Main Turn Instruction Row */}
      <div className="px-4 py-3 flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0 flex-1">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-sm">
            <ManeuverIcon maneuver={currentStep.maneuver} className="h-6 w-6" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-indigo-300">
              <span className="font-mono font-semibold tabular-nums">
                {isLiveGpsRoute
                  ? 'Live GPS Route'
                  : `Leg ${activeLegIndex + 1}/${legs.length}`}
              </span>
              <span>·</span>
              <span className="truncate">To: {currentLeg.toLabel}</span>
              {currentLeg.toStop?.gateCode && (
                <span className="inline-flex items-center gap-1 rounded bg-amber-400 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-950">
                  <KeyRound className="h-3 w-3" aria-hidden="true" />
                  CODE #{currentLeg.toStop.gateCode}
                </span>
              )}
            </div>
            <p className="mt-0.5 text-sm sm:text-base font-semibold leading-snug text-white">
              {primaryLine}
            </p>
            {secondaryLine && (
              <p className="mt-0.5 text-xs text-slate-300">{secondaryLine}</p>
            )}
          </div>
        </div>

        <div className="text-right shrink-0">
          <p className="font-mono text-base font-bold text-emerald-400 tabular-nums">
            {currentStep.distanceText}
          </p>
          <p className="font-mono text-[11px] text-slate-400 tabular-nums">
            {formatDurationShort(remainingSeconds)} · {formatDistanceImperial(remainingMeters)} left
          </p>
        </div>
      </div>

      {/* Upcoming Turn Preview */}
      <div className="bg-slate-950/70 px-4 py-1.5 flex items-center justify-between gap-2 text-xs text-slate-300 border-t border-slate-800/80">
        <div className="flex items-center gap-2 min-w-0">
          {nextStepInLeg ? (
            <>
              <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 shrink-0">
                Then
              </span>
              <ManeuverIcon maneuver={nextStepInLeg.maneuver} className="h-3.5 w-3.5 text-indigo-400 shrink-0" />
              <span className="truncate">
                {nextStepInLeg.instructions.split('\n')[0]}
              </span>
              <span className="font-mono text-[11px] text-slate-400 tabular-nums shrink-0">
                ({nextStepInLeg.distanceText})
              </span>
            </>
          ) : (
            <>
              <Flag className="h-3.5 w-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
              <span className="truncate text-emerald-300 font-medium">
                Arrive at {currentLeg.toLabel}
                {nextLeg ? ` · Next stop: ${nextLeg.toLabel}` : ' · Final stop'}
              </span>
            </>
          )}
        </div>
        <span className="font-mono text-[11px] text-slate-400 tabular-nums shrink-0">
          Step {activeStepIndex + 1}/{currentLeg.steps.length}
        </span>
      </div>

      {/* Controls Bar */}
      <div className="px-4 py-2 bg-slate-900 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={isFirstGlobalStep}
            onClick={onPrevStep}
            className="min-h-[32px] inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-700 disabled:opacity-40 cursor-pointer"
          >
            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Prev</span>
          </button>
          <button
            type="button"
            disabled={isLastGlobalStep}
            onClick={onNextStep}
            className="min-h-[32px] inline-flex items-center gap-1 rounded bg-indigo-600 px-3 py-1 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-40 cursor-pointer"
          >
            <span>Next Turn</span>
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleVoice}
            aria-label={voiceEnabled ? 'Mute voice guidance' : 'Enable voice guidance'}
            className={`min-h-[32px] inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium cursor-pointer ${
              voiceEnabled
                ? 'bg-emerald-700 text-white hover:bg-emerald-600'
                : 'border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
            }`}
          >
            {voiceEnabled ? (
              <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{voiceEnabled ? 'Voice On' : 'Voice'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleGps}
            className={`min-h-[32px] inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium cursor-pointer ${
              gpsTracking
                ? 'bg-sky-600 text-white hover:bg-sky-500'
                : 'border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
            }`}
          >
            <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{gpsTracking ? 'GPS Live' : 'Track GPS'}</span>
          </button>

          {hasUserLocation && (
            <button
              type="button"
              onClick={onRecenter}
              aria-label="Recenter map on my location"
              className="min-h-[32px] inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-700 cursor-pointer"
            >
              <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Recenter</span>
            </button>
          )}

          {currentLeg.toStop && (
            <button
              type="button"
              onClick={() => onCheckInStop(currentLeg.toStop!)}
              className="min-h-[32px] inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-500 cursor-pointer"
            >
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{currentLeg.toStop.checkedIn ? 'Update Stop' : 'Check In'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label="Exit guided navigation"
            className="min-h-[32px] inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-xs font-medium text-slate-300 hover:bg-slate-700 hover:text-white cursor-pointer"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Exit</span>
          </button>
        </div>
      </div>
    </div>
  );
}

interface BuiltInDirectionsPanelProps {
  legs: DirectionLeg[];
  stops: RouteStop[];
  travelMode: TravelMode;
  navigating: boolean;
  activeLegIndex: number;
  activeStepIndex: number;
  expandedLegIndex: number | null;
  gpsRouteTargetStopId: string | null;
  gpsBusy: boolean;
  gpsError: string | null;
  onExpandLeg: (legIndex: number | null) => void;
  onSelectStep: (legIndex: number, stepIndex: number) => void;
  onStartNavigation: (legIndex?: number) => void;
  onNavigateFromMyLocation: (stop: RouteStop) => void;
  onClearGpsRoute: () => void;
  onCheckInStop: (stop: RouteStop) => void;
}

export function BuiltInDirectionsPanel({
  legs,
  stops,
  travelMode,
  navigating,
  activeLegIndex,
  activeStepIndex,
  expandedLegIndex,
  gpsRouteTargetStopId,
  gpsBusy,
  gpsError,
  onExpandLeg,
  onSelectStep,
  onStartNavigation,
  onNavigateFromMyLocation,
  onClearGpsRoute,
  onCheckInStop,
}: BuiltInDirectionsPanelProps) {
  const totalDistanceMeters = legs.reduce((acc, l) => acc + l.distanceMeters, 0);
  const totalDurationSeconds = legs.reduce((acc, l) => acc + l.durationSeconds, 0);
  const nextUncheckedStop = stops.find((s) => !s.checkedIn) ?? stops[0] ?? null;

  const modeLabel =
    travelMode === 'WALKING'
      ? 'Walking'
      : travelMode === 'BICYCLING'
      ? 'Bicycling'
      : 'Driving';

  return (
    <div className="border-t border-slate-200 bg-white">
      {/* Directions Summary Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Navigation className="h-4 w-4 text-indigo-700" aria-hidden="true" />
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-900">
              {gpsRouteTargetStopId
                ? 'Built-In Directions (From My Location)'
                : 'Built-In Turn-by-Turn Directions'}
            </h3>
            <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-medium text-slate-700">
              {modeLabel}
            </span>
          </div>
          {legs.length > 0 && (
            <p className="mt-0.5 font-mono text-[11px] text-slate-600 tabular-nums">
              {legs.length} {legs.length === 1 ? 'leg' : 'legs'} ·{' '}
              {formatDistanceImperial(totalDistanceMeters)} ·{' '}
              {formatDurationShort(totalDurationSeconds)} total
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {gpsRouteTargetStopId ? (
            <button
              type="button"
              onClick={onClearGpsRoute}
              className="min-h-[32px] inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <span>Back to Full Route</span>
            </button>
          ) : (
            nextUncheckedStop && (
              <button
                type="button"
                disabled={gpsBusy}
                onClick={() => onNavigateFromMyLocation(nextUncheckedStop)}
                className="min-h-[32px] inline-flex items-center gap-1.5 rounded border border-sky-300 bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-900 hover:bg-sky-100 disabled:opacity-50 cursor-pointer"
              >
                <LocateFixed className="h-3.5 w-3.5 text-sky-700" aria-hidden="true" />
                <span>
                  {gpsBusy
                    ? 'Locating...'
                    : `From My Location → ${nextUncheckedStop.label}`}
                </span>
              </button>
            )
          )}

          {legs.length > 0 && !navigating && (
            <button
              type="button"
              onClick={() => onStartNavigation(expandedLegIndex ?? 0)}
              className="min-h-[32px] inline-flex items-center gap-1.5 rounded bg-indigo-700 px-3 py-1 text-xs font-medium text-white hover:bg-indigo-800 cursor-pointer"
            >
              <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Start Guided Navigation</span>
            </button>
          )}
        </div>
      </div>

      {gpsError && (
        <div
          role="alert"
          className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900"
        >
          {gpsError}
        </div>
      )}

      {/* Leg-by-Leg Steps */}
      {legs.length === 0 ? (
        <div className="px-4 py-6 text-center text-xs text-slate-500">
          {stops.length === 0
            ? 'Add stops to your route to view built-in turn-by-turn directions.'
            : stops.length === 1
            ? 'Add a second stop for full multi-stop directions, or click "From My Location" above to navigate to your stop.'
            : 'Calculating turn-by-turn directions...'}
        </div>
      ) : (
        <div className="divide-y divide-slate-200 max-h-[360px] overflow-y-auto">
          {legs.map((leg) => {
            const isExpanded = expandedLegIndex === leg.index;
            const isActiveLeg = navigating && activeLegIndex === leg.index;

            return (
              <div key={leg.index} className={isActiveLeg ? 'bg-indigo-50/30' : 'bg-white'}>
                {/* Leg Header */}
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 hover:bg-slate-50">
                  <button
                    type="button"
                    onClick={() => onExpandLeg(isExpanded ? null : leg.index)}
                    className="flex items-start gap-2 text-left min-w-0 flex-1 cursor-pointer"
                  >
                    <ChevronDown
                      className={`mt-0.5 h-4 w-4 shrink-0 text-slate-400 transition-transform ${
                        isExpanded ? 'rotate-0' : '-rotate-90'
                      }`}
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-slate-900 truncate">
                        {leg.fromLabel} → {leg.toLabel}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {leg.toAddress || leg.fromAddress}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-[11px] text-slate-600 tabular-nums">
                        <span>{leg.distanceText}</span>
                        <span>·</span>
                        <span>{leg.durationText}</span>
                        <span>·</span>
                        <span>
                          {leg.steps.length} {leg.steps.length === 1 ? 'step' : 'steps'}
                        </span>
                        {leg.toStop?.gateCode && (
                          <span className="inline-flex items-center gap-0.5 text-amber-800 font-medium">
                            <KeyRound className="h-3 w-3" aria-hidden="true" />#
                            {leg.toStop.gateCode}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onStartNavigation(leg.index)}
                      className="min-h-[28px] inline-flex items-center gap-1 rounded border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-medium text-indigo-800 hover:bg-indigo-100 cursor-pointer"
                    >
                      <Navigation className="h-3 w-3" aria-hidden="true" />
                      <span>Guide Leg</span>
                    </button>
                    {leg.toStop && (
                      <button
                        type="button"
                        onClick={() => onCheckInStop(leg.toStop!)}
                        className={`min-h-[28px] inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                          leg.toStop.checkedIn
                            ? 'border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                            : 'bg-slate-900 text-white hover:bg-slate-800'
                        }`}
                      >
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        <span>{leg.toStop.checkedIn ? 'Checked In' : 'Check In'}</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Expanded Turn-by-Turn Steps */}
                {isExpanded && (
                  <ol className="border-t border-slate-100 divide-y divide-slate-100 bg-slate-50/40">
                    {leg.steps.map((step) => {
                      const isSelected =
                        activeLegIndex === leg.index && activeStepIndex === step.stepIndex;
                      const lines = step.instructions
                        .split('\n')
                        .map((l) => l.trim())
                        .filter(Boolean);

                      return (
                        <li key={step.id}>
                          <button
                            type="button"
                            onClick={() => onSelectStep(leg.index, step.stepIndex)}
                            className={`w-full flex items-start justify-between gap-3 px-4 py-2.5 text-left transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-indigo-100/70 text-indigo-950'
                                : 'hover:bg-slate-100/80 text-slate-800'
                            }`}
                          >
                            <div className="flex items-start gap-2.5 min-w-0 flex-1">
                              <span
                                className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded ${
                                  isSelected
                                    ? 'bg-indigo-700 text-white'
                                    : 'bg-white border border-slate-200 text-slate-700'
                                }`}
                              >
                                <ManeuverIcon maneuver={step.maneuver} className="h-3.5 w-3.5" />
                              </span>
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-medium leading-snug">
                                  {lines[0] || step.instructions}
                                </p>
                                {lines.length > 1 && (
                                  <p className="mt-0.5 text-[11px] text-slate-500">
                                    {lines.slice(1).join(' · ')}
                                  </p>
                                )}
                              </div>
                            </div>
                            <div className="text-right shrink-0 font-mono text-[11px] tabular-nums">
                              <p className="font-semibold text-slate-800">{step.distanceText}</p>
                              <p className="text-slate-500">{step.durationText}</p>
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
