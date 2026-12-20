export const DEFAULT_STATUS_GROUPS: Record<string, {
  todo: string[];
  inProgress: string[];
  complete: string[];
}> = {
  ASSIGNMENTS: {
    todo: ['Not started'],
    inProgress: ['Prepared', 'Halted/Postponed', 'In progress', 'Presentation', 'Submit'],
    complete: ['Cancelled', 'Done'],
  },
  TESTS: {
    todo: ['Studied ✓', 'Not studied'],
    inProgress: ['Halted/Postponed', 'In progress'],
    complete: ['Cancelled', 'Done'],
  },
  'CLUBS & ACTS': {
    todo: ['Not started'],
    inProgress: ['Halted/Postponed', 'In progress'],
    complete: ['Cancelled', 'Done'],
  },
  'TO & COMPS': {
    todo: ['Next Up', 'Not started'],
    inProgress: ['Halted/Postponed', 'In progress'],
    complete: ['Cancelled', 'Done'],
  },
  TRAININGS: {
    todo: ['Not started'],
    inProgress: ['Halted/Postponed', 'In progress'],
    complete: ['Cancelled', 'Done'],
  },
};

export function getAllGroupOptions(groups?: { todo?: string[]; inProgress?: string[]; complete?: string[] }): string[] {
  if (!groups) return [];
  return [...(groups.todo || []), ...(groups.inProgress || []), ...(groups.complete || [])];
}