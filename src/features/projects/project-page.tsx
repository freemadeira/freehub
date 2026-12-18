import { cn } from "cn";
import { PlusIcon, Settings2Icon, UploadIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useRef, useState } from "react";
import { Link } from "wouter";

import { IconButton } from "@/components/icon-button";
import { Section } from "@/components/page-section";
import { ProjectAvatar } from "@/components/project-avatar";
import { TopBar } from "@/components/top-bar";
import { Button, buttonVariants } from "@/components/ui/button";
import { Empty, EmptyDescription } from "@/components/ui/empty";
import { FluidTooltip } from "@/components/ui/fluid-tooltip";
import { Skeleton } from "@/components/ui/skeleton";
import { boardPath } from "@/features/board/board-context";
import {
  BoardCard,
  CARD_SURFACE,
  MemberAvatars,
} from "@/features/boards/board-card";
import { BoardDialog } from "@/features/boards/board-dialog";
import { BrandGrid } from "@/features/branding/brand-card";
import { NewBrandDialog } from "@/features/branding/brand-dialog";
import { CatalogGrid } from "@/features/catalogs/catalog-card";
import { CatalogDialog } from "@/features/catalogs/catalog-dialog";
import { NewTableDialog } from "@/features/crm/new-table-dialog";
import { TableIcon } from "@/features/crm/table-icon";
import { PageGrid, useNewPage } from "@/features/docs/docs-page";
import { drivePath } from "@/features/drive/drive-context";
import { RecentFiles } from "@/features/drive/recent-files";
import { recentFiles } from "@/features/drive/use-drive-entries";
import { PinButton } from "@/features/home/pin-controls";
import { ProjectDialog } from "@/features/projects/project-dialog";
import { useDriveContent, useDriveMarks } from "@/hooks/use-drive";
import { hasBlossom } from "@/lib/blossom";
import type { BrandsContent } from "@/lib/brands";
import type { CatalogsContent } from "@/lib/catalogs";
import type { CrmRecord, CrmTable, ProjectContent } from "@/lib/crm";
import { firstValue, stageField } from "@/lib/crm";
import type { DocsContent } from "@/lib/docs";
import { uploadFiles } from "@/lib/drive-upload";
import type { Board } from "@/lib/model";
import { canEdit } from "@/lib/model";
import { SWATCH_COLORS } from "@/lib/palette";
import { tablePath } from "@/lib/paths";
import type { Project } from "@/lib/project";
import { inProject } from "@/lib/project";

/** Share of records in each stage, as one bar split by stage color. */
function StageBar({
  table,
  records,
}: {
  table: CrmTable;
  records: CrmRecord[];
}) {
  const stage = stageField(table);
  if (!stage || records.length === 0) {
    return null;
  }
  const parts = stage.options
    .map((option) => ({
      count: records.filter(
        (record) => firstValue(record, stage.id) === option.id
      ).length,
      option,
    }))
    .filter((part) => part.count > 0);
  const won = parts
    .filter((part) => part.option.kind === "won")
    .reduce((sum, part) => sum + part.count, 0);
  const wonLabel = stage.options.find((option) => option.kind === "won")?.label;
  return (
    <div className="mt-auto flex flex-col gap-2 pt-2">
      <div className="flex h-2 gap-0.5 overflow-hidden rounded-full">
        <FluidTooltip.Group>
          {parts.map(({ option, count }) => (
            <FluidTooltip.Root key={option.id}>
              <FluidTooltip.Trigger>
                <span
                  className={cn(
                    "h-full first:rounded-l-full last:rounded-r-full",
                    SWATCH_COLORS[option.color]
                  )}
                  style={{ flexGrow: count }}
                />
              </FluidTooltip.Trigger>
              <FluidTooltip.Content>
                {option.label} <span className="tabular-nums">{count}</span>
              </FluidTooltip.Content>
            </FluidTooltip.Root>
          ))}
        </FluidTooltip.Group>
      </div>
      {wonLabel && (
        <span className="text-muted-foreground text-xs">
          <span className="text-foreground font-medium tabular-nums">
            {won}
          </span>{" "}
          {wonLabel.toLowerCase()}
        </span>
      )}
    </div>
  );
}

function TableCard({
  project,
  table,
  records,
}: {
  project: Project;
  table: CrmTable;
  records: CrmRecord[];
}) {
  return (
    <Link className={CARD_SURFACE} href={tablePath(project, table)}>
      <div className="flex items-center gap-3">
        <span className="bg-muted flex size-8 shrink-0 items-center justify-center rounded-lg">
          <TableIcon className="size-4" icon={table.icon} />
        </span>
        <h3 className="min-w-0 truncate leading-snug font-medium">
          {table.title}
        </h3>
        <span className="text-muted-foreground ml-auto text-sm tabular-nums">
          {records.length}
        </span>
      </div>
      {table.description && (
        <p className="text-muted-foreground line-clamp-2 text-sm">
          {table.description}
        </p>
      )}
      <StageBar records={records} table={table} />
    </Link>
  );
}

/** Recent files shown on the project page. */
const RECENT_SHOWN = 6;

/** Files lately opened or added in the project's Drive, and a way to add more. */
function DriveSection({
  project,
  pubkey,
  editable,
}: {
  project: Project;
  pubkey: string;
  editable: boolean;
}) {
  const { content, loaded } = useDriveContent(project);
  const marks = useDriveMarks(pubkey, project);
  const files = recentFiles(content, marks).slice(0, RECENT_SHOWN);
  const filePicker = useRef<HTMLInputElement>(null);

  let body: ReactNode = (
    <p className="text-muted-foreground text-sm">
      No files in this project yet.
    </p>
  );
  if (files.length > 0) {
    body = <RecentFiles files={files} project={project} />;
  } else if (!loaded) {
    body = (
      <div
        aria-busy
        className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6"
      >
        <Skeleton className="aspect-4/3 rounded-2xl" />
        <Skeleton className="aspect-4/3 rounded-2xl" />
      </div>
    );
  }

  return (
    <Section
      action={
        <div className="flex items-center gap-2">
          {editable && (
            <Button onClick={() => filePicker.current?.click()} variant="ghost">
              <UploadIcon />
              Upload
            </Button>
          )}
          <Link
            className={buttonVariants({ variant: "outline" })}
            href={drivePath(project)}
          >
            Open Drive
          </Link>
        </div>
      }
      title="Drive"
    >
      {body}
      <input
        aria-label="Upload files"
        className="sr-only"
        multiple
        onChange={(event) => {
          const picked = [...(event.target.files ?? [])];
          event.target.value = "";
          if (picked.length > 0) {
            uploadFiles(picked, { project });
          }
        }}
        ref={filePicker}
        tabIndex={-1}
        type="file"
      />
    </Section>
  );
}

/** The project's brands, and a way to start one. */
function BrandingSection({
  project,
  brands,
  editable,
}: {
  project: Project;
  brands: BrandsContent;
  editable: boolean;
}) {
  const [creating, setCreating] = useState(false);
  return (
    <Section
      action={
        editable && (
          <Button onClick={() => setCreating(true)} variant="outline">
            <PlusIcon />
            New brand
          </Button>
        )
      }
      title="Branding"
    >
      {brands.brands.length > 0 ? (
        <BrandGrid content={brands} project={project} />
      ) : (
        <p className="text-muted-foreground text-sm">
          No brands in this project yet.
        </p>
      )}
      {editable && (
        <NewBrandDialog
          onOpenChange={setCreating}
          open={creating}
          project={project}
        />
      )}
    </Section>
  );
}

interface ProjectPageProps {
  project: Project;
  docs: DocsContent;
  /** The project's catalogs and links. */
  catalogs: CatalogsContent;
  /** The project's brands and their parts. */
  brands: BrandsContent;
  projects: Project[];
  boards: Board[];
  content?: ProjectContent;
  loaded: boolean;
  pubkey: string;
}

export function ProjectPage({
  project,
  docs,
  catalogs,
  brands,
  projects,
  boards,
  content,
  loaded,
  pubkey,
}: ProjectPageProps) {
  const [dialog, setDialog] = useState<
    "settings" | "board" | "table" | "catalog"
  >();
  const newPage = useNewPage(project, docs);
  const editable = canEdit(project, pubkey);
  const projectBoards = boards.filter((board) => inProject(board, project));
  const tables = content?.tables ?? [];
  const dialogProps = (name: "settings" | "board" | "table" | "catalog") => ({
    onOpenChange: (open: boolean) => setDialog(open ? name : undefined),
    open: dialog === name,
  });

  let crm: ReactNode = (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {tables.map((table) => (
        <TableCard
          key={table.id}
          project={project}
          records={content?.byTable.get(table.id) ?? []}
          table={table}
        />
      ))}
    </div>
  );
  if (tables.length === 0 && !loaded) {
    crm = (
      <div aria-busy className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Skeleton className="h-36 rounded-2xl" />
        <Skeleton className="h-36 rounded-2xl max-sm:hidden" />
        <Skeleton className="h-36 rounded-2xl max-lg:hidden" />
      </div>
    );
  } else if (tables.length === 0) {
    crm = editable ? (
      <Empty className="bg-muted/60 rounded-2xl py-10">
        <EmptyDescription className="mt-0 max-w-sm">
          Track merchants, deals or contacts in tables with your own fields and
          stages.
        </EmptyDescription>
        <Button onClick={() => setDialog("table")}>
          <PlusIcon />
          New table
        </Button>
      </Empty>
    ) : (
      <p className="text-muted-foreground text-sm">
        No tables in this project yet.
      </p>
    );
  }

  return (
    <>
      <TopBar
        crumbs={[
          { icon: <ProjectAvatar project={project} />, label: project.title },
        ]}
      >
        <PinButton pin={{ address: project.address, type: "project" }} />
      </TopBar>
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-10 px-4 pt-4 pb-10 sm:px-6">
        <header className="flex flex-wrap items-start gap-4">
          <ProjectAvatar project={project} size="lg" />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h2 className="text-2xl font-semibold tracking-tight">
              {project.title}
            </h2>
            {project.description && (
              <p className="text-muted-foreground max-w-2xl text-sm">
                {project.description}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            <MemberAvatars members={project.members} />
            {project.creator === pubkey && (
              <IconButton
                label="Project settings"
                onClick={() => setDialog("settings")}
              >
                <Settings2Icon />
              </IconButton>
            )}
          </div>
        </header>
        <Section
          action={
            editable &&
            tables.length > 0 && (
              <Button onClick={() => setDialog("table")} variant="outline">
                <PlusIcon />
                New table
              </Button>
            )
          }
          title="CRM"
        >
          {crm}
        </Section>
        <Section
          action={
            editable && (
              <Button onClick={() => setDialog("board")} variant="outline">
                <PlusIcon />
                New board
              </Button>
            )
          }
          title="Boards"
        >
          {projectBoards.length > 0 ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {projectBoards.map((board) => (
                <BoardCard
                  board={board}
                  href={boardPath(board, boards)}
                  key={board.address}
                />
              ))}
            </div>
          ) : (
            <p className="text-muted-foreground text-sm">
              No boards in this project yet.
            </p>
          )}
        </Section>
        <Section
          action={
            editable && (
              <Button onClick={newPage} variant="outline">
                <PlusIcon />
                New page
              </Button>
            )
          }
          title="Docs"
        >
          {docs.roots.length > 0 ? (
            <PageGrid pages={docs.roots} project={project} />
          ) : (
            <p className="text-muted-foreground text-sm">
              No pages in this project yet.
            </p>
          )}
        </Section>
        <Section
          action={
            editable && (
              <Button onClick={() => setDialog("catalog")} variant="outline">
                <PlusIcon />
                New catalog
              </Button>
            )
          }
          title="Catalogs"
        >
          {catalogs.catalogs.length > 0 ? (
            <CatalogGrid content={catalogs} project={project} pubkey={pubkey} />
          ) : (
            <p className="text-muted-foreground text-sm">
              No catalogs in this project yet.
            </p>
          )}
        </Section>
        <BrandingSection
          brands={brands}
          editable={editable}
          project={project}
        />
        {hasBlossom() && (
          <DriveSection editable={editable} project={project} pubkey={pubkey} />
        )}
      </main>
      <ProjectDialog
        {...dialogProps("settings")}
        project={project}
        projects={projects}
        pubkey={pubkey}
      />
      <BoardDialog
        {...dialogProps("board")}
        boards={boards}
        project={project}
        projects={projects}
        pubkey={pubkey}
      />
      <CatalogDialog {...dialogProps("catalog")} project={project} />
      <NewTableDialog
        {...dialogProps("table")}
        project={project}
        pubkey={pubkey}
        tables={tables}
      />
    </>
  );
}
