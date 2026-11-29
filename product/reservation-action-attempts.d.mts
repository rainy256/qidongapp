export function isReservationActionPath(path: string): boolean;
export function createReservationActionAttempts(createId?: () => string): {
  begin(path: string, input: object): {id: string; finish(): void};
  clear(): void;
};
