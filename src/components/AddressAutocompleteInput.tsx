import { useCallback, useState } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import { Search, Loader2 } from 'lucide-react';
import { useAutocompleteSuggestions } from '../hooks/useAutocompleteSuggestions';
import { checkMapsQuotaError } from '../lib/mapsHelpers';

export interface SelectedAddressPayload {
  label: string;
  formattedAddress: string;
  lat: number;
  lng: number;
  placeId: string;
}

interface AddressAutocompleteInputProps {
  placeholder?: string;
  onSelect: (payload: SelectedAddressPayload) => void;
}

export function AddressAutocompleteInput({
  placeholder = 'Search street address or business...',
  onSelect,
}: AddressAutocompleteInputProps) {
  const placesLib = useMapsLibrary('places');
  const [inputValue, setInputValue] = useState('');
  const [fetchingDetails, setFetchingDetails] = useState(false);

  const { suggestions, isLoading, error, retry, resetSession } =
    useAutocompleteSuggestions(inputValue);

  const handleSelectSuggestion = useCallback(
    async (suggestion: google.maps.places.AutocompleteSuggestion) => {
      if (!placesLib || !suggestion.placePrediction) return;

      const place = suggestion.placePrediction.toPlace();
      setFetchingDetails(true);
      try {
        await place.fetchFields({
          fields: ['id', 'displayName', 'formattedAddress', 'location'],
        });
        if (!place.location) {
          setFetchingDetails(false);
          return;
        }
        const lat =
          typeof place.location.lat === 'function'
            ? place.location.lat()
            : Number(place.location.lat);
        const lng =
          typeof place.location.lng === 'function'
            ? place.location.lng()
            : Number(place.location.lng);

        onSelect({
          label: place.displayName || suggestion.placePrediction.text.text.split(',')[0] || 'Stop',
          formattedAddress: place.formattedAddress || suggestion.placePrediction.text.text,
          lat,
          lng,
          placeId: place.id || suggestion.placePrediction.placeId || '',
        });
        setInputValue('');
        resetSession();
      } catch (err) {
        checkMapsQuotaError(err);
        console.error('Place fetchFields failed:', err);
      } finally {
        setFetchingDetails(false);
      }
    },
    [placesLib, onSelect, resetSession]
  );

  return (
    <div className="relative w-full">
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
          aria-hidden="true"
        />
        <input
          type="text"
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          placeholder={placeholder}
          aria-label="Search address to add"
          className="w-full min-h-[40px] rounded-md border border-slate-300 bg-white pl-9 pr-9 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
        />
        {(isLoading || fetchingDetails) && (
          <Loader2
            className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin text-slate-400"
            aria-hidden="true"
          />
        )}
      </div>

      {error && (
        <div role="alert" className="mt-1.5 flex items-center justify-between rounded-md border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-900">
          <span>Address search unavailable.</span>
          <button
            type="button"
            onClick={retry}
            className="font-medium underline hover:text-amber-950 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {suggestions.length > 0 && (
        <ul className="absolute left-0 right-0 top-full z-40 mt-1 max-h-60 overflow-y-auto rounded-md border border-slate-200 bg-white py-1 shadow-lg">
          {suggestions.map((suggestion) => {
            const pred = suggestion.placePrediction;
            if (!pred) return null;
            return (
              <li key={pred.placeId || pred.text.text}>
                <button
                  type="button"
                  onClick={() => void handleSelectSuggestion(suggestion)}
                  className="w-full px-3.5 py-2.5 text-left text-xs text-slate-700 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                >
                  {pred.text.text}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
