import { FormEvent, useMemo, useState } from 'react';
import {
  ACCESS_TAG_LABELS,
  AccessDetailTag,
  CHECK_IN_OUTCOME_LABELS,
  CheckInReport,
  ContactList,
  Project,
  SavedAddress,
} from '../types/app';
import {
  DIETARY_OPTIONS,
  DietaryOption,
  getDietaryTraits,
  hasMitzvahTrait,
  withSetDietaryTraits,
} from '../lib/contactTraits';
import { AddressAutocompleteInput, SelectedAddressPayload } from './AddressAutocompleteInput';
import { EditableText } from './AdminEditable';
import {
  Check,
  CheckCircle2,
  FileUp,
  FolderKanban,
  FolderPlus,
  KeyRound,
  MapPin,
  MoreHorizontal,
  Pencil,
  Phone,
  Plus,
  Search,
  Trash2,
  User,
  Users,
  Utensils,
  X,
} from 'lucide-react';

type MitzvahFilter = 'all' | 'has_mezuzah' | 'no_mezuzah' | 'has_tefillin' | 'no_tefillin';

interface ContactsDirectoryViewProps {
  activeProject: Project | null;
  projects: Project[];
  contactLists: ContactList[];
  addresses: SavedAddress[];
  reports: CheckInReport[];
  onCreateContactList: (name: string, description: string) => Promise<void>;
  onUpdateContactList: (listId: string, updates: { name: string; description?: string }) => Promise<void>;
  onDeleteContactList: (list: ContactList, addressIdsInList: string[]) => Promise<void>;
  onAddSingleContact: (
    listId: string,
    payload: SelectedAddressPayload & {
      contactName?: string;
      phone?: string;
      notes?: string;
      customFieldValues?: Record<string, string>;
    }
  ) => Promise<void>;
  onUpdateAddressDetails: (
    addressId: string,
    updates: {
      label?: string;
      contactName?: string;
      phone?: string;
      formattedAddress?: string;
      accessTag: AccessDetailTag;
      gateCode?: string;
      notes?: string;
      customFieldValues?: Record<string, string>;
    }
  ) => Promise<void>;
  onToggleContactMitzvah: (addr: SavedAddress, key: 'Mezuzah' | 'Tefillin') => Promise<void>;
  onToggleContactDietary: (addr: SavedAddress, option: DietaryOption) => Promise<void>;
  onDeleteAddress: (addressId: string) => Promise<void>;
  onDeleteAddressesBatch: (addressIds: string[]) => Promise<void>;
  onOpenBulkImport: (listId: string) => void;
  onAssignContactsToListsAndProjects: (
    items: SavedAddress[],
    targetListIds: string[],
    targetProjectIds: string[]
  ) => Promise<void>;
  onLoadAshlandSample?: () => Promise<void>;
}

function formatReportDate(ts: unknown): string {
  if (!ts) return 'Recent';
  if (ts instanceof Date) {
    return Number.isNaN(ts.getTime()) ? 'Recent' : ts.toLocaleString();
  }
  if (typeof ts === 'string' || typeof ts === 'number') {
    const d = new Date(ts);
    return Number.isNaN(d.getTime()) ? String(ts) : d.toLocaleString();
  }
  if (typeof ts === 'object' && ts !== null) {
    const obj = ts as { toDate?: () => Date; seconds?: number };
    if (typeof obj.toDate === 'function') {
      try {
        return obj.toDate().toLocaleString();
      } catch {
        // fall through to seconds check
      }
    }
    if (typeof obj.seconds === 'number') {
      return new Date(obj.seconds * 1000).toLocaleString();
    }
  }
  return 'Recent';
}

export function ContactsDirectoryView({
  activeProject,
  projects,
  contactLists,
  addresses,
  reports,
  onCreateContactList,
  onUpdateContactList,
  onDeleteContactList,
  onAddSingleContact,
  onUpdateAddressDetails,
  onToggleContactMitzvah,
  onToggleContactDietary,
  onDeleteAddress,
  onDeleteAddressesBatch,
  onOpenBulkImport,
  onAssignContactsToListsAndProjects,
  onLoadAshlandSample,
}: ContactsDirectoryViewProps) {
  const [selectedListId, setSelectedListId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [mitzvahFilter, setMitzvahFilter] = useState<MitzvahFilter>('all');
  const [dietaryFilter, setDietaryFilter] = useState<'' | DietaryOption>('');
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [togglingKey, setTogglingKey] = useState<string | null>(null);

  // Multi-Assign Modal state (Contact Lists & Projects only — no route options)
  const [multiAssignTargets, setMultiAssignTargets] = useState<SavedAddress[] | null>(null);
  const [multiListIds, setMultiListIds] = useState<Record<string, boolean>>({});
  const [multiProjectIds, setMultiProjectIds] = useState<Record<string, boolean>>({});
  const [multiAssignBusy, setMultiAssignBusy] = useState(false);

  const [newListName, setNewListName] = useState('');
  const [newListDesc, setNewListDesc] = useState('');
  const [creatingList, setCreatingList] = useState(false);

  // Edit Contact List state
  const [editingListId, setEditingListId] = useState<string | null>(null);
  const [editListName, setEditListName] = useState('');
  const [editListDesc, setEditListDesc] = useState('');

  // Quick single-contact metadata fields (permanent traits only)
  const [showAddForm, setShowAddForm] = useState(false);
  const [loadingSample, setLoadingSample] = useState(false);
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactNotes, setContactNotes] = useState('');
  const [newHasMezuzah, setNewHasMezuzah] = useState(false);
  const [newHasTefillin, setNewHasTefillin] = useState(false);
  const [newDietary, setNewDietary] = useState<DietaryOption[]>([]);
  const [addingBusy, setAddingBusy] = useState(false);

  // "..." Person Details & Reports Modal (permanent traits only — no daily changing status)
  const [inspectContactId, setInspectContactId] = useState<string | null>(null);
  const [editingInspect, setEditingInspect] = useState(false);
  const [editLabel, setEditLabel] = useState('');
  const [editContactName, setEditContactName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editAddressText, setEditAddressText] = useState('');
  const [editAccessTag, setEditAccessTag] = useState<AccessDetailTag>('none');
  const [editGateCode, setEditGateCode] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editHasMezuzah, setEditHasMezuzah] = useState(false);
  const [editHasTefillin, setEditHasTefillin] = useState(false);
  const [editDietary, setEditDietary] = useState<DietaryOption[]>([]);
  const [savingInspect, setSavingInspect] = useState(false);

  const activeListForAdd =
    selectedListId !== 'all' ? selectedListId : contactLists[0]?.id || '';

  const listScopedAddresses = useMemo(() => {
    if (selectedListId === 'all') return addresses;
    return addresses.filter((addr) => addr.listId === selectedListId);
  }, [addresses, selectedListId]);

  const mitzvahCounts = useMemo(() => {
    let hasMezuzah = 0;
    let hasTefillin = 0;
    listScopedAddresses.forEach((a) => {
      if (hasMitzvahTrait(a, 'Mezuzah')) hasMezuzah += 1;
      if (hasMitzvahTrait(a, 'Tefillin')) hasTefillin += 1;
    });
    return {
      total: listScopedAddresses.length,
      hasMezuzah,
      noMezuzah: listScopedAddresses.length - hasMezuzah,
      hasTefillin,
      noTefillin: listScopedAddresses.length - hasTefillin,
    };
  }, [listScopedAddresses]);

  const filteredAddresses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return listScopedAddresses.filter((addr) => {
      if (mitzvahFilter === 'has_mezuzah' && !hasMitzvahTrait(addr, 'Mezuzah')) return false;
      if (mitzvahFilter === 'no_mezuzah' && hasMitzvahTrait(addr, 'Mezuzah')) return false;
      if (mitzvahFilter === 'has_tefillin' && !hasMitzvahTrait(addr, 'Tefillin')) return false;
      if (mitzvahFilter === 'no_tefillin' && hasMitzvahTrait(addr, 'Tefillin')) return false;
      if (dietaryFilter && !getDietaryTraits(addr).includes(dietaryFilter)) return false;
      if (!q) return true;
      return (
        addr.label.toLowerCase().includes(q) ||
        addr.formattedAddress.toLowerCase().includes(q) ||
        (addr.contactName || '').toLowerCase().includes(q) ||
        (addr.customFieldValues?.Dietary || '').toLowerCase().includes(q)
      );
    });
  }, [listScopedAddresses, mitzvahFilter, dietaryFilter, searchQuery]);

  const selectedContacts = useMemo(
    () => filteredAddresses.filter((a) => selectedIds[a.id]),
    [filteredAddresses, selectedIds]
  );

  const inspectedContact = useMemo(
    () => addresses.find((a) => a.id === inspectContactId) ?? null,
    [addresses, inspectContactId]
  );

  const inspectedContactReports = useMemo(() => {
    if (!inspectedContact) return [];
    const addrLower = inspectedContact.formattedAddress.trim().toLowerCase();
    const labelLower = inspectedContact.label.trim().toLowerCase();
    return reports.filter((r) => {
      const rAddr = (r.stopAddress || '').trim().toLowerCase();
      const rLabel = (r.stopLabel || '').trim().toLowerCase();
      return (
        (addrLower && rAddr === addrLower) ||
        (labelLower && rLabel === labelLower)
      );
    });
  }, [inspectedContact, reports]);

  function openInspectModal(addr: SavedAddress) {
    setInspectContactId(addr.id);
    setEditingInspect(false);
    setEditLabel(addr.label);
    setEditContactName(addr.contactName || '');
    setEditPhone(addr.phone || '');
    setEditAddressText(addr.formattedAddress);
    setEditAccessTag(addr.accessTag || 'none');
    setEditGateCode(addr.gateCode || '');
    setEditNotes(addr.notes || '');
    setEditHasMezuzah(hasMitzvahTrait(addr, 'Mezuzah'));
    setEditHasTefillin(hasMitzvahTrait(addr, 'Tefillin'));
    setEditDietary(getDietaryTraits(addr));
  }

  async function saveInspectEdit() {
    if (!inspectedContact) return;
    setSavingInspect(true);
    try {
      let nextCustom: Record<string, string> = { ...(inspectedContact.customFieldValues || {}) };
      if (editHasMezuzah) {
        nextCustom.Mezuzah = 'Yes';
      } else {
        delete nextCustom.Mezuzah;
      }
      if (editHasTefillin) {
        nextCustom.Tefillin = 'Yes';
      } else {
        delete nextCustom.Tefillin;
      }
      nextCustom = withSetDietaryTraits(nextCustom, editDietary);

      await onUpdateAddressDetails(inspectedContact.id, {
        label: editLabel.trim() || inspectedContact.label,
        contactName: editContactName.trim(),
        phone: editPhone.trim(),
        formattedAddress: editAddressText.trim() || inspectedContact.formattedAddress,
        accessTag: editAccessTag,
        gateCode: editGateCode,
        notes: editNotes,
        customFieldValues: nextCustom,
      });
      setEditingInspect(false);
    } finally {
      setSavingInspect(false);
    }
  }

  async function handleQuickToggleMitzvah(addr: SavedAddress, key: 'Mezuzah' | 'Tefillin') {
    const busyId = `${addr.id}_${key}`;
    if (togglingKey === busyId) return;
    setTogglingKey(busyId);
    try {
      await onToggleContactMitzvah(addr, key);
    } finally {
      setTogglingKey(null);
    }
  }

  async function handleQuickToggleDietary(addr: SavedAddress, opt: DietaryOption) {
    const busyId = `${addr.id}_diet_${opt}`;
    if (togglingKey === busyId) return;
    setTogglingKey(busyId);
    try {
      await onToggleContactDietary(addr, opt);
    } finally {
      setTogglingKey(null);
    }
  }

  async function handleCreateList(e: FormEvent) {
    e.preventDefault();
    if (!newListName.trim()) return;
    setCreatingList(true);
    try {
      await onCreateContactList(newListName.trim(), newListDesc.trim());
      setNewListName('');
      setNewListDesc('');
    } finally {
      setCreatingList(false);
    }
  }

  function startEditingList(list: ContactList) {
    setEditingListId(list.id);
    setEditListName(list.name);
    setEditListDesc(list.description || '');
  }

  async function saveListEdit(listId: string) {
    if (!editListName.trim()) return;
    await onUpdateContactList(listId, {
      name: editListName.trim(),
      description: editListDesc.trim(),
    });
    setEditingListId(null);
  }

  function toggleRow(id: string) {
    setSelectedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  function toggleSelectAll() {
    const allSelected =
      filteredAddresses.length > 0 && filteredAddresses.every((a) => selectedIds[a.id]);
    if (allSelected) {
      setSelectedIds({});
    } else {
      const next: Record<string, boolean> = {};
      filteredAddresses.forEach((a) => {
        next[a.id] = true;
      });
      setSelectedIds(next);
    }
  }

  const activeListTitle =
    selectedListId === 'all'
      ? 'All Contacts'
      : contactLists.find((l) => l.id === selectedListId)?.name || 'Contacts';

  return (
    <div className="mx-auto max-w-[1440px] px-3 sm:px-6 py-5 sm:py-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b border-slate-200 pb-5">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            <EditableText textKey="contacts_title" defaultText="Contacts" />
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-500">
            <EditableText
              textKey="contacts_subtitle"
              defaultText="Keep permanent person details — Mezuzah, Tefillin, and Dietary Options — and add contacts to your Projects."
            />
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAddForm((prev) => !prev)}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-full border border-teal-300 bg-teal-50 px-4 py-1.5 text-xs font-semibold text-[#005147] hover:bg-teal-100 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {showAddForm ? (
                'Hide Add Form'
              ) : (
                <EditableText textKey="contacts_add_btn" defaultText="Add Contact" />
              )}
            </span>
          </button>

          {onLoadAshlandSample && (
            <button
              type="button"
              disabled={loadingSample}
              onClick={async () => {
                setLoadingSample(true);
                try {
                  await onLoadAshlandSample();
                } finally {
                  setLoadingSample(false);
                }
              }}
              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <MapPin className="h-3.5 w-3.5 text-[#0D7A6B]" aria-hidden="true" />
              <span>{loadingSample ? 'Loading 500...' : 'Load 500 Ashland, OR'}</span>
            </button>
          )}

          <button
            type="button"
            disabled={!activeListForAdd}
            onClick={() => activeListForAdd && onOpenBulkImport(activeListForAdd)}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-full bg-[#0D7A6B] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#0A6357] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
            <EditableText textKey="contacts_import_csv_btn" defaultText="Import CSV" />
          </button>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Sidebar: All Contacts + Custom Lists */}
        <aside className="lg:col-span-3 space-y-5">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              <EditableText textKey="contacts_lists_heading" defaultText="Contact Lists" />
            </h2>
            <ul className="mt-3 space-y-1.5">
              <li>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedListId('all');
                    setSelectedIds({});
                  }}
                  className={`w-full min-h-[38px] flex items-center justify-between rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                    selectedListId === 'all'
                      ? 'bg-[#005147] text-white'
                      : 'text-slate-800 hover:bg-slate-100'
                  }`}
                >
                  <span className="inline-flex items-center gap-2 truncate">
                    <Users className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">
                      <EditableText textKey="contacts_all_list_label" defaultText="All Contacts" />
                    </span>
                  </span>
                  <span className="font-mono tabular-nums opacity-85">{addresses.length}</span>
                </button>
              </li>
              {contactLists.map((list) => {
                const listAddresses = addresses.filter((a) => a.listId === list.id);
                const count = listAddresses.length;
                const isSelected = selectedListId === list.id;
                const isEditingList = editingListId === list.id;
                return (
                  <li key={list.id} className="space-y-1">
                    {isEditingList ? (
                      <div className="rounded-md border border-slate-300 bg-slate-50 p-2 space-y-1.5">
                        <input
                          type="text"
                          value={editListName}
                          onChange={(e) => setEditListName(e.target.value)}
                          className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                        />
                        <input
                          type="text"
                          value={editListDesc}
                          onChange={(e) => setEditListDesc(e.target.value)}
                          placeholder="Description"
                          className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-[11px]"
                        />
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => void saveListEdit(list.id)}
                            className="rounded-full bg-[#0D7A6B] px-3 py-1 text-[11px] font-medium text-white cursor-pointer"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingListId(null)}
                            className="rounded-full border border-slate-300 bg-white px-2.5 py-1 text-[11px] text-slate-700 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedListId(list.id);
                            setSelectedIds({});
                          }}
                          className={`flex-1 min-w-0 min-h-[38px] flex items-center justify-between rounded-lg px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                            isSelected
                              ? 'bg-[#0D7A6B] text-white font-semibold'
                              : 'text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          <span className="truncate">{list.name}</span>
                          <span className="font-mono tabular-nums opacity-85">{count}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => startEditingList(list)}
                          aria-label={`Edit ${list.name}`}
                          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (selectedListId === list.id) setSelectedListId('all');
                            void onDeleteContactList(
                              list,
                              listAddresses.map((a) => a.id)
                            );
                          }}
                          aria-label={`Delete ${list.name}`}
                          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded text-slate-400 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>

            <form
              onSubmit={handleCreateList}
              className="mt-4 border-t border-slate-200 pt-4 space-y-2"
            >
              <label htmlFor="new-list-name" className="block text-xs font-medium text-slate-700">
                New Contact List
              </label>
              <input
                id="new-list-name"
                type="text"
                value={newListName}
                onChange={(e) => setNewListName(e.target.value)}
                placeholder="e.g. Crown Heights Families"
                className="w-full min-h-[36px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900"
              />
              <input
                type="text"
                value={newListDesc}
                onChange={(e) => setNewListDesc(e.target.value)}
                placeholder="Optional description"
                aria-label="Contact list description"
                className="w-full min-h-[36px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900"
              />
              <button
                type="submit"
                disabled={creatingList || !newListName.trim()}
                className="w-full min-h-[36px] inline-flex items-center justify-center gap-1.5 rounded-full border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
              >
                <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{creatingList ? 'Creating...' : 'Create List'}</span>
              </button>
            </form>
          </div>
        </aside>

        {/* Main Column: Contacts List with Mezuzah / Tefillin / Dietary Marks + Project Assignment */}
        <div className="lg:col-span-9 space-y-4">
          {showAddForm && (
            <div className="rounded-xl border border-teal-200 bg-white p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold text-slate-900">
                  Add Contact to{' '}
                  <span className="text-[#0D7A6B]">
                    {contactLists.find((l) => l.id === activeListForAdd)?.name || 'Contact List'}
                  </span>
                </h2>
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
                >
                  Close
                </button>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <input
                  type="text"
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  placeholder="Person name"
                  aria-label="Contact person name"
                  className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900"
                />
                <input
                  type="text"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  placeholder="Phone (optional)"
                  aria-label="Contact phone"
                  className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900"
                />
                <input
                  type="text"
                  value={contactNotes}
                  onChange={(e) => setContactNotes(e.target.value)}
                  placeholder="Gate code / notes (optional)"
                  aria-label="Contact notes"
                  className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900"
                />
              </div>

              <div className="space-y-2 rounded-lg border border-slate-100 bg-slate-50/70 p-3">
                <div className="flex flex-wrap items-center gap-4 text-xs">
                  <label className="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newHasMezuzah}
                      onChange={(e) => setNewHasMezuzah(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300"
                    />
                    <span>Has Mezuzah</span>
                  </label>
                  <label className="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newHasTefillin}
                      onChange={(e) => setNewHasTefillin(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300"
                    />
                    <span>Has Tefillin</span>
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 mr-1">
                    <Utensils className="h-3 w-3" aria-hidden="true" />
                    Dietary:
                  </span>
                  {DIETARY_OPTIONS.map((opt) => {
                    const active = newDietary.includes(opt);
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() =>
                          setNewDietary((prev) =>
                            prev.includes(opt) ? prev.filter((x) => x !== opt) : [...prev, opt]
                          )
                        }
                        className={`rounded-md border px-2 py-0.5 text-[11px] font-medium cursor-pointer ${
                          active
                            ? 'border-amber-300 bg-amber-50 text-amber-900 font-semibold'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              </div>

              <AddressAutocompleteInput
                placeholder="Search and select address to save contact..."
                onSelect={async (payload) => {
                  if (!activeListForAdd || addingBusy) return;
                  setAddingBusy(true);
                  try {
                    let customFieldValues: Record<string, string> = {};
                    if (newHasMezuzah) customFieldValues.Mezuzah = 'Yes';
                    if (newHasTefillin) customFieldValues.Tefillin = 'Yes';
                    customFieldValues = withSetDietaryTraits(customFieldValues, newDietary);

                    await onAddSingleContact(activeListForAdd, {
                      ...payload,
                      label: contactName.trim() || payload.label,
                      contactName: contactName.trim(),
                      phone: contactPhone,
                      notes: contactNotes,
                      ...(Object.keys(customFieldValues).length > 0 ? { customFieldValues } : {}),
                    });
                    setContactName('');
                    setContactPhone('');
                    setContactNotes('');
                    setNewHasMezuzah(false);
                    setNewHasTefillin(false);
                    setNewDietary([]);
                  } finally {
                    setAddingBusy(false);
                  }
                }}
              />
            </div>
          )}

          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            {/* Search & Project Action Bar */}
            <div className="flex flex-col gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3">
              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-3 flex-1 min-w-0">
                  <input
                    type="checkbox"
                    checked={
                      filteredAddresses.length > 0 &&
                      filteredAddresses.every((a) => selectedIds[a.id])
                    }
                    onChange={toggleSelectAll}
                    aria-label="Select all contacts"
                    className="h-4 w-4 rounded border-slate-300 shrink-0 cursor-pointer"
                  />
                  <div className="relative flex-1 max-w-sm">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={`Search ${activeListTitle}...`}
                      aria-label="Filter contacts"
                      className="w-full min-h-[36px] rounded-lg border border-slate-300 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-900"
                    />
                  </div>
                </div>

                {selectedContacts.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setMultiAssignTargets(selectedContacts);
                        setMultiListIds({});
                        setMultiProjectIds(
                          activeProject ? { [activeProject.id]: true } : {}
                        );
                      }}
                      className="min-h-[36px] inline-flex items-center gap-1.5 rounded-full bg-[#0D7A6B] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#0A6357] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <FolderKanban className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Add {selectedContacts.length} to Projects / Lists</span>
                    </button>

                    <button
                      type="button"
                      onClick={async () => {
                        await onDeleteAddressesBatch(selectedContacts.map((a) => a.id));
                        setSelectedIds({});
                      }}
                      aria-label="Delete selected contacts"
                      className="min-h-[36px] inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>

              {/* Permanent Trait Filters: Mezuzah, Tefillin & Dietary */}
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                {(
                  [
                    { id: 'all' as MitzvahFilter, label: `All (${mitzvahCounts.total})` },
                    { id: 'has_mezuzah' as MitzvahFilter, label: `Has Mezuzah (${mitzvahCounts.hasMezuzah})` },
                    { id: 'no_mezuzah' as MitzvahFilter, label: `No Mezuzah (${mitzvahCounts.noMezuzah})` },
                    { id: 'has_tefillin' as MitzvahFilter, label: `Has Tefillin (${mitzvahCounts.hasTefillin})` },
                    { id: 'no_tefillin' as MitzvahFilter, label: `No Tefillin (${mitzvahCounts.noTefillin})` },
                  ]
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setMitzvahFilter(opt.id);
                      setSelectedIds({});
                    }}
                    className={`rounded-md px-2.5 py-1 font-semibold transition-colors cursor-pointer ${
                      mitzvahFilter === opt.id
                        ? 'bg-[#005147] text-white'
                        : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}

                <select
                  aria-label="Filter by dietary preference"
                  value={dietaryFilter}
                  onChange={(e) => {
                    setDietaryFilter(e.target.value as '' | DietaryOption);
                    setSelectedIds({});
                  }}
                  className="min-h-[28px] rounded-md border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-slate-700"
                >
                  <option value="">Dietary: Any</option>
                  {DIETARY_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      Dietary: {opt}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Contacts List with 1-Tap Mezuzah, Tefillin & Dietary Indicators */}
            {filteredAddresses.length === 0 ? (
              <div className="p-10 text-center">
                <p className="text-sm font-medium text-slate-900">
                  <EditableText textKey="contacts_empty_title" defaultText="No contacts match" />
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  <EditableText
                    textKey="contacts_empty_sub"
                    defaultText="Tap Add Contact or Import CSV above, or clear your filter."
                  />
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {filteredAddresses.map((addr) => {
                  const displayName = addr.contactName?.trim() || addr.label;
                  const isSelected = Boolean(selectedIds[addr.id]);
                  const hasMezuzah = hasMitzvahTrait(addr, 'Mezuzah');
                  const hasTefillin = hasMitzvahTrait(addr, 'Tefillin');
                  const dietaryTags = getDietaryTraits(addr);
                  return (
                    <li
                      key={addr.id}
                      className={`flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 px-4 py-3 transition-colors ${
                        isSelected ? 'bg-teal-50/50' : 'hover:bg-slate-50'
                      }`}
                    >
                      <label className="flex items-start gap-3 min-w-0 flex-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleRow(addr.id)}
                          aria-label={`Select ${displayName}`}
                          className="mt-0.5 h-4 w-4 rounded border-slate-300 shrink-0 cursor-pointer"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 truncate">
                            {displayName}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {addr.formattedAddress}
                          </p>
                          {dietaryTags.length > 0 && (
                            <div className="mt-1 flex flex-wrap items-center gap-1">
                              {dietaryTags.map((d) => (
                                <span
                                  key={d}
                                  className="inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900"
                                >
                                  <Utensils className="h-2.5 w-2.5 text-amber-700" aria-hidden="true" />
                                  {d}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </label>

                      <div className="flex items-center gap-1.5 shrink-0 pl-7 sm:pl-0">
                        <button
                          type="button"
                          disabled={togglingKey === `${addr.id}_Mezuzah`}
                          onClick={() => void handleQuickToggleMitzvah(addr, 'Mezuzah')}
                          aria-pressed={hasMezuzah}
                          title={hasMezuzah ? 'Marked as having Mezuzah (click to unmark)' : 'Mark as having Mezuzah'}
                          className={`min-h-[30px] inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                            hasMezuzah
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                              : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300 hover:text-slate-800'
                          }`}
                        >
                          {hasMezuzah && <Check className="h-3 w-3 shrink-0" aria-hidden="true" />}
                          <span>Mezuzah</span>
                        </button>

                        <button
                          type="button"
                          disabled={togglingKey === `${addr.id}_Tefillin`}
                          onClick={() => void handleQuickToggleMitzvah(addr, 'Tefillin')}
                          aria-pressed={hasTefillin}
                          title={hasTefillin ? 'Marked as having Tefillin (click to unmark)' : 'Mark as having Tefillin'}
                          className={`min-h-[30px] inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                            hasTefillin
                              ? 'border-sky-300 bg-sky-50 text-sky-900 hover:bg-sky-100'
                              : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300 hover:text-slate-800'
                          }`}
                        >
                          {hasTefillin && <Check className="h-3 w-3 shrink-0" aria-hidden="true" />}
                          <span>Tefillin</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => openInspectModal(addr)}
                          aria-label={`View details and dietary options for ${displayName}`}
                          title="Dietary options, details & visit reports"
                          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-950 cursor-pointer"
                        >
                          <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>

      {/* Contact Details & Visit Reports Modal (Triggered by "...") */}
      {inspectedContact && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-4 backdrop-blur-[2px] overflow-y-auto">
          <div className="my-6 w-full max-w-xl rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden">
            {/* Modal Header (no daily-changing status) */}
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-4">
              <div className="flex items-start gap-3 min-w-0">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-teal-100 text-[#005147]">
                  <User className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h2 className="font-display text-lg font-semibold text-slate-900 truncate">
                    {inspectedContact.contactName?.trim() || inspectedContact.label}
                  </h2>
                  <p className="text-xs text-slate-500 truncate">
                    {contactLists.find((l) => l.id === inspectedContact.listId)?.name || 'All Contacts'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInspectContactId(null)}
                aria-label="Close contact details"
                className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-md text-slate-500 hover:bg-slate-200/70 cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 space-y-5 max-h-[75vh] overflow-y-auto">
              {/* Prominent Gate / Access Code Banner if saved */}
              {(inspectedContact.gateCode ||
                (inspectedContact.accessTag && inspectedContact.accessTag !== 'none')) && (
                <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-amber-950">
                    <KeyRound className="h-4 w-4 text-amber-700 shrink-0" aria-hidden="true" />
                    <span className="text-xs font-semibold">
                      {inspectedContact.accessTag && inspectedContact.accessTag !== 'none'
                        ? ACCESS_TAG_LABELS[inspectedContact.accessTag]
                        : 'Saved Access Code'}
                    </span>
                  </div>
                  {inspectedContact.gateCode && (
                    <span className="rounded bg-amber-200 px-2.5 py-0.5 font-mono text-sm font-bold text-amber-950">
                      #{inspectedContact.gateCode}
                    </span>
                  )}
                </div>
              )}

              {/* Edit Form OR Read-Only Details */}
              {editingInspect ? (
                <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Person / Contact Name
                      </label>
                      <input
                        type="text"
                        value={editContactName}
                        onChange={(e) => setEditContactName(e.target.value)}
                        className="w-full min-h-[34px] rounded border border-slate-300 bg-white px-2.5 py-1 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Stop Label
                      </label>
                      <input
                        type="text"
                        value={editLabel}
                        onChange={(e) => setEditLabel(e.target.value)}
                        className="w-full min-h-[34px] rounded border border-slate-300 bg-white px-2.5 py-1 text-xs"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Phone
                      </label>
                      <input
                        type="text"
                        value={editPhone}
                        onChange={(e) => setEditPhone(e.target.value)}
                        className="w-full min-h-[34px] rounded border border-slate-300 bg-white px-2.5 py-1 text-xs"
                      />
                    </div>
                  </div>

                  {/* Permanent Traits: Mezuzah, Tefillin & Dietary Options */}
                  <div className="space-y-2.5 rounded-lg border border-slate-200 bg-white p-3 text-xs">
                    <div className="flex flex-wrap items-center gap-4">
                      <label className="inline-flex items-center gap-2 font-medium text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={editHasMezuzah}
                          onChange={(e) => setEditHasMezuzah(e.target.checked)}
                          className="h-4 w-4 rounded border-slate-300"
                        />
                        <span>Has Mezuzah</span>
                      </label>
                      <label className="inline-flex items-center gap-2 font-medium text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={editHasTefillin}
                          onChange={(e) => setEditHasTefillin(e.target.checked)}
                          className="h-4 w-4 rounded border-slate-300"
                        />
                        <span>Has Tefillin</span>
                      </label>
                    </div>
                    <div className="border-t border-slate-100 pt-2">
                      <p className="text-[11px] font-semibold text-slate-600 mb-1.5">
                        Dietary Options
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {DIETARY_OPTIONS.map((opt) => {
                          const active = editDietary.includes(opt);
                          return (
                            <button
                              key={opt}
                              type="button"
                              onClick={() =>
                                setEditDietary((prev) =>
                                  prev.includes(opt) ? prev.filter((x) => x !== opt) : [...prev, opt]
                                )
                              }
                              className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                                active
                                  ? 'border-amber-300 bg-amber-50 text-amber-900'
                                  : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                              }`}
                            >
                              {opt}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Address
                    </label>
                    <input
                      type="text"
                      value={editAddressText}
                      onChange={(e) => setEditAddressText(e.target.value)}
                      className="w-full min-h-[34px] rounded border border-slate-300 bg-white px-2.5 py-1 text-xs"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Access Detail
                      </label>
                      <select
                        value={editAccessTag}
                        onChange={(e) => setEditAccessTag(e.target.value as AccessDetailTag)}
                        className="w-full min-h-[34px] rounded border border-slate-300 bg-white px-2.5 py-1 text-xs"
                      >
                        <option value="none">Standard Access</option>
                        <option value="locked_gate">Locked Gate</option>
                        <option value="backhouse">Backhouse / Rear Unit</option>
                        <option value="buzzer">Buzzer / Call Box</option>
                        <option value="moved">Moved</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Gate / Buzzer Code
                      </label>
                      <input
                        type="text"
                        value={editGateCode}
                        onChange={(e) => setEditGateCode(e.target.value)}
                        placeholder="e.g. 4821"
                        className="w-full min-h-[34px] rounded border border-slate-300 bg-white px-2.5 py-1 font-mono text-xs"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Notes
                    </label>
                    <input
                      type="text"
                      value={editNotes}
                      onChange={(e) => setEditNotes(e.target.value)}
                      className="w-full min-h-[34px] rounded border border-slate-300 bg-white px-2.5 py-1 text-xs"
                    />
                  </div>

                  <div className="flex justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setEditingInspect(false)}
                      className="min-h-[34px] rounded-full border border-slate-300 bg-white px-3.5 py-1 text-xs text-slate-700 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={savingInspect}
                      onClick={() => void saveInspectEdit()}
                      className="min-h-[34px] rounded-full bg-[#0D7A6B] px-4 py-1 text-xs font-semibold text-white hover:bg-[#0A6357] cursor-pointer"
                    >
                      {savingInspect ? 'Saving...' : 'Save Changes'}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-4 text-xs">
                  <div className="flex items-start gap-2 text-slate-700">
                    <MapPin className="mt-0.5 h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                    <span>{inspectedContact.formattedAddress}</span>
                  </div>
                  {inspectedContact.phone && (
                    <div className="flex items-center gap-2 text-slate-700">
                      <Phone className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                      <span className="font-mono">{inspectedContact.phone}</span>
                    </div>
                  )}

                  {/* Quick 1-Tap Mezuzah & Tefillin Toggles */}
                  <div className="space-y-2 border-t border-slate-100 pt-3">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      Mitzvah Marks
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleQuickToggleMitzvah(inspectedContact, 'Mezuzah')}
                        className={`min-h-[30px] inline-flex items-center gap-1.5 rounded-md border px-3 py-1 text-xs font-semibold cursor-pointer ${
                          hasMitzvahTrait(inspectedContact, 'Mezuzah')
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                            : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {hasMitzvahTrait(inspectedContact, 'Mezuzah') && (
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>
                          {hasMitzvahTrait(inspectedContact, 'Mezuzah') ? 'Has Mezuzah' : 'Mark Mezuzah'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleQuickToggleMitzvah(inspectedContact, 'Tefillin')}
                        className={`min-h-[30px] inline-flex items-center gap-1.5 rounded-md border px-3 py-1 text-xs font-semibold cursor-pointer ${
                          hasMitzvahTrait(inspectedContact, 'Tefillin')
                            ? 'border-sky-300 bg-sky-50 text-sky-900'
                            : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {hasMitzvahTrait(inspectedContact, 'Tefillin') && (
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>
                          {hasMitzvahTrait(inspectedContact, 'Tefillin') ? 'Has Tefillin' : 'Mark Tefillin'}
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* Quick 1-Tap Dietary Options Toggles */}
                  <div className="space-y-2 border-t border-slate-100 pt-3">
                    <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      <Utensils className="h-3 w-3" aria-hidden="true" />
                      Dietary Options
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {DIETARY_OPTIONS.map((opt) => {
                        const active = getDietaryTraits(inspectedContact).includes(opt);
                        return (
                          <button
                            key={opt}
                            type="button"
                            disabled={togglingKey === `${inspectedContact.id}_diet_${opt}`}
                            onClick={() => void handleQuickToggleDietary(inspectedContact, opt)}
                            className={`min-h-[28px] inline-flex items-center gap-1 rounded-md border px-2.5 py-0.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                              active
                                ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                                : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                            }`}
                          >
                            {active && <Check className="h-3 w-3 shrink-0" aria-hidden="true" />}
                            <span>{opt}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {inspectedContact.notes && (
                    <p className="rounded bg-slate-50 px-3 py-2 text-slate-700">
                      {inspectedContact.notes}
                    </p>
                  )}

                  {/* Quick Actions Row (Projects & Lists ONLY — no route options) */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setMultiAssignTargets([inspectedContact]);
                          setMultiListIds({});
                          setMultiProjectIds(
                            activeProject ? { [activeProject.id]: true } : {}
                          );
                        }}
                        className="min-h-[34px] inline-flex items-center gap-1.5 rounded-full bg-[#0D7A6B] px-3.5 py-1 text-xs font-semibold text-white hover:bg-[#0A6357] cursor-pointer"
                      >
                        <FolderKanban className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Add to Projects / Lists</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingInspect(true)}
                        className="min-h-[34px] inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Edit</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={async () => {
                        await onDeleteAddress(inspectedContact.id);
                        setInspectContactId(null);
                      }}
                      className="min-h-[34px] inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-3 py-1 text-xs font-medium text-red-700 hover:bg-red-100 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Past Visit Reports for this Person */}
              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Visit Reports ({inspectedContactReports.length})
                </h3>
                {inspectedContactReports.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 p-4 text-center text-xs text-slate-500">
                    No visit check-in reports recorded for this person yet.
                  </div>
                ) : (
                  <ul className="space-y-2">
                    {inspectedContactReports.map((rep) => (
                      <li
                        key={rep.id}
                        className="rounded-lg border border-slate-200 bg-slate-50/60 p-3 text-xs space-y-1.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                            <span>
                              {rep.outcome ? CHECK_IN_OUTCOME_LABELS[rep.outcome] : 'Visited'}
                            </span>
                            {rep.personStatus && (
                              <span className="font-normal text-[#0D7A6B]">
                                · {rep.personStatus}
                              </span>
                            )}
                          </span>
                          <span className="font-mono text-[10px] text-slate-500">
                            {formatReportDate(rep.checkedInAt)}
                          </span>
                        </div>

                        <p className="text-[11px] text-slate-600">
                          Route: <strong>{rep.routeTitle}</strong> · By {rep.volunteerName}
                        </p>

                        {rep.gateCode && (
                          <p className="inline-flex items-center gap-1 rounded bg-amber-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-950">
                            <KeyRound className="h-3 w-3" aria-hidden="true" />
                            Code #{rep.gateCode}
                          </p>
                        )}

                        {rep.customFieldValues &&
                          Object.keys(rep.customFieldValues).length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {Object.entries(rep.customFieldValues).map(([k, v]) => (
                                <span
                                  key={k}
                                  className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-700"
                                >
                                  <strong>{k}:</strong> {v}
                                </span>
                              ))}
                            </div>
                          )}

                        {rep.note && (
                          <p className="text-[11px] italic text-slate-600">"{rep.note}"</p>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add to Projects & Contact Lists Modal (No Route Options) */}
      {multiAssignTargets && multiAssignTargets.length > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-4 backdrop-blur-[2px] overflow-y-auto">
          <div className="my-6 w-full max-w-2xl rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-4">
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  Add {multiAssignTargets.length} Contact{multiAssignTargets.length === 1 ? '' : 's'} to Projects &amp; Lists
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Add these contacts to one or more Projects or Contact Lists. Open any Project to assign or divide its contacts into routes.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMultiAssignTargets(null)}
                aria-label="Close assign modal"
                className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-md text-slate-500 hover:bg-slate-200/70 cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2 max-h-[65vh] overflow-y-auto">
              {/* Projects Column */}
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Projects (Pick Multiple)
                </h3>
                {projects.length === 0 ? (
                  <p className="text-xs text-slate-500">No projects created yet.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {projects.map((prj) => {
                      const checked = Boolean(multiProjectIds[prj.id]);
                      return (
                        <li key={prj.id}>
                          <label
                            className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs cursor-pointer ${
                              checked
                                ? 'border-[#0D7A6B] bg-teal-50/70 text-slate-900 font-semibold'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <span className="inline-flex items-center gap-2.5 min-w-0">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setMultiProjectIds((prev) => ({ ...prev, [prj.id]: !prev[prj.id] }))
                                }
                                className="h-4 w-4 rounded border-slate-300 shrink-0"
                              />
                              <span className="truncate">{prj.name}</span>
                            </span>
                            <span className="font-mono text-[10px] text-slate-500 shrink-0">
                              {prj.contactIds?.length || 0}
                            </span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              {/* Contact Lists Column */}
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Contact Lists (Pick Multiple)
                </h3>
                {contactLists.length === 0 ? (
                  <p className="text-xs text-slate-500">No contact lists created yet.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {contactLists.map((lst) => {
                      const checked = Boolean(multiListIds[lst.id]);
                      return (
                        <li key={lst.id}>
                          <label
                            className={`flex items-center gap-2.5 rounded-lg border px-3 py-2 text-xs cursor-pointer ${
                              checked
                                ? 'border-[#0D7A6B] bg-teal-50/70 text-slate-900 font-semibold'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setMultiListIds((prev) => ({ ...prev, [lst.id]: !prev[lst.id] }))
                              }
                              className="h-4 w-4 rounded border-slate-300"
                            />
                            <span className="truncate">{lst.name}</span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-3.5">
              <span className="text-xs text-slate-600">
                {Object.values(multiProjectIds).filter(Boolean).length} project(s) ·{' '}
                {Object.values(multiListIds).filter(Boolean).length} list(s) selected
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setMultiAssignTargets(null)}
                  className="min-h-[36px] rounded-full border border-slate-300 bg-white px-4 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={
                    multiAssignBusy ||
                    (Object.values(multiListIds).filter(Boolean).length === 0 &&
                      Object.values(multiProjectIds).filter(Boolean).length === 0)
                  }
                  onClick={async () => {
                    const listIds = Object.entries(multiListIds)
                      .filter(([, v]) => v)
                      .map(([k]) => k);
                    const projectIds = Object.entries(multiProjectIds)
                      .filter(([, v]) => v)
                      .map(([k]) => k);
                    setMultiAssignBusy(true);
                    try {
                      await onAssignContactsToListsAndProjects(
                        multiAssignTargets,
                        listIds,
                        projectIds
                      );
                      setMultiAssignTargets(null);
                      setSelectedIds({});
                      setInspectContactId(null);
                    } finally {
                      setMultiAssignBusy(false);
                    }
                  }}
                  className="min-h-[36px] inline-flex items-center gap-1.5 rounded-full bg-[#0D7A6B] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#0A6357] disabled:opacity-50 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{multiAssignBusy ? 'Adding...' : 'Confirm & Add'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
