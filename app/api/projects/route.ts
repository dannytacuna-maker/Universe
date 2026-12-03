import {
  projectStages,
  type NimbusProject,
} from "@/lib/nimbus-projects";
import {
  getMissionAuthorization,
  isSameOriginRequest,
} from "@/lib/server/mission-auth";
import {
  getUserProjects,
  saveUserProjects,
} from "@/lib/server/nimbus-auth-database";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isNimbusProject(value: unknown): value is NimbusProject {
  if (typeof value !== "object" || value === null) return false;
  const project = value as Partial<NimbusProject>;
  if (typeof project.id !== "string" || project.id.length === 0) return false;
  if (typeof project.title !== "string") return false;
  if (
    typeof project.stage !== "string" ||
    !(projectStages as readonly string[]).includes(project.stage)
  ) {
    return false;
  }
  if (typeof project.createdAt !== "string") return false;
  if (typeof project.updatedAt !== "string") return false;
  if (typeof project.description !== "string") return false;
  if (typeof project.label !== "string") return false;
  if (typeof project.urgent !== "boolean") return false;
  if (
    project.dueDateKey !== null &&
    typeof project.dueDateKey !== "string"
  ) {
    return false;
  }
  if (
    project.imageDataUrl !== null &&
    typeof project.imageDataUrl !== "string"
  ) {
    return false;
  }
  if (
    project.linkedCourseId !== null &&
    typeof project.linkedCourseId !== "string"
  ) {
    return false;
  }
  if (typeof project.source !== "object" || project.source === null) {
    return false;
  }
  return true;
}

export async function GET() {
  const authorization = await getMissionAuthorization();
  if (!authorization.authenticated || authorization.owner === null) {
    return Response.json({ error: "Sign in required." }, { status: 401 });
  }

  const document = await getUserProjects(authorization.owner.id);
  return Response.json({
    deletedIds: document.deletedIds,
    projects: document.projects,
  });
}

export async function PUT(request: Request) {
  if (!isSameOriginRequest(request)) {
    return Response.json({ error: "Invalid request origin." }, { status: 403 });
  }

  const authorization = await getMissionAuthorization();
  if (!authorization.authenticated || authorization.owner === null) {
    return Response.json({ error: "Sign in required." }, { status: 401 });
  }

  const body: unknown = await request.json().catch(() => null);
  const projects =
    typeof body === "object" &&
    body !== null &&
    "projects" in body &&
    Array.isArray((body as { projects?: unknown }).projects)
      ? (body as { projects: unknown[] }).projects
      : null;
  const deletedIds =
    typeof body === "object" &&
    body !== null &&
    "deletedIds" in body &&
    Array.isArray((body as { deletedIds?: unknown }).deletedIds)
      ? (body as { deletedIds: unknown[] }).deletedIds
      : [];

  if (projects === null || !projects.every(isNimbusProject)) {
    return Response.json({ error: "Invalid projects payload." }, { status: 400 });
  }
  if (!deletedIds.every((id) => typeof id === "string")) {
    return Response.json({ error: "Invalid deletedIds payload." }, { status: 400 });
  }

  const saved = await saveUserProjects(
    authorization.owner.id,
    projects,
    deletedIds,
  );
  return Response.json({
    deletedIds: saved.deletedIds,
    ok: true,
    projects: saved.projects,
  });
}
