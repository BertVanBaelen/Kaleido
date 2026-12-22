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

export const takeLanding = () => {
  const landing = waiting;
  waiting = undefined;
  return landing;
};
