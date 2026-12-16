import { map } from "rxjs";

import { useObservableValue } from "@/hooks/use-observable-value";
import { eventStore } from "@/lib/nostr";
import type { Project } from "@/lib/project";
import { addressFilters, sync, whileLoading } from "@/lib/relays";
import { TICKET_KINDS } from "@/lib/ticket-actions";
import type { TicketsContent } from "@/lib/tickets";
import { EMPTY_TICKETS, resolveTickets } from "@/lib/tickets";

/** One project's ticketed events, drafts and what's on sale. */
export function useTickets(project: Project): {
  tickets: TicketsContent;
  loaded: boolean;
} {
  const filters = [{ "#a": [project.address], kinds: TICKET_KINDS }];
  const feed = () =>
    sync(
      addressFilters(
        "#a",
        [project.address],
        { kinds: TICKET_KINDS },
        project.members
      )
    );
  const loaded = useObservableValue(feed, [
    project.address,
    project.members.join(","),
  ]);
  const tickets = useObservableValue(
    () =>
      whileLoading(eventStore.timeline(filters), feed()).pipe(
        map((events) => resolveTickets(project, events))
      ),
    [project.address, project.event.id]
  );
  return { loaded: loaded ?? false, tickets: tickets ?? EMPTY_TICKETS };
}
