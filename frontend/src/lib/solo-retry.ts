export const SOLO_RETRY_KEY = "fe-arena:solo-retry:v1";
const MAX_RETRY_IDS = 50;
const isQuestionId = (value: unknown): value is string =>
  typeof value === "string" && value.length <= 128 && /^q-[a-z0-9-]+$/.test(value);

export const readSoloRetryIds = (): string[] => {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(SOLO_RETRY_KEY) ?? "[]");
    return Array.isArray(saved) ? [...new Set(saved.filter(isQuestionId))].slice(-MAX_RETRY_IDS) : [];
  } catch {
    return [];
  }
};

export const saveSoloRetryIds = (ids: string[]) => {
  try {
    window.localStorage.setItem(SOLO_RETRY_KEY, JSON.stringify(ids));
  } catch {
    // The retry list still works in this tab when local storage is blocked.
  }
};

export const updateSoloRetryIds = (
  ids: string[],
  unavailableIds: readonly string[],
  result?: { id: string; correct: boolean },
) => {
  const remaining = ids.filter((id) => !unavailableIds.includes(id) && id !== result?.id);
  if (result && !result.correct) remaining.push(result.id);
  return remaining.slice(-MAX_RETRY_IDS);
};
