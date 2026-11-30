import type { GameTag } from '../src/original/domain/types';
import { ApiError, GAME_LABELS, type Reservation } from './types';

export type ReservationCreateRequest = Readonly<{
  game: GameTag;
  title: string;
  from: number;
  to: number;
}>;

export type ReservationCreateAttempt = Readonly<{
  request: ReservationCreateRequest;
  mutation: string;
}>;

export type ReservationCreation =
  | { kind: 'sending'; attempt: ReservationCreateAttempt }
  | { kind: 'unknown'; attempt: ReservationCreateAttempt; retryUnavailable: boolean }
  | { kind: 'choose-new'; attempt: ReservationCreateAttempt }
  | { kind: 'saved'; attempt: ReservationCreateAttempt; reservation: Reservation };

/** Only the response to this exact POST can identify the original create operation. */
export function reservationCreateReceipt(
  result: { reservation?: Reservation } | null,
  request: ReservationCreateRequest,
  memberId: string,
): Reservation | null {
  const row = result?.reservation;
  const title = request.game === 'custom' ? request.title : GAME_LABELS[request.game];
  if (!row || typeof row.id !== 'string' ||
      !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(row.id) ||
      row.creator !== memberId || row.game !== request.game || row.title !== title ||
      !['pending', 'confirmed', 'cancelled'].includes(row.state) ||
      !Number.isSafeInteger(row.from_slot) || !Number.isSafeInteger(row.to_slot) ||
      row.from_slot >= row.to_slot || !Number.isSafeInteger(row.revision) || row.revision < 1 ||
      ![row.r1, row.r2, row.r3].every(vote => vote === 0 || vote === 1)) {
    return null;
  }
  // A replay of this mutation can legitimately return a later changed/cancelled booking.
  if (row.revision === 1 && (row.from_slot !== request.from || row.to_slot !== request.to)) return null;
  return row;
}

export function isDefiniteCreateRejection(error: unknown): boolean {
  return error instanceof ApiError && (
    error.status === 400 && ['invalid_body', 'invalid_reservation', 'invalid_title'].includes(error.code) ||
    error.status === 401 && error.code === 'unauthorized' ||
    error.status === 409 && error.code === 'reservation_conflict'
  );
}
