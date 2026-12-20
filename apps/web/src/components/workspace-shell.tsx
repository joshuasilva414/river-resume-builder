import { Link, useLocation } from "@tanstack/react-router";
import {
  Archive,
  BriefcaseBusiness,
  ChevronDown,
  FileCheck,
  FileText,
  Layers,
  LogOut,
  MessageSquare,
  PanelsTopLeft,
  Settings,
  Shield,
  Trash2,
} from "lucide-react";
import { Popover } from "radix-ui";
import { type ReactNode, useState } from "react";
import { Appearance } from "~/components/appearance";
import { Brand } from "~/components/brand";
import { Button } from "~/components/ui/button";
import { authClient } from "~/lib/auth-client";
import { cn } from "~/lib/utils";

const navigation = [
  { to: "/jobs", label: "Job targets", icon: BriefcaseBusiness },
  { to: "/facts", label: "Fact Bank", icon: FileCheck },
  { to: "/content", label: "Content library", icon: Layers },
  { to: "/resumes", label: "Résumés", icon: FileText },
  { to: "/templates", label: "Templates", icon: PanelsTopLeft },
  { to: "/sources", label: "Sources", icon: FileText },
  { to: "/trash", label: "Trash", icon: Trash2 },
  { to: "/admin", label: "Administration", icon: Shield },
  { to: "/archive", label: "Previous workspace", icon: Archive },
  { to: "/settings", label: "Settings", icon: Settings },
] as const;
export type WorkspaceUser = { name: string; email: string; isAdmin: boolean };

function SignOut({
  onError,
  beforeSignOut,
}: {
  onError: (message: string) => void;
  beforeSignOut?: () => Promise<boolean>;
}) {
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Sign out"
      title="Sign out"
      onClick={async () => {
        if (beforeSignOut && !(await beforeSignOut())) {
          onError("Save or resolve the draft before signing out.");
          return;
        }
        const result = await authClient.signOut();
        if (result.error) onError("Unable to sign out. Try again.");
        else window.location.assign("/sign-in");
      }}
    >
      <LogOut />
    </Button>
  );
}

/** Full-screen document routes keep the workspace and account within reach. */
export function WorkspaceMenu({
  user,
  beforeSignOut,
}: {
  user: WorkspaceUser;
  beforeSignOut: () => Promise<boolean>;
}) {
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const pathname = useLocation({ select: (location) => location.pathname });
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          className="flex h-10 shrink-0 items-center gap-2 rounded-md px-2 hover:bg-muted max-sm:[&_.font-editorial]:hidden"
          aria-label="River workspace"
          title="River workspace"
        >
          <Brand />
          <ChevronDown className="size-3.5 text-muted-foreground" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className="editor-popover w-64 p-2"
          align="start"
          sideOffset={8}
          collisionPadding={10}
          aria-label="River workspace"
        >
          <nav aria-label="Workspace" className="flex flex-col">
            {[
              ...navigation,
              { to: "/docs", label: "User guide", icon: FileText },
              { to: "/feedback", label: "Feedback", icon: MessageSquare },
            ].map((item) => {
              if (item.to === "/admin" && !user.isAdmin) return null;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => setOpen(false)}
                  aria-current={pathname.startsWith(item.to) ? "page" : undefined}
                  className="flex items-center gap-3 rounded px-3 py-2 text-[13px] hover:bg-muted aria-[current=page]:bg-accent aria-[current=page]:font-semibold aria-[current=page]:text-accent-foreground"
                >
                  <item.icon className="size-4" />
                  {item.label}
                </Link>
              );
            })}
          </nav>
          <div className="mt-2 flex items-center gap-1 border-t pt-2 pl-3">
            <span className="mr-auto truncate font-medium text-[13px]" title={user.email}>
              {user.name}
            </span>
            <Appearance />
            <SignOut onError={setError} beforeSignOut={beforeSignOut} />
          </div>
          {error && (
            <p role="alert" className="px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function WorkspaceShell({
  user,
  environment: _environment,
  children,
  mobileFocus = false,
  contained = false,
}: {
  user: WorkspaceUser;
  environment: string;
  children: ReactNode;
  mobileFocus?: boolean;
  contained?: boolean;
}) {
  const pathname = useLocation({ select: (location) => location.pathname });
  const active = (to: string) => pathname === to || pathname.startsWith(`${to}/`);
  const visibleNavigation = navigation.filter((item) => item.to !== "/admin" || user.isAdmin);
  const [failure, setFailure] = useState<string | null>(null);
  return (
    <div className={cn("flex min-h-dvh flex-col", contained && "xl:h-dvh xl:overflow-hidden")}>
      <header className="flex h-16 shrink-0 items-center gap-3 border-b px-5 sm:gap-6 md:px-6">
        <Link to="/" className="md:w-60">
          <Brand />
        </Link>
        <div className="ml-auto flex items-center gap-1 sm:gap-3">
          <Link
            to="/feedback"
            aria-current={pathname === "/feedback" ? "page" : undefined}
            className={cn(
              "inline-flex min-h-9 min-w-9 items-center justify-center gap-2 text-sm hover:text-primary",
              pathname === "/feedback" ? "text-primary" : "text-muted-foreground",
            )}
          >
            <MessageSquare className="size-4 sm:hidden" aria-hidden="true" />
            <span className="sr-only sm:not-sr-only">Feedback</span>
          </Link>
          <Link to="/docs" className="text-sm text-muted-foreground hover:text-primary">
            User guide
          </Link>
          <Appearance />
          <SignOut onError={setFailure} />
          <span
            className="hidden size-8 items-center justify-center rounded-full border font-medium sm:flex"
            title={user.email}
          >
            {user.name.slice(0, 1)}
          </span>
        </div>
      </header>
      {failure && (
        <p role="alert" className="border-b p-3 text-destructive">
          {failure}
        </p>
      )}
      <nav
        aria-label="Workspace"
        className={cn(
          "flex gap-1 overflow-x-auto border-b px-4 py-2 md:hidden",
          mobileFocus && "hidden",
        )}
      >
        {visibleNavigation.map((item) => (
          <Button key={item.to} variant={active(item.to) ? "secondary" : "ghost"} size="sm" asChild>
            <Link to={item.to} aria-current={active(item.to) ? "page" : undefined}>
              {item.label}
            </Link>
          </Button>
        ))}
      </nav>
      <div className="flex min-h-0 flex-1">
        <aside className="sticky top-0 hidden max-h-dvh min-h-[calc(100dvh-4rem)] w-51 shrink-0 self-start flex-col overflow-auto border-r px-4 py-6 md:flex">
          <p className="eyebrow px-2 pb-4">Workspace</p>
          <nav aria-label="Workspace" className="flex flex-col gap-1">
            {visibleNavigation.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                aria-current={active(item.to) ? "page" : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-sm px-3 py-2 text-[13px]",
                  active(item.to)
                    ? "bg-accent font-semibold text-accent-foreground"
                    : "text-muted-foreground hover:bg-muted",
                )}
              >
                <item.icon className="size-4" />
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="mt-auto flex flex-col gap-2 border-t px-2 pt-5">
            <span className="text-[13px] font-medium">{user.name}</span>
          </div>
        </aside>
        <main className="flex min-h-0 min-w-0 flex-1 flex-col">{children}</main>
      </div>
    </div>
  );
}
