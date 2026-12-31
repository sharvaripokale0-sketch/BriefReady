import type { ProjectStatus, SavedProject } from "./types";

export type AnalyticsRange = "7" | "30" | "365";

export type AnalyticsStatusCounts = Record<ProjectStatus, number> & {
  total: number;
};

export type RequirementCounts = {
  confirmed: number;
  unclear: number;
  missing: number;
};

export type ActivityPoint = {
  label: string;
  projects: number;
};

export function getProjectsInRange(
  projects: SavedProject[],
  range: AnalyticsRange,
  now = new Date()
): SavedProject[] {
  const end = now.getTime();
  const start = new Date(now);
  const days = Number(range);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (days - 1));

  return projects.filter((project) => {
    const created = Date.parse(project.createdAt);
    return Number.isFinite(created) && created >= start.getTime() && created <= end;
  });
}

export function countProjectStatuses(projects: SavedProject[]): AnalyticsStatusCounts {
  const counts: AnalyticsStatusCounts = {
    total: projects.length,
    Draft: 0,
    "In Progress": 0,
    Completed: 0,
  };

  for (const project of projects) {
    if (project.status in counts) counts[project.status] += 1;
  }
  return counts;
}

export function countRequirements(projects: SavedProject[]): RequirementCounts {
  const counts: RequirementCounts = { confirmed: 0, unclear: 0, missing: 0 };

  for (const project of projects) {
    for (const item of project.review?.items ?? []) {
      if (item.status === "Confirmed") counts.confirmed += 1;
      if (item.status === "Unclear") counts.unclear += 1;
      if (item.status === "Missing") counts.missing += 1;
    }
  }
  return counts;
}

export function buildProjectActivity(
  projects: SavedProject[],
  range: AnalyticsRange,
  now = new Date()
): ActivityPoint[] {
  const inRange = getProjectsInRange(projects, range, now);

  if (range === "365") {
    const points: ActivityPoint[] = [];
    for (let offset = 11; offset >= 0; offset -= 1) {
      const month = new Date(now.getFullYear(), now.getMonth() - offset, 1);
      const year = month.getFullYear();
      const monthIndex = month.getMonth();
      points.push({
        label: month.toLocaleDateString(undefined, { month: "short" }),
        projects: inRange.filter((project) => {
          const date = new Date(project.createdAt);
          return date.getFullYear() === year && date.getMonth() === monthIndex;
        }).length,
      });
    }
    return points;
  }

  const points: ActivityPoint[] = [];
  const days = Number(range);
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const day = new Date(now);
    day.setHours(0, 0, 0, 0);
    day.setDate(day.getDate() - offset);
    const year = day.getFullYear();
    const month = day.getMonth();
    const date = day.getDate();
    points.push({
      label: day.toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
      }),
      projects: inRange.filter((project) => {
        const created = new Date(project.createdAt);
        return (
          created.getFullYear() === year &&
          created.getMonth() === month &&
          created.getDate() === date
        );
      }).length,
    });
  }
  return points;
}
