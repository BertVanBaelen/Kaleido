// A status just saved on Log, waiting for the calendar to receive it. It is taken once.
export interface Landing {
  categoryId: string;
  date: string;
  score: number;
  message: string;
}

let waiting: Landing | undefined;

export const sendToCalendar = (landing: Landing) => {
  waiting = landing;
};

// The page to open after signing in again. It survives the reload that a visit to the mail app can cause.
const pathKey = 'kaleido.path';

export const rememberPath = (path = window.location.pathname + window.location.search) => {
  sessionStorage.setItem(pathKey, path);
};

export const takePath = () => {
  const path = sessionStorage.getItem(pathKey);
  sessionStorage.removeItem(pathKey);
  return path ?? '/calendar';
};

export const takeLanding = () => {
  const landing = waiting;
  waiting = undefined;
  return landing;
};
