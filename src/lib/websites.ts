import type { WebsiteConfig } from "@/config";
import { getConfig } from "@/config";
import { RESERVED_TABLE_SLUGS } from "@/lib/crm";
import type { Project } from "@/lib/project";

/** Where a project's blog lives, after its tables: `/p/:project/blog`. */
export const BLOG_SEGMENT = "blog";
/** Where a project's ticketed events live, after its tables: `/p/:project/tickets`. */
export const TICKETS_SEGMENT = "tickets";

export function blogPath(project: Pick<Project, "slug">): string {
  return `/p/${project.slug}/${BLOG_SEGMENT}`;
}

export function ticketsPath(project: Pick<Project, "slug">): string {
  return `/p/${project.slug}/${TICKETS_SEGMENT}`;
}

/** The website whose blog the project writes, if one lists it in `config.json` with its blog on. */
export function websiteOf(
  project: Pick<Project, "address">
): WebsiteConfig | undefined {
  return getConfig().websites.find(
    (website) => website.blog && website.project === project.address
  );
}

/** The website that sells tickets for the project's events, if `config.json` gives it tickets. */
export function ticketsSiteOf(
  project: Pick<Project, "address">
): WebsiteConfig | undefined {
  return getConfig().websites.find(
    (website) => website.tickets && website.project === project.address
  );
}

/**
 * The table links the project's own pages take: its tickets' too, at
 * `/p/:project/tickets`, only when it sells them, so a "Tickets" table
 * elsewhere keeps its link.
 */
export function reservedTableSlugs(
  project: Pick<Project, "address">
): readonly string[] {
  return ticketsSiteOf(project)
    ? [...RESERVED_TABLE_SLUGS, "tickets"]
    : RESERVED_TABLE_SLUGS;
}
