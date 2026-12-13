import { FormEvent, useState } from 'react';
import { Project, ProjectFieldDefinition, ProjectFieldInputType, ProjectTypePreset } from '../types/app';
import { BUILTIN_PROJECT_TYPES } from '../lib/projectTypes';
import { Plus, Trash2, X } from 'lucide-react';
import { ProjectTypeLogo } from './MivtzahLogo';

interface ProjectModalProps {
  mode: 'create' | 'edit_type';
  activeProject?: Project | null;
  customProjectTypes: ProjectTypePreset[];
  onCreateProject: (payload: {
    name: string;
    description: string;
    projectTypeId: string;
    projectTypeName: string;
    customFields: ProjectFieldDefinition[];
    personStatuses: string[];
    saveAsCustomTemplate?: boolean;
  }) => Promise<void>;
  onUpdateProjectType: (
    projectId: string,
    payload: {
      name?: string;
      description?: string;
      status?: 'active' | 'archived';
      projectTypeId: string;
      projectTypeName: string;
      customFields: ProjectFieldDefinition[];
      personStatuses: string[];
      saveAsCustomTemplate?: boolean;
    }
  ) => Promise<void>;
  onDeleteProject?: (projectId: string) => Promise<void>;
  onClose: () => void;
}

export function ProjectModal({
  mode,
  activeProject,
  customProjectTypes,
  onCreateProject,
  onUpdateProjectType,
  onDeleteProject,
  onClose,
}: ProjectModalProps) {
  const allPresets = [...customProjectTypes, ...BUILTIN_PROJECT_TYPES];

  const initialPresetId =
    mode === 'edit_type' && activeProject?.projectTypeId
      ? activeProject.projectTypeId
      : BUILTIN_PROJECT_TYPES[0].id;

  const [name, setName] = useState(mode === 'edit_type' ? activeProject?.name || '' : '');
  const [description, setDescription] = useState(
    mode === 'edit_type' ? activeProject?.description || '' : ''
  );
  const [projectStatus, setProjectStatus] = useState<'active' | 'archived'>(
    mode === 'edit_type' && activeProject?.status ? activeProject.status : 'active'
  );
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [selectedPresetId, setSelectedPresetId] = useState<string>(initialPresetId);
  const [customTypeName, setCustomTypeName] = useState<string>(
    mode === 'edit_type'
      ? activeProject?.projectTypeName || 'Teffilin'
      : BUILTIN_PROJECT_TYPES[0].name
  );
  const [fields, setFields] = useState<ProjectFieldDefinition[]>(
    mode === 'edit_type' && activeProject?.customFields
      ? activeProject.customFields
      : BUILTIN_PROJECT_TYPES[0].customFields
  );
  const [statusesText, setStatusesText] = useState<string>(
    mode === 'edit_type' && activeProject?.personStatuses
      ? activeProject.personStatuses.join(', ')
      : BUILTIN_PROJECT_TYPES[0].personStatuses.join(', ')
  );
  const [saveAsTemplate, setSaveAsTemplate] = useState(false);

  // Add new custom field row inputs
  const [newFieldLabel, setNewFieldLabel] = useState('');
  const [newFieldType, setNewFieldType] = useState<ProjectFieldInputType>('text');
  const [newFieldOptions, setNewFieldOptions] = useState('');
  const [busy, setBusy] = useState(false);

  function applyPreset(presetId: string) {
    setSelectedPresetId(presetId);
    if (presetId === '__new_custom__') {
      setCustomTypeName('');
      setFields([]);
      setStatusesText('Completed, Left by Door, Come Back Later, Moved');
      setSaveAsTemplate(true);
      return;
    }
    const found = allPresets.find((p) => p.id === presetId);
    if (found) {
      setCustomTypeName(found.name);
      setFields(found.customFields);
      setStatusesText(found.personStatuses.join(', '));
      setSaveAsTemplate(false);
    }
  }

  function addCustomField() {
    if (!newFieldLabel.trim() || fields.length >= 12) return;
    const id = `fld_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
    const parsedOptions =
      newFieldType === 'select'
        ? newFieldOptions
            .split(',')
            .map((o) => o.trim())
            .filter(Boolean)
        : undefined;
    setFields((prev) => [
      ...prev,
      {
        id,
        label: newFieldLabel.trim(),
        type: newFieldType,
        ...(parsedOptions && parsedOptions.length > 0 ? { options: parsedOptions } : {}),
      },
    ]);
    setNewFieldLabel('');
    setNewFieldOptions('');
  }

  function removeField(id: string) {
    setFields((prev) => prev.filter((f) => f.id !== id));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const parsedStatuses = statusesText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 16);

    const finalTypeName = customTypeName.trim() || 'Custom Mivtzah';
    const finalTypeId =
      selectedPresetId === '__new_custom__'
        ? `custom_${finalTypeName.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 40)}`
        : selectedPresetId;

    setBusy(true);
    try {
      if (mode === 'create') {
        if (!name.trim()) return;
        await onCreateProject({
          name: name.trim(),
          description: description.trim(),
          projectTypeId: finalTypeId,
          projectTypeName: finalTypeName,
          customFields: fields,
          personStatuses: parsedStatuses.length > 0 ? parsedStatuses : ['Completed', 'Come Back Later', 'Moved'],
          saveAsCustomTemplate: saveAsTemplate,
        });
      } else if (activeProject) {
        await onUpdateProjectType(activeProject.id, {
          name: name.trim() || activeProject.name,
          description: description.trim(),
          status: projectStatus,
          projectTypeId: finalTypeId,
          projectTypeName: finalTypeName,
          customFields: fields,
          personStatuses:
            parsedStatuses.length > 0 ? parsedStatuses : ['Completed', 'Come Back Later', 'Moved'],
          saveAsCustomTemplate: saveAsTemplate,
        });
      }
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px] overflow-y-auto">
      <div className="my-8 w-full max-w-2xl rounded-lg border border-slate-200 border-t-4 border-t-indigo-600 bg-white p-6">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div className="flex items-start gap-3">
            <ProjectTypeLogo typeId={selectedPresetId} typeName={customTypeName} size="md" />
            <div>
              <h2 className="font-display text-xl font-semibold text-slate-900">
                {mode === 'create' ? 'Create New Mivtzah Project' : 'Configure Project Type & Fields'}
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Pick a campaign type (Teffilin, Menorah, Mezuzah, Matzah, Rosh Hashanah Package) or build your own with custom person fields &amp; statuses.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close project modal"
            className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
            <div className={mode === 'edit_type' ? 'sm:col-span-5' : 'sm:col-span-6'}>
              <label htmlFor="prj-name" className="block text-xs font-medium text-slate-700 mb-1">
                Project Name
              </label>
              <input
                id="prj-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Pesach Matzah Brooklyn 5786"
                className="w-full min-h-[38px] rounded-md border border-slate-300 px-3 py-1.5 text-xs text-slate-900"
              />
            </div>
            <div className={mode === 'edit_type' ? 'sm:col-span-5' : 'sm:col-span-6'}>
              <label htmlFor="prj-desc" className="block text-xs font-medium text-slate-700 mb-1">
                Description (Optional)
              </label>
              <input
                id="prj-desc"
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g. Crown Heights & Midwood outreach routes"
                className="w-full min-h-[38px] rounded-md border border-slate-300 px-3 py-1.5 text-xs text-slate-900"
              />
            </div>
            {mode === 'edit_type' && (
              <div className="sm:col-span-2">
                <label htmlFor="prj-status" className="block text-xs font-medium text-slate-700 mb-1">
                  Status
                </label>
                <select
                  id="prj-status"
                  value={projectStatus}
                  onChange={(e) => setProjectStatus(e.target.value as 'active' | 'archived')}
                  className="w-full min-h-[38px] rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900"
                >
                  <option value="active">Active</option>
                  <option value="archived">Archived</option>
                </select>
              </div>
            )}
          </div>

          {/* Project Type Logos Grid */}
          <div>
            <span className="block text-xs font-semibold text-slate-900 mb-2">
              Select Project Type
            </span>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {allPresets.map((preset) => {
                const active = selectedPresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset.id)}
                    className={`min-h-[44px] flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-left text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'border-indigo-600 bg-indigo-50 text-indigo-950 ring-1 ring-indigo-600'
                        : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                    }`}
                  >
                    <ProjectTypeLogo typeId={preset.id} typeName={preset.name} size="sm" />
                    <span className="truncate">{preset.name}</span>
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => applyPreset('__new_custom__')}
                className={`min-h-[44px] flex items-center gap-2 rounded-md border border-dashed px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  selectedPresetId === '__new_custom__'
                    ? 'border-sky-600 bg-sky-50 text-sky-900 ring-1 ring-sky-600'
                    : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                }`}
              >
                <Plus className="h-4 w-4 text-sky-700 shrink-0" aria-hidden="true" />
                <span>Create Own Type</span>
              </button>
            </div>
          </div>

          {/* Type Name & Person Statuses */}
          <div className="rounded-md border border-slate-200 bg-slate-50 p-4 space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="type-name-input" className="block text-xs font-medium text-slate-700 mb-1">
                  Project Type Label
                </label>
                <input
                  id="type-name-input"
                  type="text"
                  required
                  value={customTypeName}
                  onChange={(e) => setCustomTypeName(e.target.value)}
                  placeholder="e.g. Lulav & Etrog, Mishloach Manot"
                  className="w-full min-h-[36px] rounded border border-slate-300 bg-white px-3 py-1 text-xs text-slate-900"
                />
              </div>
              <div>
                <label htmlFor="person-statuses-input" className="block text-xs font-medium text-slate-700 mb-1">
                  Person Status Options (comma-separated)
                </label>
                <input
                  id="person-statuses-input"
                  type="text"
                  value={statusesText}
                  onChange={(e) => setStatusesText(e.target.value)}
                  placeholder="Delivered, Come Back Later, Moved"
                  className="w-full min-h-[36px] rounded border border-slate-300 bg-white px-3 py-1 text-xs text-slate-900"
                />
              </div>
            </div>

            {/* Existing Custom Fields */}
            <div className="pt-2 border-t border-slate-200">
              <p className="text-xs font-medium text-slate-800 mb-2">
                Fields Recorded Per Person ({fields.length}/12)
              </p>
              {fields.length === 0 ? (
                <p className="text-[11px] text-slate-500">No custom fields yet. Add fields below.</p>
              ) : (
                <ul className="space-y-1.5 mb-3">
                  {fields.map((f) => (
                    <li
                      key={f.id}
                      className="flex items-center justify-between gap-2 rounded border border-slate-200 bg-white px-3 py-1.5 text-xs"
                    >
                      <div>
                        <span className="font-medium text-slate-900">{f.label}</span>
                        <span className="ml-2 text-[11px] text-slate-500">
                          {f.type}
                          {f.options && f.options.length > 0 ? ` (${f.options.join(', ')})` : ''}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeField(f.id)}
                        aria-label={`Remove ${f.label}`}
                        className="text-slate-400 hover:text-red-700 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              {/* Add Field Mini-Builder */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-12 items-end">
                <div className="sm:col-span-5">
                  <label className="block text-[11px] text-slate-600 mb-1">Add Field Label</label>
                  <input
                    type="text"
                    value={newFieldLabel}
                    onChange={(e) => setNewFieldLabel(e.target.value)}
                    placeholder="e.g. Sets Needed or Spoken To"
                    className="w-full min-h-[34px] rounded border border-slate-300 bg-white px-2.5 py-1 text-xs"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-[11px] text-slate-600 mb-1">Input Type</label>
                  <select
                    value={newFieldType}
                    onChange={(e) => setNewFieldType(e.target.value as ProjectFieldInputType)}
                    className="w-full min-h-[34px] rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                  >
                    <option value="text">Text</option>
                    <option value="number">Number</option>
                    <option value="boolean">Yes / No</option>
                    <option value="select">Dropdown</option>
                  </select>
                </div>
                <div className="sm:col-span-4 flex items-center gap-2">
                  {newFieldType === 'select' && (
                    <input
                      type="text"
                      value={newFieldOptions}
                      onChange={(e) => setNewFieldOptions(e.target.value)}
                      placeholder="Opt1, Opt2"
                      aria-label="Dropdown options"
                      className="flex-1 min-w-0 min-h-[34px] rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                    />
                  )}
                  <button
                    type="button"
                    onClick={addCustomField}
                    disabled={!newFieldLabel.trim() || fields.length >= 12}
                    className="min-h-[34px] inline-flex items-center gap-1 rounded border border-slate-900 bg-white px-3 py-1 text-xs font-medium text-slate-900 hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="h-3 w-3" aria-hidden="true" />
                    <span>Add</span>
                  </button>
                </div>
              </div>
            </div>

            <label className="flex items-center gap-2 pt-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={saveAsTemplate}
                onChange={(e) => setSaveAsTemplate(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300"
              />
              <span>Save this configuration as a reusable custom project type template</span>
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
            <div>
              {mode === 'edit_type' && activeProject && onDeleteProject && (
                confirmDelete ? (
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium text-red-700">Delete project &amp; routes?</span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await onDeleteProject(activeProject.id);
                          onClose();
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="min-h-[34px] rounded bg-red-600 px-3 py-1 text-xs font-medium text-white hover:bg-red-700 cursor-pointer"
                    >
                      Yes, Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="min-h-[34px] rounded border border-slate-300 px-2.5 py-1 text-xs text-slate-700 cursor-pointer"
                    >
                      Keep
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="min-h-[36px] inline-flex items-center gap-1.5 rounded-md border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Delete Project</span>
                  </button>
                )
              )}
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onClose}
                disabled={busy}
                className="min-h-[40px] rounded-md border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy || !name.trim()}
                className="min-h-[40px] rounded-md bg-slate-900 px-5 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                {busy
                  ? 'Saving...'
                  : mode === 'create'
                  ? 'Create Project'
                  : 'Save Project Changes'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
