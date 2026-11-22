let diaryContext;

export function localDate(offset = 0) {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map(value => String(value).padStart(2, '0')).join('-');
}

export async function api(path, method = 'GET', body) {
  const response = await fetch('/api' + path, {
    method,
    cache: 'no-store',
    headers: { ...(diaryContext && {'X-Daywell-Context':diaryContext}), ...(body && { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  if (!response.ok) {
    const error = new Error('Daywell could not complete this request.');
    error.status = response.status;
    throw error;
  }
  if (response.status !== 204) return response.json();
}

let session;
async function initializeSession() {
  const legacy = localStorage.getItem('daywell-diary');
  const response = await fetch('/api/session', {method:'POST', headers:legacy?{'X-Daywell-Diary':legacy}:{}});
  if (!response.ok) {
    const error = new Error('Session unavailable');
    error.status = response.status;
    throw error;
  }
  diaryContext = (await response.json()).context;
  localStorage.removeItem('daywell-diary');
}

export function accountChanged() {
  localStorage.setItem('daywell-account-event',crypto.randomUUID());
  location.reload();
}

export function diaryChanged() {
  localStorage.setItem('daywell-data-event',crypto.randomUUID());
}

export class LegacyMealsError extends Error {}

export function downloadLegacyMeals() {
  const raw = localStorage.getItem('daywell-meals');
  if (raw === null) return;
  const url = URL.createObjectURL(new Blob([raw], {type: 'text/plain;charset=utf-8'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'daywell-original-meals.txt';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function loadDiary(day, initialMeals, skipLegacyMeals = false) {
  session ??= (navigator.locks ? navigator.locks.request('daywell-session',initializeSession) : initializeSession()).catch(error => { session = undefined; throw error; });
  await session;
  try {
    return await api('/diary?day=' + day);
  } catch (error) {
    if (error.status !== 404) throw error;
  }
  const saved = localStorage.getItem('daywell-meals');
  let meals = skipLegacyMeals ? [] : initialMeals;
  if (!skipLegacyMeals && saved !== null) {
    try { meals = JSON.parse(saved); }
    catch { throw new LegacyMealsError(); }
    if (!Array.isArray(meals)) throw new LegacyMealsError();
  }
  const savedGoal = Number(localStorage.getItem('daywell-goal'));
  const goal = Number.isInteger(savedGoal) && savedGoal > 0 && savedGoal <= 2147483647 ? savedGoal : 2000;
  try {
    return await api('/diary/import?day=' + day, 'POST', {meals, goal});
  } catch (error) {
    if (!skipLegacyMeals && saved !== null && [413, 422].includes(error.status)) throw new LegacyMealsError();
    throw error;
  }
}
