import type { ReactNode } from "react";
import { lazy, Suspense, useEffect } from "react";
import { Link, Redirect, useLocation } from "wouter";

import { usePlaces } from "@/components/app-link";
import { TopBar } from "@/components/top-bar";
import { buttonVariants } from "@/components/ui/button";
import { Empty, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import type { WebsiteConfig } from "@/config";
import {
  BLOG_SEGMENT,
  blogPath,
  parsePostParam,
  postName,
  postPath,
} from "@/features/blog/blog-context";
import {
  BRANDING_SEGMENT,
  parseBrandParam,
} from "@/features/branding/branding-context";
import {
  CATALOGS_SEGMENT,
  parseCatalogParam,
} from "@/features/catalogs/catalogs-context";
import {
  DOCS_SEGMENT,
  docsPath,
  pagePath,
  parsePageParam,
} from "@/features/docs/docs-context";
import {
  DRIVE_SEGMENT,
  parseFolderParam,
} from "@/features/drive/drive-context";
import {
  eventName,
  eventPath,
  parseEventParam,
  TICKETS_SEGMENT,
  ticketsPath,
} from "@/features/tickets/tickets-context";
import { useBlog } from "@/hooks/use-blog";
import { useProjectContent } from "@/hooks/use-project-content";
import { useSources } from "@/hooks/use-sources";
import { useTickets } from "@/hooks/use-tickets";
import { useVisit } from "@/hooks/use-visit";
import { hasBlossom } from "@/lib/blossom";
import type { BrandsContent } from "@/lib/brands";
import { EMPTY_BRANDS } from "@/lib/brands";
import type { CatalogsContent } from "@/lib/catalogs";
import { EMPTY_CATALOGS } from "@/lib/catalogs";
import type { DocsContent } from "@/lib/docs";
import { EMPTY_DOCS } from "@/lib/docs";
import type { Board } from "@/lib/model";
import type { Project } from "@/lib/project";
import type { PlaceKind } from "@/lib/search";
import { ticketsSiteOf, websiteOf } from "@/lib/websites";

// Each project tool loads on demand so opening one never downloads the rest.
const ProjectPage = lazy(async () => {
  const module = await import("@/features/projects/project-page");
  return { default: module.ProjectPage };
});

const TablePage = lazy(async () => {
  const module = await import("@/features/crm/table-page");
  return { default: module.TablePage };
});

const DocsPage = lazy(async () => {
  const module = await import("@/features/docs/docs-page");
  return { default: module.DocsPage };
});

const PageView = lazy(async () => {
  const module = await import("@/features/docs/page-view");
  return { default: module.PageView };
});

const BlogPage = lazy(async () => {
  const module = await import("@/features/blog/blog-page");
  return { default: module.BlogPage };
});

const PostView = lazy(async () => {
  const module = await import("@/features/blog/post-view");
  return { default: module.PostView };
});

const DriveRoute = lazy(async () => {
  const module = await import("@/features/drive/drive-page");
  return { default: module.DriveRoute };
});

const CatalogsView = lazy(async () => {
  const module = await import("@/features/catalogs/catalogs-view");
  return { default: module.CatalogsView };
});

const BrandingView = lazy(async () => {
  const module = await import("@/features/branding/branding-view");
  return { default: module.BrandingView };
});

const TicketsPage = lazy(async () => {
  const module = await import("@/features/tickets/tickets-page");
  return { default: module.TicketsPage };
});

const EventView = lazy(async () => {
  const module = await import("@/features/tickets/event-view");
  return { default: module.EventView };
});

/** The place a link in the project opens, for the places the user opened lately. */
function usePlaceAt(
  project: Project | undefined,
  segment: string | undefined,
  param: string | undefined
): { kind: PlaceKind; id: string } | undefined {
  const { tables } = usePlaces();
  if (!project) {
    return undefined;
  }
  // Pages, folders and records sit in the project; their ids follow its address.
  const inside = (kind: PlaceKind, id?: string) =>
    id ? { id: `${project.address}/${id}`, kind } : undefined;
  // Events aren't among the places opened lately.
  if (segment === TICKETS_SEGMENT && ticketsSiteOf(project)) {
    return undefined;
  }
  switch (segment) {
    case undefined: {
      return { id: project.address, kind: "project" };
    }
    case DOCS_SEGMENT: {
      return inside("doc", param && parsePageParam(param));
    }
    case DRIVE_SEGMENT: {
      return inside("folder", param && parseFolderParam(param));
    }
    case CATALOGS_SEGMENT: {
      return inside("catalog", param && parseCatalogParam(param));
    }
    case BRANDING_SEGMENT: {
      return inside("brand", param && parseBrandParam(param));
    }
    case BLOG_SEGMENT: {
      return inside("post", param && parsePostParam(param));
    }
    default: {
      if (param) {
        return inside("record", param);
      }
      const table = tables
        .get(project.address)
        ?.find((item) => item.slug === segment);
      return table && { id: table.address, kind: "table" };
    }
  }
}

function NotFound({
  title,
  href,
  label,
}: {
  title: string;
  href: string;
  label: string;
}) {
  return (
    <Empty>
      <EmptyTitle>{title}</EmptyTitle>
      <Link className={buttonVariants({ variant: "outline" })} href={href}>
        {label}
      </Link>
    </Empty>
  );
}

function Loading() {
  return (
    <main aria-busy className="flex grow flex-col gap-4 px-4 pt-4 pb-8 sm:px-6">
      <Skeleton className="h-9 w-64 rounded-full" />
      <Skeleton className="min-h-64 grow rounded-2xl" />
    </main>
  );
}

function RouteLoading() {
  return (
    <>
      <TopBar crumbs={[]} />
      <Loading />
    </>
  );
}

interface ProjectViewProps {
  project: Project;
  /** The project's doc pages. */
  docs: DocsContent;
  /** The project's catalogs and links. */
  catalogs: CatalogsContent;
  /** The project's brands and their parts. */
  brands: BrandsContent;
  projects: Project[];
  boards: Board[];
  tableSlug?: string;
  recordId?: string;
  pubkey: string;
}

function ProjectView({
  project,
  tableSlug,
  recordId,
  ...props
}: ProjectViewProps) {
  const { content, loaded } = useProjectContent(project);
  // Connectors' profiles, for the names on records they wrote.
  useSources(content);
  if (!tableSlug) {
    return (
      <Suspense fallback={<RouteLoading />}>
        <ProjectPage
          content={content}
          loaded={loaded}
          project={project}
          {...props}
        />
      </Suspense>
    );
  }
  const table = content?.tables.find(
    (item) => item.slug === tableSlug.toLowerCase()
  );
  if (content && table) {
    return (
      <Suspense fallback={<RouteLoading />}>
        <TablePage
          content={content}
          key={table.id}
          loaded={loaded}
          project={project}
          pubkey={props.pubkey}
          recordId={recordId}
          table={table}
        />
      </Suspense>
    );
  }
  return (
    <>
      <TopBar crumbs={[{ href: `/p/${project.slug}`, label: project.title }]} />
      {loaded ? (
        <NotFound
          href={`/p/${project.slug}`}
          label={project.title}
          title="Table not found"
        />
      ) : (
        <Loading />
      )}
    </>
  );
}

interface DocsViewProps {
  project: Project;
  docs: DocsContent;
  loaded: boolean;
  /** The page part of the link: its title, then its id. */
  pageParam?: string;
  pubkey: string;
}

function DocsView({ project, docs, loaded, pageParam, pubkey }: DocsViewProps) {
  const [, navigate] = useLocation();
  const id = pageParam ? parsePageParam(pageParam) : undefined;
  const page = id ? docs.byId.get(id) : undefined;
  const path = page ? pagePath(project, page) : undefined;
  // The link follows the title as it changes; any title before the id still opens the page.
  useEffect(() => {
    if (path && pageParam && !path.endsWith(`/${pageParam}`)) {
      navigate(path, { replace: true });
    }
  }, [navigate, pageParam, path]);

  if (!pageParam) {
    return (
      <Suspense fallback={<RouteLoading />}>
        <DocsPage
          docs={docs}
          loaded={loaded}
          project={project}
          pubkey={pubkey}
        />
      </Suspense>
    );
  }
  if (page) {
    return (
      <Suspense fallback={<RouteLoading />}>
        <PageView docs={docs} page={page} project={project} pubkey={pubkey} />
      </Suspense>
    );
  }
  return (
    <>
      <TopBar
        crumbs={[
          { href: `/p/${project.slug}`, label: project.title },
          { href: docsPath(project), label: "Docs" },
        ]}
      />
      {loaded ? (
        <NotFound
          href={docsPath(project)}
          label="Docs"
          title="Page not found"
        />
      ) : (
        <Loading />
      )}
    </>
  );
}

interface BlogViewProps {
  project: Project;
  website: WebsiteConfig;
  /** The post part of the link: its title, then its id. */
  postParam?: string;
  pubkey: string;
}

function BlogView({ project, website, postParam, pubkey }: BlogViewProps) {
  const [, navigate] = useLocation();
  const { blog, loaded } = useBlog(project, website);
  const id = postParam ? parsePostParam(postParam) : undefined;
  const post = id ? blog.byId.get(id) : undefined;
  const path = post ? postPath(project, post, postName(post)) : undefined;
  // The link follows the title as it changes; any title before the id still opens the post.
  useEffect(() => {
    if (path && postParam && !path.endsWith(`/${postParam}`)) {
      navigate(path, { replace: true });
    }
  }, [navigate, postParam, path]);

  if (!postParam) {
    return (
      <Suspense fallback={<RouteLoading />}>
        <BlogPage
          blog={blog}
          loaded={loaded}
          project={project}
          pubkey={pubkey}
          website={website}
        />
      </Suspense>
    );
  }
  if (post) {
    return (
      <Suspense fallback={<RouteLoading />}>
        <PostView
          blog={blog}
          key={post.id}
          post={post}
          project={project}
          pubkey={pubkey}
          website={website}
        />
      </Suspense>
    );
  }
  return (
    <>
      <TopBar
        crumbs={[
          { href: `/p/${project.slug}`, label: project.title },
          { href: blogPath(project), label: "Blog" },
        ]}
      />
      {loaded ? (
        <NotFound
          href={blogPath(project)}
          label="Blog"
          title="Post not found"
        />
      ) : (
        <Loading />
      )}
    </>
  );
}

interface TicketsViewProps {
  project: Project;
  website: WebsiteConfig;
  /** The event part of the link: its name, then its id. */
  eventParam?: string;
  pubkey: string;
}

function TicketsView({
  project,
  website,
  eventParam,
  pubkey,
}: TicketsViewProps) {
  const [, navigate] = useLocation();
  const { tickets, loaded } = useTickets(project);
  const id = eventParam ? parseEventParam(eventParam) : undefined;
  const event = id ? tickets.byId.get(id) : undefined;
  const path = event
    ? eventPath(project, event, eventName(event, website))
    : undefined;
  // The link follows the name as it changes; any name before the id still opens the event.
  useEffect(() => {
    if (path && eventParam && !path.endsWith(`/${eventParam}`)) {
      navigate(path, { replace: true });
    }
  }, [navigate, eventParam, path]);

  if (!eventParam) {
    return (
      <Suspense fallback={<RouteLoading />}>
        <TicketsPage
          loaded={loaded}
          project={project}
          pubkey={pubkey}
          tickets={tickets}
          website={website}
        />
      </Suspense>
    );
  }
  if (event) {
    return (
      <Suspense fallback={<RouteLoading />}>
        <EventView
          event={event}
          key={event.id}
          project={project}
          pubkey={pubkey}
          website={website}
        />
      </Suspense>
    );
  }
  return (
    <>
      <TopBar
        crumbs={[
          { href: `/p/${project.slug}`, label: project.title },
          { href: ticketsPath(project), label: "Tickets" },
        ]}
      />
      {loaded ? (
        <NotFound
          href={ticketsPath(project)}
          label="Tickets"
          title="Event not found"
        />
      ) : (
        <Loading />
      )}
    </>
  );
}

interface ProjectRouteProps extends Omit<
  ProjectViewProps,
  "project" | "docs" | "catalogs" | "brands"
> {
  slug: string;
  loaded: boolean;
  /** Every project's doc pages, by project address. */
  docs: Map<string, DocsContent>;
  docsLoaded: boolean;
  /** Every project's catalogs and links, by project address. */
  catalogs: Map<string, CatalogsContent>;
  catalogsLoaded: boolean;
  /** Every project's brands, by project address. */
  brands: Map<string, BrandsContent>;
  brandsLoaded: boolean;
}

/** A project's catalogs, brands or docs, if the segment names one of them. */
function contentView({
  project,
  segment,
  param,
  pubkey,
  docs,
  docsLoaded,
  catalogs,
  catalogsLoaded,
  brands,
  brandsLoaded,
}: Pick<
  ProjectRouteProps,
  | "docs"
  | "docsLoaded"
  | "catalogs"
  | "catalogsLoaded"
  | "brands"
  | "brandsLoaded"
  | "pubkey"
> & {
  project: Project;
  segment?: string;
  /** What follows the segment in the link, like a catalog or page. */
  param?: string;
}): ReactNode {
  switch (segment) {
    case CATALOGS_SEGMENT: {
      return (
        <Suspense fallback={<RouteLoading />}>
          <CatalogsView
            catalogParam={param}
            content={catalogs.get(project.address) ?? EMPTY_CATALOGS}
            key={project.address}
            loaded={catalogsLoaded}
            project={project}
            pubkey={pubkey}
          />
        </Suspense>
      );
    }
    case BRANDING_SEGMENT: {
      return (
        <Suspense fallback={<RouteLoading />}>
          <BrandingView
            brandParam={param}
            content={brands.get(project.address) ?? EMPTY_BRANDS}
            key={project.address}
            loaded={brandsLoaded}
            project={project}
            pubkey={pubkey}
          />
        </Suspense>
      );
    }
    case DOCS_SEGMENT: {
      return (
        <DocsView
          docs={docs.get(project.address) ?? EMPTY_DOCS}
          key={project.address}
          loaded={docsLoaded}
          pageParam={param}
          project={project}
          pubkey={pubkey}
        />
      );
    }
    default: {
      return null;
    }
  }
}

export function ProjectRoute({
  slug,
  loaded,
  projects,
  docs,
  docsLoaded,
  catalogs,
  catalogsLoaded,
  brands,
  brandsLoaded,
  ...props
}: ProjectRouteProps) {
  const project = projects.find((item) => item.slug === slug.toLowerCase());
  const segment = props.tableSlug?.toLowerCase();
  useVisit(props.pubkey, usePlaceAt(project, segment, props.recordId));
  if (project && segment === DRIVE_SEGMENT) {
    // Only teams with somewhere to keep files have a Drive.
    return hasBlossom() ? (
      <Suspense fallback={<RouteLoading />}>
        <DriveRoute
          folderParam={props.recordId}
          key={project.address}
          project={project}
          pubkey={props.pubkey}
        />
      </Suspense>
    ) : (
      <Redirect replace to={`/p/${project.slug}`} />
    );
  }
  if (project && segment === BLOG_SEGMENT) {
    // Only projects a website lists in config.json have a blog.
    const website = websiteOf(project);
    return website ? (
      <BlogView
        key={project.address}
        postParam={props.recordId}
        project={project}
        pubkey={props.pubkey}
        website={website}
      />
    ) : (
      <Redirect replace to={`/p/${project.slug}`} />
    );
  }
  // Only projects a website lists in config.json with tickets on sell them;
  // elsewhere `tickets` can be a table's link.
  const ticketsSite =
    project && segment === TICKETS_SEGMENT ? ticketsSiteOf(project) : undefined;
  if (project && ticketsSite) {
    return (
      <TicketsView
        eventParam={props.recordId}
        key={project.address}
        project={project}
        pubkey={props.pubkey}
        website={ticketsSite}
      />
    );
  }
  const content =
    project &&
    contentView({
      brands,
      brandsLoaded,
      catalogs,
      catalogsLoaded,
      docs,
      docsLoaded,
      param: props.recordId,
      project,
      pubkey: props.pubkey,
      segment,
    });
  if (content) {
    return content;
  }
  if (project) {
    return (
      <ProjectView
        brands={brands.get(project.address) ?? EMPTY_BRANDS}
        catalogs={catalogs.get(project.address) ?? EMPTY_CATALOGS}
        docs={docs.get(project.address) ?? EMPTY_DOCS}
        key={project.address}
        project={project}
        projects={projects}
        {...props}
      />
    );
  }
  return (
    <>
      <TopBar crumbs={[{ href: "/", label: "Home" }]} />
      {loaded ? (
        <NotFound href="/" label="Home" title="Project not found" />
      ) : (
        <Loading />
      )}
    </>
  );
}
