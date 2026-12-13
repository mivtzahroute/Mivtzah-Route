import { useState } from 'react';
import { Project, RoutePlan } from '../types/app';
import { ProjectTypeLogo } from './MivtzahLogo';
import { EditableText } from './AdminEditable';
import {
  ChevronRight,
  Copy,
  FolderKanban,
  FolderPlus,
  Pencil,
  Route as RouteIcon,
} from 'lucide-react';

interface ProjectsViewProps {
  projects: Project[];
  routes: RoutePlan[];
  activeProjectId: string;
  onOpenProject: (projectId: string) => void;
  onCreateProject: () => void;
  onEditProject: (projectId: string) => void;
  onDuplicateProject: (project: Project) => Promise<void>;
}

export function ProjectsView({
  projects,
  routes,
  activeProjectId,
  onOpenProject,
  onCreateProject,
  onEditProject,
  onDuplicateProject,
}: ProjectsViewProps) {
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);

  return (
    <div className="min-h-full bg-[#F7F9FC] px-4 py-6 sm:px-8 sm:py-9">
      <div className="mx-auto max-w-6xl space-y-6">
        {/* Page Header */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b border-slate-200 pb-5">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              <EditableText textKey="projects_title" defaultText="Projects" />
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-slate-500">
              <EditableText
                textKey="projects_subtitle"
                defaultText="Open a project to add contacts, build or divide routes, and duplicate projects or routes."
              />
            </p>
          </div>

          <button
            type="button"
            onClick={onCreateProject}
            className="min-h-[40px] inline-flex items-center justify-center gap-2 rounded-full bg-[#0D7A6B] px-5 py-2 text-xs font-semibold text-white hover:bg-[#0A6357] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FolderPlus className="h-4 w-4" aria-hidden="true" />
            <EditableText textKey="projects_new_btn" defaultText="New Project" />
          </button>
        </div>

        {/* Projects Grid */}
        {projects.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-50 text-[#0D7A6B]">
              <FolderKanban className="h-6 w-6" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <h2 className="font-display text-base font-bold text-slate-900">
                <EditableText textKey="projects_empty_title" defaultText="No projects yet" />
              </h2>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                <EditableText
                  textKey="projects_empty_sub"
                  defaultText="Create a project (for example, Shabbos Candles, Menorahs, or Matzah) to add contacts, divide routes, and keep stops deduplicated."
                  multiline
                />
              </p>
            </div>
            <button
              type="button"
              onClick={onCreateProject}
              className="min-h-[40px] inline-flex items-center gap-2 rounded-full bg-[#0D7A6B] px-5 py-2 text-xs font-semibold text-white hover:bg-[#0A6357] cursor-pointer"
            >
              <FolderPlus className="h-4 w-4" aria-hidden="true" />
              <EditableText textKey="projects_create_first_btn" defaultText="Create First Project" />
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {projects.map((project) => {
              const projRoutes = routes.filter((r) => r.projectId === project.id);
              const totalStops = projRoutes.reduce((acc, r) => acc + (r.stopsCount || 0), 0);
              const doneStops = projRoutes.reduce((acc, r) => acc + (r.checkedInCount || 0), 0);
              const pct = totalStops > 0 ? Math.min(100, Math.round((doneStops / totalStops) * 100)) : 0;
              const contactCount = project.contactIds?.length || 0;
              const isSelected = project.id === activeProjectId;
              const isDuplicating = duplicatingId === project.id;

              return (
                <div
                  key={project.id}
                  onClick={() => onOpenProject(project.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onOpenProject(project.id);
                    }
                  }}
                  role="button"
                  tabIndex={0}
                  className={`group flex flex-col justify-between rounded-2xl border bg-white p-5 text-left transition-all cursor-pointer ${
                    isSelected
                      ? 'border-[#0D7A6B] shadow-sm ring-1 ring-[#0D7A6B]/15'
                      : 'border-slate-200 hover:border-[#0D7A6B]/60 hover:shadow-sm'
                  }`}
                >
                  <div className="space-y-4">
                    {/* Project Top Row */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-3 min-w-0">
                        <ProjectTypeLogo
                          typeId={project.projectTypeId}
                          typeName={project.projectTypeName}
                          size="md"
                        />
                        <div className="min-w-0">
                          <h2 className="font-display text-base font-bold text-slate-900 truncate group-hover:text-[#005147] transition-colors">
                            {project.name}
                          </h2>
                          <p className="text-[11px] font-medium text-slate-500 truncate">
                            {project.projectTypeName || 'Outreach Project'}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={isDuplicating}
                          onClick={async (e) => {
                            e.stopPropagation();
                            setDuplicatingId(project.id);
                            try {
                              await onDuplicateProject(project);
                            } finally {
                              setDuplicatingId(null);
                            }
                          }}
                          aria-label={`Duplicate ${project.name}`}
                          title="Duplicate Project (with contacts & routes)"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-teal-50 hover:text-[#0D7A6B] disabled:opacity-40 cursor-pointer"
                        >
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onEditProject(project.id);
                          }}
                          aria-label={`Edit ${project.name}`}
                          title="Edit Project"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {/* Metrics Row */}
                    <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 border border-slate-100 px-3 py-2.5">
                      <div>
                        <p className="text-[10px] font-medium uppercase tracking-wide text-slate-400">
                          <EditableText textKey="projects_metric_contacts" defaultText="Contacts" />
                        </p>
                        <p className="mt-0.5 font-mono text-sm font-bold text-slate-900 tabular-nums">
                          {contactCount}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] font-medium uppercase tracking-wide text-slate-400">
                          <EditableText textKey="projects_metric_routes" defaultText="Routes" />
                        </p>
                        <p className="mt-0.5 font-mono text-sm font-bold text-slate-900 tabular-nums">
                          {projRoutes.length}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] font-medium uppercase tracking-wide text-slate-400">
                          <EditableText textKey="projects_metric_stops" defaultText="Stops" />
                        </p>
                        <p className="mt-0.5 font-mono text-sm font-bold text-slate-900 tabular-nums">
                          {doneStops}/{totalStops}
                        </p>
                      </div>
                    </div>

                    {/* Progress bar when stops exist */}
                    {totalStops > 0 && (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-slate-500">
                            <EditableText textKey="projects_metric_progress" defaultText="Progress" />
                          </span>
                          <span className="font-mono font-semibold text-[#0D7A6B] tabular-nums">
                            {pct}%
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#0D7A6B] transition-all"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Footer CTA */}
                  <div className="mt-5 pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-semibold text-[#0D7A6B]">
                    <span className="inline-flex items-center gap-1.5">
                      <RouteIcon className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {isDuplicating
                          ? 'Duplicating project...'
                          : projRoutes.length === 0
                          ? 'Open Project'
                          : `Open · ${projRoutes.length} ${projRoutes.length === 1 ? 'Route' : 'Routes'}`}
                      </span>
                    </span>
                    <ChevronRight
                      className="h-4 w-4 transition-transform group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
