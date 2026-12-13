import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  MapPin,
  Navigation,
  ShieldCheck,
  X,
} from 'lucide-react';

type PermState = 'granted' | 'prompt' | 'denied' | 'unsupported';

interface PermissionsPromptModalProps {
  /** Trigger check when user is signed in or opens driving mode */
  enabled: boolean;
  /** Optional force-open nonce (e.g. when user clicks a Permissions button or GPS fails) */
  forceOpenNonce?: number;
}

const DISMISS_KEY = 'mivtzah_permissions_dismissed_v1';

export function PermissionsPromptModal({
  enabled,
  forceOpenNonce = 0,
}: PermissionsPromptModalProps) {
  const [open, setOpen] = useState(false);
  const [geoState, setGeoState] = useState<PermState>('prompt');
  const [notifState, setNotifState] = useState<PermState>('prompt');
  const [requestingGeo, setRequestingGeo] = useState(false);
  const [requestingNotif, setRequestingNotif] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const inspectPermissions = useCallback(async (allowAutoOpen: boolean) => {
    let nextGeo: PermState = 'geolocation' in navigator ? 'prompt' : 'unsupported';
    let nextNotif: PermState =
      typeof window !== 'undefined' && 'Notification' in window
        ? Notification.permission === 'granted'
          ? 'granted'
          : Notification.permission === 'denied'
          ? 'denied'
          : 'prompt'
        : 'unsupported';

    if ('permissions' in navigator && typeof navigator.permissions.query === 'function') {
      try {
        const res = await navigator.permissions.query({
          name: 'geolocation' as PermissionName,
        });
        nextGeo = res.state as PermState;
      } catch {
        // Safari/older browsers may not support geolocation in permissions.query
      }
    }

    setGeoState(nextGeo);
    setNotifState(nextNotif);

    if (allowAutoOpen) {
      let dismissed = false;
      try {
        dismissed = sessionStorage.getItem(DISMISS_KEY) === '1';
      } catch {
        dismissed = false;
      }
      if (!dismissed && (nextGeo === 'prompt' || nextGeo === 'denied')) {
        setOpen(true);
      }
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    void inspectPermissions(true);
  }, [enabled, inspectPermissions]);

  useEffect(() => {
    if (forceOpenNonce > 0) {
      setFeedback(null);
      void inspectPermissions(false).then(() => setOpen(true));
    }
  }, [forceOpenNonce, inspectPermissions]);

  function handleDismiss() {
    try {
      sessionStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // ignore storage errors
    }
    setOpen(false);
  }

  function handleRequestLocation() {
    if (!('geolocation' in navigator)) {
      setGeoState('unsupported');
      setFeedback('Location services are not supported in this browser.');
      return;
    }
    setRequestingGeo(true);
    setFeedback(null);
    navigator.geolocation.getCurrentPosition(
      () => {
        setGeoState('granted');
        setRequestingGeo(false);
        setFeedback('Location access granted! Driving Mode & GPS optimization are ready.');
      },
      (err) => {
        setRequestingGeo(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGeoState('denied');
          setFeedback(
            'Location was blocked by your browser. Click the lock/tune icon in the address bar, set Location to Allow, and try again.'
          );
        } else {
          setFeedback('Could not read GPS signal right now, but you can still use manual addresses.');
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  }

  async function handleRequestNotifications() {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotifState('unsupported');
      return;
    }
    setRequestingNotif(true);
    setFeedback(null);
    try {
      const result = await Notification.requestPermission();
      setNotifState(result as PermState);
      if (result === 'granted') {
        setFeedback('Notifications enabled!');
      } else if (result === 'denied') {
        setFeedback('Notifications are blocked in your browser settings.');
      }
    } catch {
      setFeedback('Unable to request notification permission right now.');
    } finally {
      setRequestingNotif(false);
    }
  }

  if (!open) return null;

  const allNeededGranted = geoState === 'granted';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-[2px]">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="permissions-modal-title"
        className="w-full max-w-md rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between bg-[#005147] px-5 py-4 text-white">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15">
              <ShieldCheck className="h-5 w-5 text-teal-100" aria-hidden="true" />
            </div>
            <div>
              <h2 id="permissions-modal-title" className="font-display text-sm font-bold">
                Enable Permissions for Best Experience
              </h2>
              <p className="text-[11px] text-teal-100">
                Required for live GPS turn-by-turn Driving Mode &amp; Start Location
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Close permissions prompt"
            className="rounded-lg p-1.5 text-teal-100 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-3.5">
          {/* Location Permission Card */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 flex items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-100 text-[#0D7A6B]">
                <Navigation className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <p className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <span>Location (GPS)</span>
                  {geoState === 'granted' && (
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      Allowed
                    </span>
                  )}
                  {geoState === 'denied' && (
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
                      Blocked
                    </span>
                  )}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Used for live driving directions, GPS start location, and accurate arrival ETAs.
                </p>
              </div>
            </div>

            {geoState !== 'granted' && geoState !== 'unsupported' && (
              <button
                type="button"
                disabled={requestingGeo}
                onClick={handleRequestLocation}
                className="shrink-0 min-h-[34px] rounded-full bg-[#0D7A6B] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#0A6357] disabled:opacity-50 cursor-pointer"
              >
                {requestingGeo ? 'Asking...' : 'Allow'}
              </button>
            )}
          </div>

          {/* Notifications Permission Card (Optional) */}
          {notifState !== 'unsupported' && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 flex items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-100 text-indigo-700">
                  <Bell className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <span>Notifications (Optional)</span>
                    {notifState === 'granted' && (
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        Allowed
                      </span>
                    )}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Get notified about route assignments and check-in updates.
                  </p>
                </div>
              </div>

              {notifState === 'prompt' && (
                <button
                  type="button"
                  disabled={requestingNotif}
                  onClick={() => void handleRequestNotifications()}
                  className="shrink-0 min-h-[34px] rounded-full border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
                >
                  {requestingNotif ? 'Asking...' : 'Allow'}
                </button>
              )}
            </div>
          )}

          {geoState === 'denied' && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[11px] text-amber-950 flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Your browser previously blocked Location. Click the lock or site-settings icon next to the URL bar, switch <strong>Location</strong> to <strong>Allow</strong>, then click Retry.
              </span>
            </div>
          )}

          {feedback && (
            <div className="rounded-xl border border-teal-200 bg-teal-50 px-3.5 py-2.5 text-xs font-medium text-teal-900 flex items-center gap-2">
              <MapPin className="h-3.5 w-3.5 text-[#0D7A6B] shrink-0" aria-hidden="true" />
              <span>{feedback}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            {!allNeededGranted && (
              <button
                type="button"
                onClick={handleDismiss}
                className="min-h-[38px] rounded-full border border-slate-300 bg-white px-4 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Not Now
              </button>
            )}
            <button
              type="button"
              onClick={allNeededGranted ? handleDismiss : handleRequestLocation}
              disabled={requestingGeo}
              className="min-h-[38px] rounded-full bg-[#0D7A6B] px-5 py-1.5 text-xs font-semibold text-white hover:bg-[#0A6357] disabled:opacity-50 cursor-pointer"
            >
              {allNeededGranted
                ? 'Done'
                : requestingGeo
                ? 'Requesting...'
                : 'Enable Location Access'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
