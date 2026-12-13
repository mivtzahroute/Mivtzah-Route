import { ChangeEvent, useMemo, useState } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import { FileUp, Loader2, Upload, X } from 'lucide-react';
import { ContactList } from '../types/app';
import { parseAddressImportText } from '../lib/dedupe';
import { resolveAddressWithPlaces } from '../lib/mapsHelpers';

interface ResolvedImportItem {
  label: string;
  formattedAddress: string;
  lat: number;
  lng: number;
  placeId?: string;
  contactName?: string;
  phone?: string;
  notes?: string;
}

interface AddressImportModalProps {
  contactLists: ContactList[];
  defaultListId: string;
  onImport: (listId: string, items: ResolvedImportItem[]) => Promise<void>;
  onClose: () => void;
}

const SAMPLE_ADDRESSES = `Label,Address,Contact Name,Phone,Notes
770 Eastern Pkwy,770 Eastern Pkwy Brooklyn NY 11213,Rabbi Klein,718-555-0141,Front entrance
Brooklyn Museum Stop,200 Eastern Pkwy Brooklyn NY 11238,Security Desk,718-555-0192,Loading bay
Crown Heights Library,560 New York Ave Brooklyn NY 11225,Miriam Levy,718-555-0118,Ring buzzer 2
Prospect Park Station,524 Flatbush Ave Brooklyn NY 11225,David Cohen,718-555-0164,Call on arrival`;

export function AddressImportModal({
  contactLists,
  defaultListId,
  onImport,
  onClose,
}: AddressImportModalProps) {
  const placesLib = useMapsLibrary('places');
  const [targetListId, setTargetListId] = useState(defaultListId || contactLists[0]?.id || '');
  const [rawText, setRawText] = useState('');
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const parsed = useMemo(() => parseAddressImportText(rawText), [rawText]);

  function handleFileUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setRawText(reader.result);
      }
    };
    reader.readAsText(file);
  }

  async function handleConfirmImport() {
    if (!targetListId) {
      setError('Select or create a contact list first.');
      return;
    }
    if (parsed.rows.length === 0) {
      setError('Paste at least one valid address or upload a CSV file.');
      return;
    }
    if (!placesLib) {
      setError('Google Maps Places library is still loading. Please wait a moment.');
      return;
    }

    setError(null);
    setImporting(true);
    setProgress({ done: 0, total: parsed.rows.length });

    const resolved: ResolvedImportItem[] = [];
    const unresolvedAddresses: string[] = [];

    for (let i = 0; i < parsed.rows.length; i++) {
      const row = parsed.rows[i];
      const match = await resolveAddressWithPlaces(placesLib, row.address);
      if (match) {
        resolved.push({
          label: row.label,
          formattedAddress: match.formattedAddress,
          lat: match.lat,
          lng: match.lng,
          placeId: match.placeId,
          contactName: row.contactName,
          phone: row.phone,
          notes: row.notes,
        });
      } else {
        unresolvedAddresses.push(row.address);
      }
      setProgress({ done: i + 1, total: parsed.rows.length });
    }

    if (resolved.length === 0) {
      setError('Could not locate any of the entered addresses. Check street names and cities.');
      setImporting(false);
      setProgress(null);
      return;
    }

    try {
      await onImport(targetListId, resolved);
      if (unresolvedAddresses.length > 0) {
        setError(
          `Imported ${resolved.length} addresses. Could not verify: ${unresolvedAddresses.slice(0, 3).join('; ')}`
        );
        setImporting(false);
        setProgress(null);
        return;
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save imported contacts.');
      setImporting(false);
      setProgress(null);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-2xl rounded-lg border border-slate-200 bg-white p-6">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <h2 className="font-display text-xl font-semibold text-slate-900">
              Bulk Import Contacts &amp; Addresses
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Paste addresses (one per line or CSV) or upload a `.csv` / `.txt` file. In-batch duplicates are removed automatically.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close import modal"
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-5 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="import-list-select" className="block text-xs font-medium text-slate-700 mb-1.5">
                Destination Contact List
              </label>
              <select
                id="import-list-select"
                value={targetListId}
                onChange={(e) => setTargetListId(e.target.value)}
                className="w-full min-h-[40px] rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
              >
                {contactLists.map((list) => (
                  <option key={list.id} value={list.id}>
                    {list.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-700 mb-1.5">
                Upload CSV / TXT File
              </span>
              <label className="min-h-[40px] flex items-center justify-center gap-2 rounded-md border border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer">
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Choose CSV or TXT file</span>
                <input
                  type="file"
                  accept=".csv,.txt"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="import-raw-text" className="text-xs font-medium text-slate-700">
                Address Rows (`Label, Address, Contact, Phone, Notes` or plain addresses)
              </label>
              <button
                type="button"
                onClick={() => setRawText(SAMPLE_ADDRESSES)}
                className="text-xs font-medium text-slate-700 underline underline-offset-2 hover:text-slate-900 cursor-pointer"
              >
                Load sample CSV
              </button>
            </div>
            <textarea
              id="import-raw-text"
              rows={7}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder={`770 Eastern Pkwy, 770 Eastern Pkwy Brooklyn NY 11213, Rabbi Klein, 718-555-0141\n560 New York Ave Brooklyn NY 11225`}
              className="w-full rounded-md border border-slate-300 bg-white p-3 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600 border border-slate-200">
            <span className="font-mono tabular-nums">
              Ready to geocode &amp; import: <strong className="text-slate-900">{parsed.rows.length}</strong> unique stops
            </span>
            {parsed.duplicatesRemoved > 0 && (
              <span className="text-amber-700 font-medium tabular-nums">
                {parsed.duplicatesRemoved} in-batch duplicates skipped
              </span>
            )}
          </div>

          {error && (
            <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              {error}
            </div>
          )}

          {progress && (
            <div className="flex items-center gap-2.5 text-xs text-slate-700">
              <Loader2 className="h-4 w-4 animate-spin text-slate-900" aria-hidden="true" />
              <span className="font-mono tabular-nums">
                Resolving coordinates via Places API ({progress.done} / {progress.total})...
              </span>
            </div>
          )}
        </div>

        <div className="mt-6 flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
          <button
            type="button"
            onClick={onClose}
            disabled={importing}
            className="min-h-[40px] rounded-md border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void handleConfirmImport()}
            disabled={importing || parsed.rows.length === 0}
            className="min-h-[40px] inline-flex items-center gap-2 rounded-md bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{importing ? 'Importing...' : `Import ${parsed.rows.length} Contacts`}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
