import { createFileRoute, redirect } from "@tanstack/react-router";
import { lazy, Suspense } from "react";
import { getSession } from "~/server/functions";

const EditorPage = lazy(() => import("~/components/visual-editor/editor-page"));
export const Route = createFileRoute("/resumes/$resumeId")({
  beforeLoad: async ({ params }) => {
    const session = await getSession();
    if (!session.user) throw redirect({ to: "/sign-in", search: { resume: params.resumeId } });
    return { user: session.user, environment: session.environment };
  },
  component: () => {
    const session = Route.useRouteContext();
    const { resumeId } = Route.useParams();
    return (
      <Suspense fallback={<p className="p-10">Loading document workspace…</p>}>
        <EditorPage id={resumeId} kind="resume" user={session.user} />
      </Suspense>
    );
  },
});
