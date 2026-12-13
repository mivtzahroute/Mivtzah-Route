import { useId } from 'react';
import { PlanTier } from '../types/app';
import {
  BookOpen,
  Calendar,
  Coins,
  Compass,
  Crown,
  Gift,
  GraduationCap,
  HeartHandshake,
  Layers,
  Leaf,
  ShieldCheck,
  Sparkles,
  Utensils,
  Zap,
} from 'lucide-react';

export function MivtzahBrandMark({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const uid = useId().replace(/:/g, '');
  const dims =
    size === 'sm' ? 'h-8 w-8' : size === 'lg' ? 'h-12 w-12' : 'h-9 w-9';

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full bg-white/95 p-[2px] shadow-xs ring-1 ring-white/30 ${dims}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 100 100" className="h-full w-full" fill="none">
        <defs>
          <radialGradient id={`mr-globe-${uid}`} cx="42%" cy="28%" r="72%">
            <stop offset="0%" stopColor="#19C2FF" />
            <stop offset="48%" stopColor="#0073E6" />
            <stop offset="85%" stopColor="#003DA5" />
            <stop offset="100%" stopColor="#00236B" />
          </radialGradient>
          <linearGradient id={`mr-band-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="65%" stopColor="#EAF6FF" />
            <stop offset="100%" stopColor="#BCE4FF" />
          </linearGradient>
          <linearGradient id={`mr-stripe-${uid}`} x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#008CFF" />
            <stop offset="100%" stopColor="#004EC2" />
          </linearGradient>
          <clipPath id={`mr-clip-${uid}`}>
            <circle cx="50" cy="50" r="46" />
          </clipPath>
        </defs>

        {/* Base 3D Blue Globe */}
        <circle cx="50" cy="50" r="46" fill={`url(#mr-globe-${uid})`} />

        <g clipPath={`url(#mr-clip-${uid})`}>
          {/* Subtle globe latitude/longitude highlight arcs */}
          <ellipse
            cx="48"
            cy="46"
            rx="33"
            ry="44"
            stroke="#5CD6FF"
            strokeOpacity="0.22"
            strokeWidth="2.5"
          />
          <path
            d="M12 66C32 56 68 56 88 40"
            stroke="#002B80"
            strokeOpacity="0.45"
            strokeWidth="5"
            strokeLinecap="round"
          />

          {/* Lower-left upward arrow */}
          <path
            d="M27 72C22 63 20 55 21 47"
            stroke={`url(#mr-band-${uid})`}
            strokeWidth="5.5"
            strokeLinecap="round"
          />
          <polygon points="21,37 13,50 28,49" fill="#FFFFFF" />

          {/* Top-left curving route arrow */}
          <path
            d="M52 54C36 44 21 38 18 29C15 21 25 14 37 12"
            stroke={`url(#mr-band-${uid})`}
            strokeWidth="8.5"
            strokeLinecap="round"
          />
          <path
            d="M52 54C36 44 21 38 18 29C15 21 25 14 37 12"
            stroke={`url(#mr-stripe-${uid})`}
            strokeWidth="2.6"
            strokeLinecap="round"
          />
          <polygon points="46,10 32,6 35,20" fill="#FFFFFF" />

          {/* Lower-right curving arrow */}
          <path
            d="M66 76C73 66 79 58 84 49"
            stroke={`url(#mr-band-${uid})`}
            strokeWidth="5.5"
            strokeLinecap="round"
          />
          <polygon points="88,41 75,47 86,55" fill="#FFFFFF" />

          {/* Main center-bottom sweeping highway arrow to top-right */}
          <path
            d="M20 82C36 74 44 64 46 47C48 31 59 22 74 17"
            stroke={`url(#mr-band-${uid})`}
            strokeWidth="11"
            strokeLinecap="round"
          />
          <path
            d="M20 82C36 74 44 64 46 47C48 31 59 22 74 17"
            stroke={`url(#mr-stripe-${uid})`}
            strokeWidth="3.2"
            strokeLinecap="round"
          />
          <polygon points="84,14 68,10 73,25" fill="#FFFFFF" />

          {/* Branching upper-center to right sweeping route ribbon */}
          <path
            d="M50 4C46 20 50 40 60 56C65 64 68 72 64 82"
            stroke={`url(#mr-band-${uid})`}
            strokeWidth="8"
            strokeLinecap="round"
          />
          <path
            d="M50 4C46 20 50 40 60 56C65 64 68 72 64 82"
            stroke={`url(#mr-stripe-${uid})`}
            strokeWidth="2.4"
            strokeLinecap="round"
          />

          {/* Mid-right swooping speed ribbon */}
          <path
            d="M49 48C63 40 76 32 92 26"
            stroke={`url(#mr-band-${uid})`}
            strokeWidth="8"
            strokeLinecap="round"
          />
          <path
            d="M49 48C63 40 76 32 92 26"
            stroke="#1CA8FF"
            strokeWidth="3.2"
            strokeLinecap="round"
          />

          {/* Lower sweeping orbital arc */}
          <path
            d="M15 76C39 92 75 84 93 52"
            stroke={`url(#mr-band-${uid})`}
            strokeWidth="6.5"
            strokeLinecap="round"
          />
          <path
            d="M15 76C39 92 75 84 93 52"
            stroke="#007BFF"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </g>

        {/* Subtle glossy rim */}
        <circle cx="50" cy="50" r="45.5" stroke="#0052B4" strokeOpacity="0.35" strokeWidth="1" />
      </svg>
    </span>
  );
}

export function ProjectTypeLogo({
  typeId,
  typeName,
  size = 'md',
}: {
  typeId?: string;
  typeName?: string;
  size?: 'sm' | 'md';
}) {
  const key = `${typeId || ''} ${typeName || ''}`.toLowerCase();
  const boxClass = size === 'sm' ? 'h-7 w-7 rounded-md' : 'h-9 w-9 rounded-lg';

  if (key.includes('teffilin') || key.includes('tefilin')) {
    return (
      <span
        className={`inline-flex shrink-0 items-center justify-center border border-indigo-200 bg-indigo-50 text-indigo-700 ${boxClass}`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.9">
          <rect x="7" y="4" width="10" height="9" rx="1.5" fill="currentColor" fillOpacity="0.16" />
          <path d="M5 14h14M9 14v6M15 14v6" strokeLinecap="round" />
        </svg>
      </span>
    );
  }

  if (key.includes('menorah') || key.includes('chanuk')) {
    return (
      <span
        className={`inline-flex shrink-0 items-center justify-center border border-amber-200 bg-amber-50 text-amber-700 ${boxClass}`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M12 4v16M8 20h8" strokeLinecap="round" />
          <path d="M5 7v2a7 7 0 0 0 14 0V7" strokeLinecap="round" />
          <path d="M8.5 7v1.5a3.5 3.5 0 0 0 7 0V7" strokeLinecap="round" />
        </svg>
      </span>
    );
  }

  if (key.includes('mezuzah')) {
    return (
      <span
        className={`inline-flex shrink-0 items-center justify-center border border-emerald-200 bg-emerald-50 text-emerald-700 ${boxClass}`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.9">
          <rect
            x="9.5"
            y="3.5"
            width="5"
            height="17"
            rx="2"
            transform="rotate(-18 12 12)"
            fill="currentColor"
            fillOpacity="0.16"
          />
          <path d="M11 8.5l2-0.7" strokeLinecap="round" />
        </svg>
      </span>
    );
  }

  if (key.includes('matzah') || key.includes('pesach') || key.includes('passover')) {
    return (
      <span
        className={`inline-flex shrink-0 items-center justify-center border border-orange-200 bg-orange-50 text-orange-700 ${boxClass}`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8">
          <circle cx="12" cy="12" r="8" fill="currentColor" fillOpacity="0.14" />
          <path d="M8 9h8M7 12h10M8 15h8" strokeDasharray="1.5 2.5" strokeLinecap="round" />
        </svg>
      </span>
    );
  }

  if (key.includes('purim') || key.includes('mishloach') || key.includes('megillah')) {
    return (
      <span
        className={`inline-flex shrink-0 items-center justify-center border border-fuchsia-200 bg-fuchsia-50 text-fuchsia-700 ${boxClass}`}
        aria-hidden="true"
      >
        <Gift className="h-4 w-4" />
      </span>
    );
  }

  if (key.includes('sukkot') || key.includes('lulav') || key.includes('esrog')) {
    return (
      <span
        className={`inline-flex shrink-0 items-center justify-center border border-lime-300 bg-lime-50 text-lime-700 ${boxClass}`}
        aria-hidden="true"
      >
        <Leaf className="h-4 w-4" />
      </span>
    );
  }

  if (key.includes('bikur') || key.includes('senior') || key.includes('hospital')) {
    return (
      <span
        className={`inline-flex shrink-0 items-center justify-center border border-rose-200 bg-rose-50 text-rose-700 ${boxClass}`}
        aria-hidden="true"
      >
        <HeartHandshake className="h-4 w-4" />
      </span>
    );
  }

  if (key.includes('challah') || key.includes('meal') || key.includes('shavuot')) {
    return (
      <span
        className={`inline-flex shrink-0 items-center justify-center border border-amber-200 bg-amber-50 text-amber-800 ${boxClass}`}
        aria-hidden="true"
      >
        <Utensils className="h-4 w-4" />
      </span>
    );
  }

  if (key.includes('tzedakah') || key.includes('pushka') || key.includes('charity')) {
    return (
      <span
        className={`inline-flex shrink-0 items-center justify-center border border-teal-200 bg-teal-50 text-teal-700 ${boxClass}`}
        aria-hidden="true"
      >
        <Coins className="h-4 w-4" />
      </span>
    );
  }

  if (key.includes('book') || key.includes('tanya') || key.includes('siddur')) {
    return (
      <span
        className={`inline-flex shrink-0 items-center justify-center border border-blue-200 bg-blue-50 text-blue-700 ${boxClass}`}
        aria-hidden="true"
      >
        <BookOpen className="h-4 w-4" />
      </span>
    );
  }

  if (key.includes('campus') || key.includes('student')) {
    return (
      <span
        className={`inline-flex shrink-0 items-center justify-center border border-cyan-200 bg-cyan-50 text-cyan-700 ${boxClass}`}
        aria-hidden="true"
      >
        <GraduationCap className="h-4 w-4" />
      </span>
    );
  }

  if (key.includes('event') || key.includes('flyer') || key.includes('invite')) {
    return (
      <span
        className={`inline-flex shrink-0 items-center justify-center border border-purple-200 bg-purple-50 text-purple-700 ${boxClass}`}
        aria-hidden="true"
      >
        <Calendar className="h-4 w-4" />
      </span>
    );
  }

  if (key.includes('rosh') || key.includes('package') || key.includes('gift')) {
    return (
      <span
        className={`inline-flex shrink-0 items-center justify-center border border-rose-200 bg-rose-50 text-rose-700 ${boxClass}`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8">
          <rect x="4" y="8" width="16" height="12" rx="2" fill="currentColor" fillOpacity="0.14" />
          <path d="M12 8v12M4 12h16M9 8c-1.5 0-2.5-1-2.5-2.2S7.5 3.5 9 4.5L12 8l3-3.5c1.5-1 2.5 0 2.5 1.3S16.5 8 15 8" strokeLinecap="round" />
        </svg>
      </span>
    );
  }

  if (key.includes('shabbat') || key.includes('candle')) {
    return (
      <span
        className={`inline-flex shrink-0 items-center justify-center border border-violet-200 bg-violet-50 text-violet-700 ${boxClass}`}
        aria-hidden="true"
      >
        <Sparkles className="h-4 w-4" />
      </span>
    );
  }

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center border border-sky-200 bg-sky-50 text-sky-700 ${boxClass}`}
      aria-hidden="true"
    >
      <Compass className="h-4 w-4" />
    </span>
  );
}

export function PlanTierLogo({ tier }: { tier: PlanTier }) {
  if (tier === 'starter') {
    return (
      <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-slate-100 text-slate-700">
        <Compass className="h-4 w-4" aria-hidden="true" />
      </span>
    );
  }
  if (tier === 'growth') {
    return (
      <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-sky-200 bg-sky-50 text-sky-700">
        <Zap className="h-4 w-4" aria-hidden="true" />
      </span>
    );
  }
  if (tier === 'pro_plus') {
    return (
      <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700">
        <Layers className="h-4 w-4" aria-hidden="true" />
      </span>
    );
  }
  return (
    <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-amber-300 bg-amber-100 text-amber-800">
      <Crown className="h-4 w-4" aria-hidden="true" />
    </span>
  );
}

export function TierShieldIcon() {
  return <ShieldCheck className="h-4 w-4 text-emerald-600" aria-hidden="true" />;
}
