const AUTH_API = 'https://api.techmageddon.com/api';
const JOURNAL_API = 'https://api.fitnessforthekingdom.com/api/food-journal';

const isFood = (food) => food && typeof food.name === 'string'
  && ['calories', 'protein', 'carbs', 'fats', 'fiber'].every((key) => Number.isFinite(food[key]) && food[key] >= 0);

const isJournal = (journal) => journal && typeof journal === 'object' && !Array.isArray(journal)
  && journal.goals && typeof journal.goals === 'object'
  && ['calorieGoal', 'proteinGoal', 'carbsGoal', 'fatsGoal', 'fiberGoal'].every((key) => Number.isFinite(journal.goals[key]) && journal.goals[key] >= 0)
  && Array.isArray(journal.savedFoods) && journal.savedFoods.every(isFood)
  && Array.isArray(journal.days) && journal.days.every((day) => day && typeof day.date === 'string'
    && Number.isFinite(day.caloriesBurned) && day.caloriesBurned >= 0
    && Array.isArray(day.foods) && day.foods.every(isFood));

export function createJournalSession(initialToken, initialRefreshToken) {
  let token = initialToken;
  let refreshToken = initialRefreshToken;
  let refreshing = null;
  let closed = false;

  const refresh = async () => {
    if (!refreshing) {
      refreshing = (async () => {
        let response;
        try {
          response = await fetch(`${AUTH_API}/token/refresh`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({ refresh_token: refreshToken }),
          });
        } catch {
          throw new Error('Unable to connect. Check your internet connection and try again.');
        }
        if (!response.ok) {
          throw new Error('Your session could not be refreshed. Please sign out and sign in again.');
        }
        let data;
        try {
          data = await response.json();
        } catch {
          throw new Error('The sign-in service returned an invalid response.');
        }
        if (typeof data?.token !== 'string' || !data.token || typeof data?.refresh_token !== 'string' || !data.refresh_token || closed) {
          throw new Error('Your session has ended. Please sign in again.');
        }
        token = data.token;
        refreshToken = data.refresh_token;
      })().finally(() => { refreshing = null; });
    }
    return refreshing;
  };

  const request = async (method, body) => {
    if (closed) throw new Error('Your session has ended. Please sign in again.');
    const send = async (accessToken) => {
      try {
        return await fetch(JOURNAL_API, {
          method,
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${accessToken}`,
            ...(body ? { 'Content-Type': 'application/json' } : {}),
          },
          ...(body ? { body: JSON.stringify(body) } : {}),
        });
      } catch {
        throw new Error('Unable to connect. Check your internet connection and try again.');
      }
    };

    const usedToken = token;
    let response = await send(usedToken);
    if (response.status === 401) {
      if (token === usedToken) await refresh();
      if (closed) throw new Error('Your session has ended. Please sign in again.');
      response = await send(token);
    }
    if (response.status === 409) {
      const error = new Error('Your journal changed on another device. Reload it before saving again.');
      error.code = 'CONFLICT';
      throw error;
    }
    if (!response.ok) {
      throw new Error(`Unable to ${method === 'GET' ? 'load' : 'save'} your journal (HTTP ${response.status}).`);
    }
    let data;
    try {
      data = await response.json();
    } catch {
      throw new Error('The journal service returned an invalid response.');
    }
    if (!Number.isSafeInteger(data?.version) || data.version < 0
      || (data.journal !== null && !isJournal(data.journal))
      || (data.version === 0) !== (data.journal === null)) {
      throw new Error('The journal service returned an invalid response.');
    }
    return data;
  };

  return {
    load: () => request('GET'),
    save: (version, journal) => request('PUT', { version, journal }),
    clear: () => { closed = true; token = null; refreshToken = null; },
  };
}
