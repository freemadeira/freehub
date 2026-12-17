import type { NostrEvent } from "applesauce-core/helpers/event";
import { getTagValue } from "applesauce-core/helpers/event";
import type { Filter } from "applesauce-core/helpers/filter";
import { unixNow } from "applesauce-core/helpers/time";
import { useEffect, useState } from "react";
import { of } from "rxjs";

import { useObservableValue } from "@/hooks/use-observable-value";
import { useSubscriptions } from "@/hooks/use-subscriptions";
import { catalogReaders } from "@/lib/catalog-actions";
import type { CrmTable } from "@/lib/crm";
import type { DocsContent } from "@/lib/docs";
import { inboxStore } from "@/lib/inbox";
import { isArchived, isRead } from "@/lib/inbox-marks";
import type { Board } from "@/lib/model";
import {
  CARD_KIND,
  CATALOG_KIND,
  CRM_RECORD_KIND,
  DELETE_KIND,
  DOC_PAGE_KIND,
  DRIVE_FILE_KIND,
  EDIT_KIND,
  LINK_KIND,
  pushToMap,
  READING_KIND,
  withEdits,
} from "@/lib/model";
import { eventStore } from "@/lib/nostr";
import type {
  NotificationScope,
  NotificationTarget,
} from "@/lib/notification-targets";
import { locateNotification } from "@/lib/notification-targets";
import type { Notification } from "@/lib/notifications";
import {
  deriveNotifications,
  hasArrived,
  notificationFilters,
  notificationSubject,
} from "@/lib/notifications";
import type { Project } from "@/lib/project";
import { sync, whileLoading } from "@/lib/relays";
import type { Subscriptions } from "@/lib/subscriptions";
import { cardSubject } from "@/lib/subscriptions";

/** Largest delay setTimeout reliably takes (~24.8 days). */
const MAX_TIMEOUT = 2_147_483_647;

export type InboxItem = NotificationTarget & { read: boolean };

/** Notifications about one card, page, file or record, shown as one row. */
export interface InboxGroup {
  subject: string;
  /** Newest first. */
  items: InboxItem[];
  /** The newest, which the row tells. */
  latest: InboxItem;
  read: boolean;
}

export interface Inbox {
  groups: InboxGroup[];
  /** Rows with something unread. */
  unread: number;
  loaded: boolean;
  subscriptions: Subscriptions;
  setRead: (items: InboxItem[], read: boolean) => void;
  setArchived: (items: InboxItem[], archived: boolean) => void;
}

/** Where notifications point: the boards and projects the user is in. */
export interface InboxScope {
  boards: Board[];
  projects: Project[];
  /** Every project's pages, keyed by project address. */
  docs: Map<string, DocsContent>;
  /** Every project's tables, keyed by project address. */
  tables: Map<string, CrmTable[]>;
  /** Whether they have all loaded. */
  loaded: boolean;
}

/**
 * Wakes up once the next scheduled reminder comes due, rather than ticking
 * every minute when nothing is waiting.
 */
function useReminderClock(nextAt: number | undefined): number {
  const [tick, setTick] = useState(unixNow);
  useEffect(() => {
    if (nextAt === undefined) {
      return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      const remaining = (nextAt - unixNow()) * 1000 + 250;
      if (remaining <= 0) {
        setTick(unixNow());
        return;
      }
      timer = setTimeout(
        remaining > MAX_TIMEOUT ? schedule : () => setTick(unixNow()),
        Math.min(MAX_TIMEOUT, Math.max(1000, remaining))
      );
    };
    schedule();
    return () => clearTimeout(timer);
  }, [nextAt]);
  return Math.max(tick, unixNow());
}

function versionKey(kind: number, id: string): string {
  return `${kind}:${id}`;
}

/**
 * Filters for every version of the cards, files, links and records
 * notifications point at, with the links' readings and catalogs.
 */
function versionFilters(
  notifications: Notification[],
  catalogs: string[]
): Filter[] {
  const ids = (type: Notification["type"]) => [
    ...new Set(
      notifications.flatMap((notification) => {
        if (notification.type !== type) {
          return [];
        }
        if (notification.type === "card") {
          return [notification.cardId];
        }
        if (notification.type === "file") {
          return [notification.fileId];
        }
        if (notification.type === "link") {
          return [notification.linkId];
        }
        return notification.type === "record" ? [notification.recordId] : [];
      })
    ),
  ];
  return [
    { "#d": ids("card"), kinds: [CARD_KIND] },
    { "#d": ids("file"), kinds: [DRIVE_FILE_KIND] },
    { "#d": ids("link"), kinds: [LINK_KIND, READING_KIND] },
    { "#d": catalogs, kinds: [CATALOG_KIND] },
    { "#d": ids("record"), kinds: [CRM_RECORD_KIND] },
  ].filter((filter) => filter["#d"].length > 0);
}

/** Each thing's versions by kind and `d` tag, pages from the docs already loaded. */
function useVersions(
  notifications: Notification[],
  docs: Map<string, DocsContent>
): Map<string, NostrEvent[]> {
  // Links name their catalog, which is looked for once they're in.
  const [catalogs, setCatalogs] = useState<string[]>([]);
  const filters = versionFilters(notifications, catalogs);
  const key = JSON.stringify(filters);
  const feed = () => sync(filters);
  useObservableValue(feed, [key]);
  const events = useObservableValue(
    () =>
      filters.length > 0
        ? whileLoading(eventStore.timeline(filters), feed())
        : undefined,
    [key]
  );
  const found = new Map<string, NostrEvent[]>();
  for (const event of events ?? []) {
    const id = getTagValue(event, "d");
    if (id) {
      pushToMap(found, versionKey(event.kind, id), event);
    }
  }
  for (const content of docs.values()) {
    for (const [id, versions] of content.versions) {
      found.set(versionKey(DOC_PAGE_KIND, id), versions);
    }
  }
  const named = [
    ...new Set(
      (events ?? []).flatMap((event) =>
        event.kind === LINK_KIND ? (getTagValue(event, "catalog") ?? []) : []
      )
    ),
  ].toSorted();
  if (named.join(",") !== catalogs.join(",")) {
    setCatalogs(named);
  }
  return found;
}

/**
 * Ids of the comments notifications come from, so deleting one takes its
 * notification, and editing one changes it.
 */
function commentIds(notifications: Notification[]): string[] {
  return notifications.flatMap((notification) =>
    notification.type !== "page" && !notification.id.startsWith("due:")
      ? [notification.id]
      : []
  );
}

function group(items: InboxItem[]): InboxGroup[] {
  const groups = new Map<string, InboxItem[]>();
  for (const item of items) {
    pushToMap(groups, notificationSubject(item.notification), item);
  }
  return [...groups].flatMap(([subject, grouped]) => {
    const [latest] = grouped;
    return latest
      ? [
          {
            items: grouped,
            latest,
            read: grouped.every((item) => item.read),
            subject,
          },
        ]
      : [];
  });
}

const ids = (items: InboxItem[]) => items.map((item) => item.notification.id);

/** Notifications for the user on boards and projects they're in, newest first. */
export function useInbox(pubkey: string, scope: InboxScope): Inbox {
  const filters = notificationFilters(pubkey);
  const feed = () => sync(filters);
  const loaded = useObservableValue(feed, [pubkey]);
  const events = useObservableValue(
    () => whileLoading(eventStore.timeline(filters), feed()),
    [pubkey]
  );
  const marks = useObservableValue(() => inboxStore(pubkey).marks$, [pubkey]);
  const subscriptions = useSubscriptions(pubkey);
  const unsubscribed = subscriptions.off;

  // Found as first written, so a comment edited since stays looked after.
  const initial = deriveNotifications(events ?? [], pubkey);
  const comments = commentIds(initial).join(",");
  const editsFeed = () =>
    comments
      ? sync([{ "#e": comments.split(","), kinds: [DELETE_KIND, EDIT_KIND] }])
      : undefined;
  useObservableValue(editsFeed, [comments]);
  const edits = useObservableValue(() => {
    const done = editsFeed();
    return comments && done
      ? whileLoading(
          eventStore.timeline([
            { "#e": comments.split(","), kinds: [EDIT_KIND] },
          ]),
          done
        )
      : of([]);
  }, [comments]);
  // Each comment says what it says now: one no longer mentioning the user is
  // news only if they follow what it's on. Reminders wait for their time;
  // news about cards unsubscribed from stops.
  const all =
    edits && edits.length > 0
      ? deriveNotifications(withEdits(events ?? [], edits), pubkey)
      : initial;
  const currentTime = unixNow();
  let upcoming: number | undefined;
  for (const notification of all) {
    if (
      !hasArrived(notification, currentTime) &&
      (upcoming === undefined || notification.createdAt < upcoming)
    ) {
      upcoming = notification.createdAt;
    }
  }
  const now = useReminderClock(upcoming);
  const notifications = all.filter(
    (notification) =>
      hasArrived(notification, now) &&
      (notification.direct ||
        notification.type !== "card" ||
        !unsubscribed.has(cardSubject({ id: notification.cardId })))
  );

  const versions = useVersions(notifications, scope.docs);
  const known: NotificationScope = {
    boards: scope.boards,
    projects: scope.projects,
    readers: catalogReaders(),
    tables: (project) => scope.tables.get(project.address) ?? [],
    versions: (kind, id) => versions.get(versionKey(kind, id)) ?? [],
  };
  const items = notifications.flatMap((notification): InboxItem[] => {
    if (marks && isArchived(marks, notification.id)) {
      return [];
    }
    const target = locateNotification(notification, pubkey, known);
    return target
      ? [{ ...target, read: marks ? isRead(marks, notification.id) : false }]
      : [];
  });
  const groups = group(items);
  const store = inboxStore(pubkey);

  return {
    groups,
    loaded: (loaded ?? false) && scope.loaded,
    setArchived: (changed, archived) =>
      store.setArchived(ids(changed), archived),
    setRead: (changed, read) => store.setRead(ids(changed), read),
    subscriptions,
    unread: groups.filter((item) => !item.read).length,
  };
}
